import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readAgentSettingsSync } from './agent-settings.mjs';
import { sessionStepFor, stepFactsOf } from './agent-session.mjs';
import { agentOf } from './agent-process.mjs';
import { agentStepsOf, usageLabelOf } from './agent-status.mjs';
import { writeAtomic } from './atomic-write.mjs';
import { withAgentText } from './chat-log.mjs';
import { DATA_DIR, dataSetOf } from './data-sets.mjs';
import { PARTS_FILE, partRecordsOf, storedPartsOf } from './parts.mjs';
import { layoutRoundNumberOf, layoutVariantOf, onlyNodesOf, pageFilesOf, START_PAGE_ID } from './page.mjs';
import { readText, startStateOf, stepOf } from './product-state.mjs';
import { renderedFindingLinesOf } from './round-render.mjs';
import { DRAWING, placeholderOf } from './round-starts.mjs';
import { baseOf } from './sdk-base.mjs';
import { roundGaveUpLineOf } from './turn-check.mjs';
import { roundFindingsOf } from './round-check.mjs';

const MAX_WORKERS = 3;
const WORKER_TOOLS = 'Read,Write,Edit,Glob,Grep';
const WORKER_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_REFUSAL_REPAIRS = 1;
const MAX_LOOKS = 2;
const VARIANT_ID = /^[a-z0-9][a-z0-9-]*$/u;
const STEP_REFRESH_MS = 400;

/** Appended to the agent message that opens the first start page round (the icon adoption or a chat message on Startseite before any round): the agent answers with distinct directions instead of the variant files. */
const LAYOUT_BRIEF_INSTRUCTION = `Studio draws this first start page round in parallel, one session per variant; each session gets the whole brief and invents its own page. In this turn write no file and describe no page. Name two or three clearly different directions and answer with only this JSON, no other text:
{"variants": [{"id": "<variant id>", "name": "<Name der Richtung>", "recommended": true, "direction": "<who the page is for, what it feels like, what matters most>"}]}
A direction is not a layout: no words about sections, rows, a hero, an order or the first screen. Ids of lowercase letters, digits and dashes, exactly one with "recommended": true. Studio has each variant drawn and checked and tells the person itself.`;

const WORKER_STATE_LABEL = { running: 'zeichnet', repairing: 'prüft', settled: 'fertig', dropped: 'abgebrochen' };

const drawingStatusOf = (workers, startedAt, now) => () => {
  const alive = workers.filter(({ state }) => state !== 'dropped');
  const done = alive.filter(({ state }) => state === 'settled').length;
  const seconds = Math.max(0, Math.floor((now() - startedAt) / 1000));
  const text = `Zeichnet ${alive.length} ${alive.length === 1 ? 'Aufbau' : 'Aufbauten'}${done ? ` · ${done} von ${alive.length} fertig` : ''} · ${seconds} s`;
  const variants = workers.map((worker) => ({
    id: worker.id,
    name: worker.name,
    direction: worker.variant.direction,
    state: WORKER_STATE_LABEL[worker.state],
    usage: usageLabelOf((worker.endedAt ?? now()) - worker.startedAt, worker.steps.tokens()),
    steps: worker.steps.steps(),
    error: worker.renderError ? `Bildprüfung ging nicht: ${worker.renderError}` : null,
  }));

  return { text, round: { variants } };
};

const textOf = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);

const jsonOfReply = (text) => {
  const reply = String(text ?? '');
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('Die Antwort enthält kein JSON');

  return JSON.parse(reply.slice(start, end + 1));
};

/** The layout brief of the shared turn: two or three variants with distinct safe ids, a name, a direction and exactly one recommended. Throws when the reply is no such brief. */
const layoutBriefOf = (text) => {
  const variants = jsonOfReply(text)?.variants;
  if (!Array.isArray(variants) || variants.length < 2 || variants.length > MAX_WORKERS) {
    throw new Error('Der Brief braucht zwei oder drei Varianten');
  }
  const brief = variants.map((variant) => {
    const id = textOf(variant?.id);
    const name = textOf(variant?.name);
    const direction = textOf(variant?.direction);
    if (!id || !VARIANT_ID.test(id) || !name || !direction) {
      throw new Error('Jede Variante braucht "id", "name" und "direction"');
    }

    return { id, name, direction, recommended: variant.recommended === true };
  });
  if (new Set(brief.map(({ id }) => id)).size !== brief.length)
    throw new Error('Die Varianten-ids sind nicht eindeutig');
  if (brief.filter(({ recommended }) => recommended).length !== 1) {
    throw new Error('Genau eine Variante braucht "recommended": true');
  }

  return brief;
};

/** The `<id>.json` text Studio writes for a worker's free page: the name and direction of the brief and its recommendation. */
const variantMetaTextOf = ({ name, direction }, recommended) =>
  `${JSON.stringify({ name, why: direction, recommended }, null, 2)}\n`;

const plannedPartsOf = (text) => {
  const { parts } = storedPartsOf(text);
  partRecordsOf({ parts }, null);

  return parts;
};

/** Replaces the records `ids` names in `parts.json` with `parts` and returns the ids added; a record the product already had stays. */
const storePartsOf = async (folder, ids, parts) => {
  if (!Object.keys(parts).length && !ids.size) return ids;
  const path = join(folder, PARTS_FILE);
  const text = await readText(path);
  const data = text === null ? {} : JSON.parse(text);
  const kept = Object.entries(data.parts ?? {}).filter(([id]) => !ids.has(id));
  const taken = new Set(kept.map(([id]) => id));
  const added = Object.entries(parts).filter(([id]) => !taken.has(id));
  await writeAtomic(path, `${JSON.stringify({ ...data, parts: Object.fromEntries([...kept, ...added]) }, null, 2)}\n`);

  return new Set(added.map(([id]) => id));
};

const plannedDataSetsOf = (text) => {
  if (text === null) return {};
  const sets = JSON.parse(text)?.sets;
  if (!sets || typeof sets !== 'object' || Array.isArray(sets)) {
    throw new Error('braucht { "sets": { "<id>": <Datensatz> } }');
  }
  for (const [id, set] of Object.entries(sets)) {
    try {
      dataSetOf(JSON.stringify(set), id);
    } catch (error) {
      throw new Error(`"${id}": ${error.message}`, { cause: error });
    }
  }

  return sets;
};

/** Replaces the data sets `ids` names under `data/` with `sets` and returns the ids added; a set the product already had stays. */
const storeDataSetsOf = async (folder, ids, sets) => {
  const path = (id) => join(folder, DATA_DIR, `${id}.json`);
  const added = Object.entries(sets).filter(([id]) => ids.has(id) || !existsSync(path(id)));
  const addedIds = new Set(added.map(([id]) => id));
  await Promise.all([...ids].filter((id) => !addedIds.has(id)).map((id) => rm(path(id), { force: true })));
  if (added.length) await mkdir(join(folder, DATA_DIR), { recursive: true });
  for (const [id, set] of added) await writeAtomic(path(id), `${JSON.stringify(set, null, 2)}\n`);

  return addedIds;
};

/** What a variant worker hands over in a file of its own, for Studio to check and merge into the product. */
const WORKER_RECORDS = [
  { kind: 'parts', target: PARTS_FILE, plannedOf: plannedPartsOf, store: storePartsOf },
  { kind: 'data', target: `${DATA_DIR}/`, plannedOf: plannedDataSetsOf, store: storeDataSetsOf },
];

const recordsFileOf = (dir, kind, id) => `${dir}/${kind}/${id}.json`;

/** The first message of one variant worker, complete in itself for any model: what Studio knows of the product in `folder`, the message that opened the round, its own direction and its siblings', so it invents a page clearly different from theirs. */
export const workerPromptOf = (variant, brief, folder, request = null) => {
  const siblings = brief
    .filter(({ id }) => id !== variant.id)
    .map(({ name, direction }) => `- „${name}“: ${direction}`)
    .join('\n');
  const facts = stepFactsOf(folder, 'startseite');
  const dir = `${pageFilesOf(START_PAGE_ID).dir}/layouts-round-1`;

  return `You draw one variant of the first start page round; Studio runs one session per variant in parallel.
${facts.length ? `What Studio knows of the product (do not read these files again):\n${facts.join('\n')}\n` : ''}${request ? `The message that opened this round: ${request}\n` : ''}Your variant: id \`${variant.id}\`, name „${variant.name}“. Direction: ${variant.direction}
The other variants of this round follow these directions; make your page clearly different from what they would draw:
${siblings}
Invent the whole page yourself from your direction and the brief: the first screen, how people use it and every section, with the real content. Decide the phone (390 px) explicitly, not as the desktop page squeezed: its navigation (a bottom bar for a few peer destinations, a compact trigger for a longer list), its first screen, and any secondary content to reorder or trim. A node that exists on one device only carries \`data-only="phone"\` or \`data-only="desktop"\`; hide it on the other device with your own media query, and Studio checks in both frames that the render agrees. Prefer one node restyled by CSS for both devices; write two nodes, one \`data-only\` each, only when their anatomy differs. Read \`assets/images.json\`, the rows of the sets in \`data/\` and any further file of \`foundations/\` as you need them.
Write the page as described in „Start page“ into these files with Write and Edit: \`${dir}/${variant.id}.html\`, \`${dir}/${variant.id}.css\` (only for what utilities cannot say), \`${recordsFileOf(dir, 'parts', variant.id)}\` and, when your page repeats over a new data set, \`${recordsFileOf(dir, 'data', variant.id)}\`. The parts file holds, in the format of \`${PARTS_FILE}\`, the record of every SDK part your page references that \`${PARTS_FILE}\` does not hold yet, each new part id starting with \`${variant.id}-\`; Studio adds these records to \`${PARTS_FILE}\` itself. The data file holds \`{ "sets": { "<set id>": <data set> } }\` with every data set your page repeats over that \`${DATA_DIR}/\` does not hold yet, each in the format of \`${DATA_DIR}/<id>.json\` and each new set id starting with \`${variant.id}-\`; Studio writes these sets to \`${DATA_DIR}/\` itself. Write no other file, except an icon the adopted set lacks as a new \`assets/icons/<name>.svg\` (see Icons on a page); Studio writes \`${dir}/${variant.id}.json\` itself. When the files stand, end the turn with one short sentence.`;
};

const DEVICE_NAME = { desktop: 'Desktop', phone: 'Mobil' };
const OPEN_SCREEN_NAME = 'erster Bildschirm, Menü offen';
const shotNameOf = ({ device, screen, open }) =>
  screen
    ? `${DEVICE_NAME[device] ?? device}, ${open ? OPEN_SCREEN_NAME : 'erster Bildschirm'}`
    : (DEVICE_NAME[device] ?? device);

const SHOT_JUDGEMENT =
  'Lies alle Bilder (die ganze Seite auf Desktop und Mobil, dazu den ersten Mobil-Bildschirm) und beurteile sie als Gestalter gegen die Richtung (`start/direction.json`), den Brief (`start/brief.json`) und die Grundsätze der Person, nicht gegen eine Regelliste: Hierarchie, Rhythmus, ob der erste Bildschirm die Seite trägt, ob jeder Abschnitt seinen Platz verdient. Auf dem Handy, am Bild „erster Bildschirm“, wo eine feste Leiste am unteren Rand steht: Findet jemand jedes Hauptziel und erreicht die Hauptaktion einhändig? Überarbeite die Variante einmal, wenn sie es braucht, sonst behalte sie.';

const SECOND_LOOK_JUDGEMENT =
  'Das ist die Seite nach deiner Änderung. Lies alle Bilder und behebe nur, was dabei kaputtgegangen ist oder nicht gewirkt hat, sonst behalte sie.';

const openJudgementOf = (shots) =>
  shots.some(({ open }) => open)
    ? ` Prüfe am Bild „${OPEN_SCREEN_NAME}“: Liest sich das geöffnete Menü als Teil der Seite, und ist jedes Ziel darin erreichbar?`
    : '';

const onlyLineOf = (only) =>
  only
    ? `\nMit data-only erklärt – Nur Mobil: ${only.phone.join(', ') || 'keins'}. Nur Desktop: ${only.desktop.join(', ') || 'keins'}. Prüfe an den Bildern, ob das so gewollt ist.`
    : '';

export const repairPromptOf = (lines, { shots = [], files, only = null, again = false }) => {
  const findings = lines.length
    ? `Studio hat deine Variante nicht übernommen:\n${lines.map((line) => `- ${line}`).join('\n')}\n`
    : '';
  if (!shots.length) return `${findings}Korrigiere ${files} mit Edit und beende dann den Zug.`;
  const listed = shots
    .map((shot) => `- ${shotNameOf(shot)} (${shot.width}×${shot.height} px): ${shot.path}`)
    .join('\n');

  return `${findings}So sieht deine Variante gerendert aus:\n${listed}${onlyLineOf(only)}\n${again ? SECOND_LOOK_JUDGEMENT : `${SHOT_JUDGEMENT}${openJudgementOf(shots)}`}${lines.length ? ' Behebe dabei die Befunde oben.' : ''}\nÄndere dafür ${files} mit Edit, oder lass sie unverändert, und beende dann den Zug.`;
};

const announcementOf = (names, recommended) => {
  const listed =
    names.length > 1
      ? `${names
          .slice(0, -1)
          .map((name) => `„${name}“`)
          .join(', ')} und „${names.at(-1)}“`
      : `„${names[0]}“`;

  return `${names.length === 3 ? 'Drei' : 'Zwei'} Aufbauten für die Startseite: ${listed}. Empfohlen: „${recommended}“.`;
};

const hasStartPageOf = async (folder) => {
  const { dir, page } = pageFilesOf(START_PAGE_ID);
  if (existsSync(join(folder, page))) return true;

  return (await readdir(join(folder, dir)).catch(() => [])).some((name) => layoutRoundNumberOf(name) !== null);
};

const DRAWING_STATE = { running: DRAWING, repairing: 'Wird geprüft' };

const workerPlaceholderOf = (worker) =>
  placeholderOf({
    id: worker.id,
    name: worker.name,
    why: worker.variant.direction,
    drawing: [DRAWING_STATE[worker.state], worker.steps.status()].filter(Boolean).join('\n'),
  });

const variantsWithPlaceholdersOf = (round, written, inWork) =>
  round.workers
    .filter((worker) => worker.state !== 'dropped' || written.some(({ id }) => id === worker.id))
    .map((worker) => {
      const variant = written.find(({ id }) => id === worker.id);

      return variant ? { ...variant, inWork: inWork.has(variant.id) } : workerPlaceholderOf(worker);
    });

/** Runs the initial start page layout round as one fresh Claude session per variant: Studio checks each reply, writes its variant file and announces the round once it passes. */
export function layoutFanOutOf({
  emit,
  isCurrent,
  agentSettingsPath,
  watch,
  chat,
  recorder = null,
  spawnAgent = agentOf,
  workerTimeoutMs = WORKER_TIMEOUT_MS,
  renderCheck = null,
  starts = null,
  now = () => performance.now(),
}) {
  const rounds = new Map();

  const activeRoundOf = (folder) => {
    const round = rounds.get(folder);
    if (!round) return null;
    const inWork = new Set(round.workers.filter((worker) => worker.state === 'repairing').map(({ id }) => id));

    return { tag: `layout:${round.number}`, number: round.number, pageId: START_PAGE_ID, inWork };
  };

  const owns = (folder, tag) => activeRoundOf(folder)?.tag === tag;

  const blocks = (folder, { pageId, round, section = null }) => {
    const active = activeRoundOf(folder);

    return !!active && !section && (pageId ?? START_PAGE_ID) === active.pageId && round === active.number;
  };

  const marked = (folder, state) => {
    const active = activeRoundOf(folder);
    if (!active || state.page || (state.pageId ?? START_PAGE_ID) !== active.pageId) return state;
    const shownRounds = state.layoutRounds ?? [];
    const written = shownRounds.find((round) => round.number === active.number) ?? null;
    if (!rounds.get(folder).workers.length) return state;
    const round = {
      ...(written ?? { number: active.number, files: 0, note: '', replies: [] }),
      variants: variantsWithPlaceholdersOf(rounds.get(folder), written?.variants ?? [], active.inWork),
    };

    return {
      ...state,
      layoutRounds: written
        ? shownRounds.map((candidate) => (candidate === written ? round : candidate))
        : [...shownRounds, round].sort((a, b) => a.number - b.number),
    };
  };

  const fallBack = (key, session, held) => {
    starts?.end(session.productId, 'layout');
    void refresh({ key, session });
    if (held?.text) {
      chat.record(session, (items) => withAgentText(items, held.id, held.text));
      emit({ key, type: 'text', id: held.id, text: held.text });
    }
    chat.releaseBusy(session);
  };

  const start = async (key, session, { result, text: held = null, request = null }) => {
    const folder = join(session.root, session.productId);
    const at = session.generation;
    const dir = pageFilesOf(START_PAGE_ID).dir;
    const existing = await hasStartPageOf(folder);
    let brief;
    try {
      brief = layoutBriefOf(result);
    } catch {
      brief = null;
    }
    if (!brief || existing || rounds.has(folder) || !isCurrent(at)) return fallBack(key, session, held);

    const settings = readAgentSettingsSync(agentSettingsPath);
    const sdkBase = (await baseOf(session.root, session.productId)) === 'sdk';
    if (!isCurrent(at)) return;
    const round = {
      key,
      session,
      folder,
      at,
      number: 1,
      dir: `${dir}/layouts-round-1`,
      recommended: brief.find(({ recommended }) => recommended).id,
      workers: [],
      closed: false,
    };
    rounds.set(folder, round);
    if (renderCheck) round.shotDir = await shotDirOf(round);
    if (!live(round)) return void dropShots(round);
    await mkdir(join(folder, round.dir), { recursive: true });
    if (!live(round)) return void dropShots(round);
    round.workers = brief.map((variant) => workerOf(round, variant, brief, { settings, sdkBase, request }));
    round.startedAt = now();
    starts?.end(session.productId, 'layout');
    chat.setStatus(session, drawingStatusOf(round.workers, round.startedAt, now));
    await refresh(round);
  };

  const refreshSoon = (round) => {
    if (round.refreshTimer || !live(round)) return;
    round.refreshTimer = setTimeout(() => {
      round.refreshTimer = null;
      if (live(round)) void refresh(round);
    }, STEP_REFRESH_MS);
  };

  const shotDirOf = async (round) => {
    if (recorder?.dir) {
      const dir = join(recorder.dir, 'round-shots', `${round.session.productId}-round-${round.number}-${round.at}`);
      await mkdir(dir, { recursive: true });

      return { dir, kept: true };
    }

    return { dir: await mkdtemp(join(tmpdir(), 'studio-v3-round-shots-')), kept: false };
  };

  const dropShots = (round) => {
    if (round.shotDir && !round.shotDir.kept) void rm(round.shotDir.dir, { recursive: true, force: true });
  };

  const live = (round) => !round.closed && rounds.get(round.folder) === round && isCurrent(round.at);

  const workerOf = (round, variant, brief, { settings, sdkBase, request }) => {
    const worker = {
      id: variant.id,
      name: variant.name,
      variant,
      sessionId: randomUUID(),
      state: 'running',
      startedAt: now(),
      endedAt: null,
      ending: false,
      refusalRepairs: 0,
      looks: 0,
      renderedKey: null,
      best: null,
      published: false,
      addedIds: {},
      key: `${round.key}#layouts-round-${round.number}/${variant.id}`,
      steps: agentStepsOf({ folder: round.folder, now }),
    };
    const message = workerPromptOf(variant, brief, round.folder, request);
    worker.agent = spawnAgent({
      cwd: round.folder,
      settings,
      sessionId: worker.sessionId,
      resume: false,
      sdkBase,
      tools: WORKER_TOOLS,
      addDirs: round.shotDir ? [round.shotDir.dir] : [],
      onChunk: recorder ? (chunk) => recorder.chunk(worker.key, chunk) : undefined,
      onEvent: (event) => {
        const status = worker.steps.status();
        worker.steps.handle(event);
        if (!worker.published && worker.steps.status() !== status) refreshSoon(round);
        if (event.type === 'exit') return void finishWorker(round, worker, 'dropped');
        if (event.type === 'turn-end') {
          void replyOf(round, worker, event).catch((error) =>
            emit({ key: round.key, type: 'error', text: error.message }),
          );
        }
      },
    });
    worker.timer = setTimeout(
      () => void finishWorker(round, worker, worker.best ? 'settled' : 'dropped'),
      workerTimeoutMs,
    );
    recorder?.sent({
      key: worker.key,
      parent: round.key,
      productId: round.session.productId,
      step: round.session.step,
      sessionId: worker.sessionId,
      round: round.number,
      variant: variant.id,
      message,
      sent: message,
    });
    worker.agent.send(message);

    return worker;
  };

  const fileOf = (round, worker, ext = 'json') => join(round.folder, round.dir, `${worker.id}.${ext}`);

  const removeFilesOf = async (round, worker) => {
    await Promise.all([
      ...['json', 'html', 'css'].map((ext) => rm(fileOf(round, worker, ext), { force: true })),
      ...WORKER_RECORDS.map(({ kind }) =>
        rm(join(round.folder, recordsFileOf(round.dir, kind, worker.id)), { force: true }),
      ),
      storeRecords(round, worker, {}),
    ]);
  };

  const filesNamedOf = (round, worker) =>
    `\`${round.dir}/${worker.id}.html\`, \`${round.dir}/${worker.id}.css\`, für Teile \`${recordsFileOf(round.dir, 'parts', worker.id)}\` und für Datensätze \`${recordsFileOf(round.dir, 'data', worker.id)}\``;

  const plannedRecordsOf = async (round, worker) => {
    const records = {};
    const errors = [];
    for (const { kind, plannedOf } of WORKER_RECORDS) {
      const file = recordsFileOf(round.dir, kind, worker.id);
      try {
        records[kind] = plannedOf(await readText(join(round.folder, file)));
      } catch (error) {
        errors.push(`${file}: ${error.message}`);
      }
    }

    return { records, errors };
  };

  const storeRecords = (round, worker, records) => {
    const store = async () => {
      for (const { kind, target, store: storeKind } of WORKER_RECORDS) {
        try {
          worker.addedIds[kind] = await storeKind(
            round.folder,
            worker.addedIds[kind] ?? new Set(),
            records[kind] ?? {},
          );
        } catch (error) {
          throw new Error(`${target}: ${error.message}`, { cause: error });
        }
      }
    };
    // The workers of a round end at the same time: unordered, one write would lose the other's records.
    round.recordsWrite = (round.recordsWrite ?? Promise.resolve()).catch(() => undefined).then(store);

    return round.recordsWrite;
  };

  const freeFilesOf = async (round, worker) => ({
    html: await readText(fileOf(round, worker, 'html')),
    css: (await readText(fileOf(round, worker, 'css'))) ?? '',
  });

  const renderedOf = async (round, worker, state) => {
    if (!renderCheck) return { lines: [], shots: [] };
    try {
      const {
        findings,
        shots = [],
        only = null,
      } = await renderCheck(state, round.number, worker.id, {
        shotDir: round.shotDir?.dir ?? null,
      });

      const notDrawn = findings.some(({ kind }) => kind === 'not-drawn');

      return { lines: renderedFindingLinesOf(findings), shots, only, notDrawn };
    } catch (error) {
      console.error(`Studio v3: round render of ${worker.id}: ${error.message}`);
      worker.renderError = error.message;
      recorder?.verdict({ key: worker.key, type: 'round-render-failed', variant: worker.id, text: error.message });
      chat.setStatus(round.session, drawingStatusOf(round.workers, round.startedAt, now));

      return { lines: [], shots: [], failed: true };
    }
  };

  const active = (round, worker) => live(round) && !worker.ending;

  const contentKeyOf = ({ files, records }, state) => {
    const svgs = Object.entries(state.iconSvgs?.[state.icons?.svgKey] ?? {});

    return JSON.stringify([files, records, svgs.filter(([name]) => files.html.includes(name))]);
  };

  const replyOf = async (round, worker, event) => {
    if (!active(round, worker)) return;
    if (event.error) return finishWorker(round, worker, 'dropped');
    const text = variantMetaTextOf(worker.variant, worker.id === round.recommended);
    const files = await freeFilesOf(round, worker);
    try {
      layoutVariantOf(text, worker.id, files);
    } catch (error) {
      return refuse(round, worker, [`${round.dir}/${error.message}`]);
    }
    const { records, errors } = await plannedRecordsOf(round, worker);
    if (errors.length) return refuse(round, worker, errors);
    if (!active(round, worker)) return;
    try {
      await storeRecords(round, worker, records);
    } catch (error) {
      return refuse(round, worker, [error.message]);
    }
    if (!active(round, worker)) return;
    await writeAtomic(fileOf(round, worker), text);
    if (!active(round, worker)) return;
    worker.published = true;
    const state = await watch.tracked(() => startStateOf(round.folder, { pageId: START_PAGE_ID }));
    if (!active(round, worker)) return;
    const refusals = refusalsOf(round, worker, state);
    if (refusals.length) return refuse(round, worker, refusals, 'settled');
    const key = contentKeyOf({ files, records }, state);
    if (key === worker.renderedKey) return finishWorker(round, worker, 'settled');
    const rendered = await renderedOf(round, worker, state);
    if (!active(round, worker)) return;
    if (rendered.failed) return finishWorker(round, worker, 'settled');
    // Before `best` and `renderedKey`: either would let a page that is not drawn survive the round.
    if (rendered.notDrawn) return refuse(round, worker, rendered.lines);
    worker.renderedKey = key;
    if (!worker.best || rendered.lines.length <= worker.best.findings) {
      worker.best = { files, records, findings: rendered.lines.length };
    }
    if (worker.looks >= MAX_LOOKS || !(rendered.lines.length || rendered.shots.length)) {
      return finishWorker(round, worker, 'settled');
    }
    worker.looks++;
    await sendBack(round, worker, rendered.lines, {
      shots: rendered.shots,
      only: rendered.only ?? onlyNodesOf(files.html),
      again: worker.looks > 1,
    });
  };

  const refusalsOf = (round, worker, state) =>
    state.layoutRounds?.find(({ number }) => number === round.number)?.variants.find(({ id }) => id === worker.id)?.page
      .component?.refusals ?? [];

  /** Sends a page Studio cannot draw back once; after that the version rendered before it stays, or the worker ends as `end`. */
  const refuse = async (round, worker, lines, end = 'dropped') => {
    if (!active(round, worker)) return;
    if (worker.refusalRepairs >= MAX_REFUSAL_REPAIRS) {
      return finishWorker(round, worker, worker.best ? 'settled' : end);
    }
    worker.refusalRepairs++;
    await sendBack(round, worker, lines);
  };

  const sendBack = async (round, worker, lines, { shots = [], only = null, again = false } = {}) => {
    worker.state = 'repairing';
    chat.setStatus(round.session, drawingStatusOf(round.workers, round.startedAt, now));
    await refresh(round);
    if (!active(round, worker)) return;
    worker.agent.send(repairPromptOf(lines, { shots, files: filesNamedOf(round, worker), only, again }), {
      images: shots.map(({ path }) => path),
    });
  };

  const restoreBestOf = async (round, worker) => {
    const { files, records } = worker.best;
    await Promise.all([
      writeAtomic(fileOf(round, worker, 'html'), files.html),
      writeAtomic(fileOf(round, worker, 'css'), files.css),
      storeRecords(round, worker, records),
    ]);
  };

  const finishWorker = async (round, worker, state) => {
    if (worker.ending) return;
    worker.ending = true;
    worker.endedAt = now();
    clearTimeout(worker.timer);
    worker.steps.stop();
    worker.agent.stop();
    // The state changes only after the restore: a round closes as soon as every worker is settled or dropped, and it reads the files then.
    if (state === 'settled' && worker.best && live(round)) await restoreBestOf(round, worker);
    worker.state = state;
    if (!live(round)) return;
    if (state === 'dropped') {
      worker.published = false;
      await removeFilesOf(round, worker);
    }
    if (round.workers.every(({ state: done }) => done === 'settled' || done === 'dropped')) return closeRound(round);
    chat.setStatus(round.session, drawingStatusOf(round.workers, round.startedAt, now));
    await refresh(round);
  };

  const refresh = (round) => watch.refresh(round.key, round.session.productId);

  /** Releases the findings the workers left in the round: each had its repairs, so they no longer keep the person from it. Returns them. */
  const releaseLeftoversOf = async (round) => {
    const tag = activeRoundOf(round.folder).tag;
    const state = await watch.tracked(() => startStateOf(round.folder, { pageId: START_PAGE_ID }));
    if (!live(round)) return [];
    const leftovers = roundFindingsOf({ state }).filter((finding) => finding.round === tag);
    watch.releaseRoundFindings(
      round.session.productId,
      leftovers.map(({ key }) => key),
    );

    return leftovers;
  };

  const closeRound = async (round) => {
    const survivors = [];
    for (const worker of round.workers.filter(({ state }) => state === 'settled')) {
      const { html, css } = await freeFilesOf(round, worker);
      const page = JSON.stringify([html, css]);
      const twin = survivors.find((survivor) => survivor.page === page);
      if (twin) await removeFilesOf(round, worker);
      else survivors.push({ worker, page, name: worker.name });
    }
    if (!live(round)) return;
    const recommended =
      survivors.find(({ worker }) => worker.id === round.recommended) ?? (survivors.length > 1 ? survivors[0] : null);
    if (recommended && recommended.worker.id !== round.recommended) {
      const path = fileOf(round, recommended.worker);
      await writeAtomic(
        path,
        `${JSON.stringify({ ...JSON.parse(await readFile(path, 'utf8')), recommended: true }, null, 2)}\n`,
      );
    }
    if (!live(round)) return;
    const leftovers = await releaseLeftoversOf(round);
    if (!live(round)) return;
    round.closed = true;
    await Promise.all(
      WORKER_RECORDS.map(({ kind }) => rm(join(round.folder, round.dir, kind), { recursive: true, force: true })),
    );
    clearTimeout(round.refreshTimer);
    rounds.delete(round.folder);
    dropShots(round);
    await refresh(round);
    if (survivors.length >= 2) {
      const text = announcementOf(
        survivors.map(({ name }) => name),
        recommended.name,
      );
      const id = randomUUID();
      chat.record(round.session, (items) => withAgentText(items, id, text));
      emit({ key: round.key, type: 'text', id, text });
      for (const line of new Set(leftovers.filter(({ variant }) => variant).map(roundGaveUpLineOf))) {
        emit({ key: round.key, type: 'error', text: line });
      }
    } else {
      emit({
        key: round.key,
        type: 'error',
        text: 'Studio hat die Entwürfe der Startseite nicht übernommen: weniger als zwei Varianten haben die Prüfung bestanden.',
      });
    }
    chat.releaseBusy(round.session);
  };

  /** The send options that open the first start page round for a message to the `requested` step on page `pageId`: the brief instruction and the fan-out, or none once the start page has a round or a pick, a round runs, or the CLI is Codex. */
  const firstRoundOf = async (folder, requested, pageId = START_PAGE_ID) => {
    if (pageId !== START_PAGE_ID || rounds.has(folder)) return {};
    if (readAgentSettingsSync(agentSettingsPath).cli === 'codex') return {};
    if (sessionStepFor(await stepOf(folder), requested) !== 'startseite' || (await hasStartPageOf(folder))) return {};

    return { instruction: LAYOUT_BRIEF_INSTRUCTION, fanOut: { pageId: START_PAGE_ID } };
  };

  const stop = () => {
    for (const round of rounds.values()) {
      round.closed = true;
      clearTimeout(round.refreshTimer);
      dropShots(round);
      for (const worker of round.workers) {
        clearTimeout(worker.timer);
        worker.steps.stop();
        worker.agent.stop();
      }
    }
    rounds.clear();
  };

  return { start, firstRoundOf, activeRoundOf, owns, blocks, marked, stop };
}
