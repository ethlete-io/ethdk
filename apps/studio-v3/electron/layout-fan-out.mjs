import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { readAgentSettingsSync } from './agent-settings.mjs';
import { withoutDrawings } from './drawings-file.mjs';
import { picturedIn, sessionStepFor, stepFactsOf } from './agent-session.mjs';
import { agentOf, pageInstructionsOf } from './agent-process.mjs';
import { agentStepsOf, usageLabelOf } from './agent-status.mjs';
import { writeAtomic } from './atomic-write.mjs';
import { withAgentText } from './chat-log.mjs';
import { DATA_DIR, readRoundBase, roundDataOf } from './data-sets.mjs';
import { serialized } from './queue.mjs';
import { finishReplaceFiles, replaceFiles } from './start-page-replace.mjs';
import {
  layoutRoundNumberOf,
  layoutVariantOf,
  pageFilesOf,
  roundFileIdOf,
  START_PAGE_ID,
  wishTextsOf,
} from './page.mjs';
import { lookIconsDirOf, lookOf } from './page-look.mjs';
import { draftStatesOf } from './page-draft.mjs';
import { isStartPagePicked, readText, startStateOf, stepOf } from './product-state.mjs';
import {
  drawnPageOf,
  freshLook,
  mayRefuse,
  nextLookOf,
  repairPromptOf,
  roundDrawingsOf,
  withOpenedOf,
} from './round-look.mjs';
import { renderedFindingLinesOf } from './round-render.mjs';
import { copyWritten, landsLater, takenOfProduct } from './shown-copy.mjs';
import { showDraft } from './round-drafts.mjs';
import { DRAWING, placeholderOf } from './round-starts.mjs';
import { baseOf } from './sdk-base.mjs';
import { failedLineOf, listedOf, roundGaveUpLinesOf } from './turn-check.mjs';
import { splitCheckOf } from './adopt.mjs';
import { markFindingsOf, recommendedOf, roundFindingsOf } from './round-check.mjs';
import { turnWritesOf } from './turn-writes.mjs';
import { themesFactOf } from './vocabulary-prompt.mjs';
import { productThemesOf } from '../src/app/direction-theme.ts';

const MAX_WORKERS = 3;
const WORKER_TOOLS = 'Read,Write,Edit,Glob,Grep';
const WORKER_TIMEOUT_MS = 10 * 60 * 1000;
const VARIANT_ID = /^[a-z0-9][a-z0-9-]*$/u;
const STEP_REFRESH_MS = 400;
/** The extension of what Studio notes beside a draft it does not offer: its variant and why it was refused. */
const UNDRAWN = 'undrawn.json';
/** The files of one version of a variant, kept and restored together with its data file (`setsFileOf`). */
const VERSION_FILES = ['html', 'css', 'component.ts', 'drawings.html'];

/** Appended to the agent message that opens the first start page round (the logo, or a message or an answer in the chat before any round): the agent answers with one idea per variant instead of the variant files. */
const LAYOUT_BRIEF_INSTRUCTION = `Studio draws the start page as two or three variants, one session each. First follow "Pictures for the next design". If you need to ask, write only the question file, reply in one short German sentence and end the turn. Otherwise write no file but the questions with "whileDrawing", if you have any. Name a different idea for each variant and answer with only this JSON, no other text:
{"variants": [{"id": "<variant id>", "name": "<Name>", "recommended": true, "direction": "<the idea>", "why": "<the idea in one short German sentence>", "meets": ["<wish>"]}]}
Ids of lowercase letters, digits and dashes, exactly one with "recommended": true. "meets" as under „Start page“; "direction" plans no place for a wish it leaves out.`;

const LOOK_FORMAT = `"foundations": {
  "colors": {"primary": "<#rrggbb>", "accent": "<#rrggbb>", "background": "<#rrggbb>", "surface": "<#rrggbb>", "border": "<#rrggbb>", "text": "<#rrggbb>", "textMuted": "<#rrggbb>", "success": "<#rrggbb>", "warning": "<#rrggbb>", "danger": "<#rrggbb>", "material": {"alpha": <number>, "blur": <px>, "edge": <number>}},
  "typography": {"heading": {"font": "<font>", "weight": <number>}, "body": {"font": "<font>"}},
  "spacing": {"base": <px>, "steps": [<7 rising whole numbers>], "radius": {"sm": <px>, "md": <px>, "lg": <px>}},
  "icons": {"set": "<icon set>"}}`;

const LOOK_BRIEF_INSTRUCTION = `Nothing of the look is picked yet, so each variant also carries its own foundations, built as "Foundations" says:
${LOOK_FORMAT}
Each page is a different answer to the brief, in how it is built and in how it looks. Choose the values of all pages beside each other.`;

const AGAIN_INSTRUCTION = `Drafts of the last attempt lie in \`pages/start/layouts-round-1/\`, none is offered. Each session repairs the files of its id first, so keep the ids and foundations (\`<id>.undrawn.json\`) unless the person asks for something else.`;

const briefRepairOf = (errors) => `Studio cannot read the brief:
${errors.map((error) => `- ${error}`).join('\n')}
Answer again with only the whole corrected JSON.`;

const WORKER_STATE_LABEL = { running: 'zeichnet', repairing: 'prüft', settled: 'fertig', dropped: 'abgebrochen' };

const drawingStatusOf = (workers, startedAt, now) => () => {
  const alive = workers.filter(({ state }) => state !== 'dropped');
  const done = alive.filter(({ state }) => state === 'settled').length;
  const seconds = Math.max(0, Math.floor((now() - startedAt) / 1000));
  const text = `Zeichnet ${alive.length} ${alive.length === 1 ? 'Seite' : 'Seiten'}${done ? ` · ${done} von ${alive.length} fertig` : ''} · ${seconds} s`;
  const variants = workers.map((worker) => ({
    id: worker.id,
    name: worker.name,
    why: worker.variant.why,
    state: WORKER_STATE_LABEL[worker.state],
    usage: usageLabelOf((worker.endedAt ?? now()) - worker.startedAt, worker.steps.tokens()),
    steps: worker.steps.steps(),
    error: worker.renderError ? 'Bildprüfung ging nicht' : null,
  }));

  return { text, round: { variants } };
};

const textOf = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);

const holdsJson = (text) => /\{[\s\S]*\}/u.test(String(text ?? ''));

const jsonOfReply = (text) => {
  const reply = String(text ?? '');
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('Die Antwort enthält kein JSON');

  return JSON.parse(reply.slice(start, end + 1));
};

/** The layout brief in the reply of the shared turn; with `looks` each variant also needs its own foundations. `brief` is null when `errors` names a fault. */
const layoutBriefOf = (text, { looks = false } = {}) => {
  try {
    const brief = variantsOfBrief(text);
    const errors = looks ? brief.flatMap(lookErrorsOf) : [];

    return { brief: errors.length ? null : brief.map((variant) => (looks ? variant : withoutLook(variant))), errors };
  } catch (error) {
    return { brief: null, errors: [error.message] };
  }
};

/** The look in the text of an `<id>.json`, also one Studio cannot read. */
const writtenLookOf = (text) => {
  try {
    return JSON.parse(text)?.foundations;
  } catch {
    return text;
  }
};

const withoutLook = (variant) => ({ ...variant, foundations: undefined });

const lookErrorsOf = ({ foundations, ...head }) => {
  try {
    lookOf(foundations, head);

    return [];
  } catch (error) {
    return error.message.split('; ');
  }
};

const variantsOfBrief = (text) => {
  const variants = jsonOfReply(text)?.variants;
  if (!Array.isArray(variants) || variants.length < 2 || variants.length > MAX_WORKERS) {
    throw new Error('Der Brief braucht zwei oder drei Varianten');
  }
  const brief = variants.map((variant) => {
    const id = textOf(variant?.id);
    const name = textOf(variant?.name);
    const direction = textOf(variant?.direction);
    const why = textOf(variant?.why);
    if (!id || !VARIANT_ID.test(id) || !name || !direction || !why) {
      throw new Error('Jede Variante braucht "id", "name", "direction" und "why"');
    }

    return {
      id,
      name,
      direction,
      why,
      meets: wishTextsOf(variant.meets),
      recommended: variant.recommended === true,
      foundations: variant.foundations,
    };
  });
  if (new Set(brief.map(({ id }) => id)).size !== brief.length)
    throw new Error('Die Varianten-ids sind nicht eindeutig');
  if (brief.filter(({ recommended }) => recommended).length !== 1) {
    throw new Error('Genau eine Variante braucht "recommended": true');
  }

  return brief;
};

/** The `<id>.json` text Studio writes for a worker's free page: the name, `why`, met wishes and look of the brief, its recommendation and its place in the brief. */
const variantMetaTextOf = ({ name, why, meets, foundations }, { recommended, place }) =>
  `${JSON.stringify({ name, why, meets, recommended, place, foundations }, null, 2)}\n`;

const setsFileOf = (dir, id) => `${dir}/${DATA_DIR}/${id}.json`;

/** Whether `path` lies in the round folder `dir` as a file of variant `id`: `<id>.<ext>`, or `<id>` as a file or folder one level down. */
const isOfVariant = (dir, id) => (path) => {
  if (!path.startsWith(`${dir}/`)) return false;
  const [first, second = first] = path.slice(dir.length + 1).split('/');

  return second.split('.')[0] === id;
};

const lookLineOf = (variant) => {
  if (!variant.foundations) return '';
  const { colors, fonts, radius } = lookOf(variant.foundations, variant).direction;

  return ` Look: ${colors.primary} and ${colors.text} on ${colors.background}, ${fonts.heading} with ${fonts.body}, radius ${radius}.`;
};

const closenessLineOf = (variant, folder) => {
  if (!picturedIn(folder)) return '';

  return variant.recommended
    ? '\nThis page stays close to what the person pictures: where the direction says otherwise, their own words hold.'
    : '\nThis page may depart from what the person pictures.';
};

const lookFactOf = (variant, sdkBase) => {
  const { direction, foundations } = lookOf(variant.foundations, variant);
  const levels = sdkBase ? `\nIts ${themesFactOf(productThemesOf(direction, foundations.farben.colors))}.` : '';

  return `\nYour look, the values Studio sets on your page: ${JSON.stringify(variant.foundations)}${levels}`;
};

/** The first message of one variant worker, complete in itself for any model: what Studio knows of the product in `folder`, the message that opened the round, its own direction and its siblings'. */
export const workerPromptOf = (variant, brief, folder, request = null, sdkBase = false) => {
  const siblings = brief
    .filter(({ id }) => id !== variant.id)
    .map((sibling) => `- „${sibling.name}“: ${sibling.direction}${lookLineOf(sibling)}`)
    .join('\n');
  const facts = stepFactsOf(folder, 'startseite');
  const dir = `${pageFilesOf(START_PAGE_ID).dir}/layouts-round-1`;
  const hasLook = !!variant.foundations;
  const icons = hasLook
    ? `an icon your set lacks as \`${lookIconsDirOf(1, variant.id)}/<name>.svg\`, never in \`assets/icons/\``
    : 'an icon the adopted set lacks as a new `assets/icons/<name>.svg`';

  return `You draw one variant of the first start page round; Studio runs one session per variant in parallel.
${facts.length ? `What Studio knows of the product (do not read these files again):\n${facts.join('\n')}\n` : ''}${request ? `The message that opened this round: ${request}\n` : ''}Your variant: id \`${variant.id}\`, name „${variant.name}“. Direction: ${variant.direction}${variant.meets?.length ? `\nThe wishes the person can meet on it: ${variant.meets.map((wish) => `„${wish}“`).join(', ')}` : ''}${closenessLineOf(variant, folder)}${hasLook ? lookFactOf(variant, sdkBase) : ''}
The other variants:
${siblings}
Design this page. Read \`assets/images.json\`, the rows of the sets in \`data/\`${hasLook ? '' : ' and any further file of `foundations/`'} as you need them.
Write the page as „Page files“ says with Write and Edit, in this order, since Studio shows it while you write its html: when your page repeats over a new data set, \`${setsFileOf(dir, variant.id)}\`; \`${dir}/${variant.id}.component.ts\` (only when the html reads values: one exported class that holds all of them and reads no \`document\`, of \`window\` only \`matchMedia\`; Studio writes the imports and the decorator); \`${dir}/${variant.id}.css\` (only for what utilities cannot say); then \`${dir}/${variant.id}.html\`; last, when the page opens or changes something on an action, \`${dir}/${variant.id}.drawings.html\`: \`<page data-drawing="Ruhe"></page>\`, then one such tag per state, with a short German name and \`data-press="<id>"\`, the \`id\`s of the html to press in order, or \`[<member>]="<value>"\` for a \`signal\` of the class with a literal value. Studio shows you each state. The data file holds \`{ "sets": { "<set id>": <data set> } }\` with every data set your page repeats over that \`${DATA_DIR}/\` does not hold yet, each in the format of \`${DATA_DIR}/<id>.json\`, and beside \`sets\` the \`entries\` your sets name and \`${DATA_DIR}/entries/\` lacks. Write no other file, except ${icons} (see Icons on a page); Studio writes \`${dir}/${variant.id}.json\` itself. End the turn with one short sentence.`;
};

const announcementOf = (names, recommended, missing) => {
  return `${names.length === 1 ? 'Eine Seite ist fertig' : `${names.length === 3 ? 'Drei' : 'Zwei'} Seiten zur Auswahl`}: ${listedOf(names)}.${recommended ? ` Empfohlen: „${recommended}“.` : ''}${missing.length ? ` ${failedLineOf(missing)}` : ''}`;
};

const hasStartPageOf = async (folder) => {
  const { dir, page } = pageFilesOf(START_PAGE_ID);
  if (existsSync(join(folder, page))) return true;

  const rounds = (await readdir(join(folder, dir)).catch(() => [])).filter(
    (name) => layoutRoundNumberOf(name) !== null,
  );
  const files = await Promise.all(rounds.map((name) => readdir(join(folder, dir, name)).catch(() => [])));

  return files.flat().some((file) => roundFileIdOf(file) !== null);
};

const DRAWING_STATE = { running: DRAWING, repairing: 'Wird geprüft' };

const workerPlaceholderOf = (worker) =>
  placeholderOf({
    id: worker.id,
    name: worker.name,
    why: worker.variant.why,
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
  draftEveryMs = undefined,
  renderCheck = null,
  renderBitmaps = null,
  savePng = null,
  openRender = null,
  starts = null,
  now = () => performance.now(),
}) {
  const rounds = new Map();

  const activeRoundOf = (folder) => {
    const round = rounds.get(folder);
    if (!round) return null;
    const inWork = new Set(
      round.workers.filter(({ state }) => ['running', 'repairing'].includes(state)).map(({ id }) => id),
    );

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

  const start = async (key, session, brief) => {
    try {
      await begin(key, session, brief);
    } catch (error) {
      await startFailed(key, session, error);
    }
  };

  const startFailed = async (key, session, error) => {
    logFailure({ key }, error);
    starts?.end(session.productId, 'layout');
    const round = rounds.get(join(session.root, session.productId));
    if (round?.session !== session) {
      if (!isCurrent(session.generation) || session.isStopping) return;
      void watch.emitStart(key, session.productId).catch((failure) => logFailure({ key }, failure));

      return tellNothingDrawn(key, session);
    }
    if (!live(round)) return dropShots(round);
    await Promise.all(round.workers.map((worker) => finishWorker(round, worker, endStateOf(worker))));
    await closeRound(round);
  };

  const begin = async (
    key,
    session,
    { result, text: held = null, request = null, asksForPictures = false, looks = false, isRepaired = false },
  ) => {
    if (asksForPictures) return fallBack(key, session, held);
    const folder = join(session.root, session.productId);
    const at = session.generation;
    const dir = pageFilesOf(START_PAGE_ID).dir;
    const existing = await hasStartPageOf(folder);
    if (session.isStopping) return;
    const { brief, errors } = layoutBriefOf(result, { looks });
    if (!brief && holdsJson(result) && !isRepaired && !existing && !rounds.has(folder) && isCurrent(at)) {
      return chat.send(key, session.productId, briefRepairOf(errors), {
        silent: true,
        quiet: true,
        step: session.step,
        only: session,
        at,
        fanOut: { pageId: START_PAGE_ID, looks, request, isRepaired: true },
      });
    }
    if (!brief || existing || rounds.has(folder) || !isCurrent(at)) return fallBack(key, session, held);

    const settings = readAgentSettingsSync(agentSettingsPath);
    const sdkBase = (await baseOf(session.root, session.productId)) === 'sdk';
    if (!isCurrent(at) || session.isStopping) return;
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
      shownBefore: [],
      writing: new Set(),
    };
    rounds.set(folder, round);
    round.shownBefore = Object.keys(await takenOfProduct(folder));
    if (!live(round)) return;
    openRender?.();
    if (renderCheck) round.shotDir = await shotDirOf(round);
    if (!live(round)) return void dropShots(round);
    await writing(round, mkdir(join(folder, round.dir), { recursive: true }));
    if (!live(round)) return void dropShots(round);
    const leftOf = await Promise.all(brief.map((variant) => leftLineOf(round, variant)));
    if (!live(round)) return void dropShots(round);
    for (const [at, variant] of brief.entries())
      startWorker(round, variant, brief, { settings, sdkBase, request, left: leftOf[at] });
    round.startedAt = now();
    starts?.end(session.productId, 'layout');
    chat.setStatus(session, drawingStatusOf(round.workers, round.startedAt, now));
    await refresh(round);
  };

  /** Counts `work`, a write into the product, as one a stop of `round` waits for. */
  const writing = (round, work) => {
    round.writing.add(work);

    return work.finally(() => round.writing.delete(work));
  };

  const writeText = async (round, worker, text, ext) => {
    await writing(round, writeAtomic(fileOf(round, worker, ext), text));
    worker.writes.wrote(fileOf(round, worker, ext));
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

  const leftLineOf = async (round, variant) => {
    if (!existsSync(fileOf(round, variant, 'html'))) return '';
    const note = await tried(round, async () => JSON.parse(await readText(fileOf(round, variant, UNDRAWN))));
    const refused = Array.isArray(note?.refused) ? note.refused : [];

    return `\nYour files of the last attempt are still there. Read them first and repair them, keep the design, do not start from nothing.${refused.length ? ` Studio could not draw them:\n${refused.map((line) => `- ${line}`).join('\n')}` : ''}`;
  };

  const startWorker = (round, variant, brief, { settings, sdkBase, request, left }) => {
    const worker = {
      id: variant.id,
      name: variant.name,
      variant,
      sessionId: randomUUID(),
      state: 'running',
      startedAt: now(),
      endedAt: null,
      ending: false,
      ...freshLook(),
      published: false,
      key: `${round.key}#layouts-round-${round.number}/${variant.id}`,
      steps: agentStepsOf({ folder: round.folder, now }),
      writes: turnWritesOf({ cwd: round.folder }),
      ended: null,
    };
    const message = `${workerPromptOf(variant, brief, round.folder, request, sdkBase)}${left}`;
    worker.agent = spawnAgent({
      cwd: round.folder,
      settings,
      sessionId: worker.sessionId,
      resume: false,
      instructions: pageInstructionsOf(sdkBase),
      tools: WORKER_TOOLS,
      addDirs: round.shotDir ? [round.shotDir.dir] : [],
      onChunk: recorder ? (chunk) => recorder.chunk(worker.key, chunk) : undefined,
      onWriting: draftStatesOf({
        isTemplate: (path) => resolve(round.folder, path) === fileOf(round, worker, 'html'),
        write: (html) => void draft(round, worker, html),
        everyMs: draftEveryMs,
        now,
      }),
      onUnread: (event, since) => worker.writes.event(event, since),
      onEvent: (event, since) => {
        const status = worker.steps.status();
        worker.steps.handle(event);
        worker.writes.event(event, since);
        if (!worker.published && worker.steps.status() !== status) refreshSoon(round);
        if (event.type === 'exit') return void finishWorker(round, worker, endStateOf(worker));
        if (event.type === 'turn-end') {
          void replyOf(round, worker, event).catch((error) => {
            logFailure(round, error);

            return finishWorker(round, worker, endStateOf(worker));
          });
        }
      },
    });
    round.workers.push(worker);
    worker.timer = setTimeout(() => void finishWorker(round, worker, endStateOf(worker)), workerTimeoutMs);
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
  };

  const endStateOf = (worker, end = 'unread') => (worker.best ? 'settled' : end);

  const logFailure = (round, error) => console.error(`Studio v3: ${round.key}: ${error?.stack ?? error}`);

  /** Every step that ends a worker or a round and can fail runs in here: an end that stops half way never closes the round. */
  const tried = async (round, step, otherwise = null) => {
    try {
      return await step();
    } catch (error) {
      logFailure(round, error);

      return otherwise;
    }
  };

  const fileOf = (round, worker, ext = 'json') => join(round.folder, round.dir, `${worker.id}.${ext}`);

  const draft = async (round, worker, html) => {
    const [path, json] = ['html', 'json'].map((ext) => `${round.dir}/${worker.id}.${ext}`);
    const meta = variantMetaTextOf(worker.variant, { recommended: false, place: round.workers.indexOf(worker) });
    const isWanted = () => active(round, worker);
    await showDraft(round.folder, { path, html, texts: { [json]: meta }, isWanted });
    if (isWanted()) refreshSoon(round);
  };

  /** Takes the draft of `worker` out of the choice: without its `<id>.json` no reader offers it, and all else it wrote stays. */
  const setAside = (round, worker) => {
    const noted = async () => {
      const foundations = writtenLookOf(await tried(round, () => readText(fileOf(round, worker))));
      const refused = (worker.refused ?? []).map((line) =>
        line.replace(`${round.dir}/${worker.id}.json:`, `${round.dir}/${worker.id}.${UNDRAWN}:`),
      );
      const note = { ...worker.variant, ...(foundations ? { foundations } : {}), refused };
      await writeText(round, worker, `${JSON.stringify(note, null, 2)}\n`, UNDRAWN);
    };
    const moved = async () => {
      if (existsSync(fileOf(round, worker, 'html'))) await tried(round, noted);
      await tried(round, () => rm(fileOf(round, worker), { recursive: true, force: true }));
    };

    return writing(round, moved());
  };

  const filesNamedOf = (round, worker) =>
    `${VERSION_FILES.map((ext) => `\`${round.dir}/${worker.id}.${ext}\``).join(', ')} und für Datensätze \`${setsFileOf(round.dir, worker.id)}\`${worker.variant.foundations ? ` (liegt der Fehler im Aussehen: "foundations" in \`${round.dir}/${worker.id}.json\`)` : ''}`;

  const dataErrorsOf = async (round, worker, text) => {
    const { errors } = roundDataOf(text, await readRoundBase(round.folder));

    return errors.map((line) => `${setsFileOf(round.dir, worker.id)}: ${line}`);
  };

  const versionPathsOf = (round, worker) => ({
    ...Object.fromEntries(VERSION_FILES.map((ext) => [ext, `${round.dir}/${worker.id}.${ext}`])),
    data: setsFileOf(round.dir, worker.id),
  });

  /** The text of each of `versionPathsOf`, null for a missing file. */
  const versionFilesOf = async (round, worker) =>
    Object.fromEntries(
      await Promise.all(
        Object.entries(versionPathsOf(round, worker)).map(async ([key, path]) => [
          key,
          await readText(join(round.folder, path)),
        ]),
      ),
    );

  const renderFailedOf = (round, worker) => (error) => {
    if (!live(round)) return;
    console.error(`Studio v3: round render of ${worker.id}: ${error.message}`);
    worker.renderError = error.message;
    recorder?.verdict({ key: worker.key, type: 'round-render-failed', variant: worker.id, text: error.message });
    chat.setStatus(round.session, drawingStatusOf(round.workers, round.startedAt, now));
  };

  const active = (round, worker) => live(round) && !worker.ending;

  /** What the worker left of its page, and in `errors` why Studio cannot read it. */
  const headOf = async (round, worker) => {
    const errors = await takeLookOf(round, worker);
    const text = variantMetaTextOf(worker.variant, {
      recommended: worker.id === round.recommended,
      place: round.workers.indexOf(worker),
    });
    const { html, css, data } = await versionFilesOf(round, worker);
    try {
      layoutVariantOf(text, worker.id, { html, css: css ?? '' });
    } catch (error) {
      errors.unshift(`${round.dir}/${error.message}`);
    }

    return { errors, text, html, data };
  };

  /** Writes `text` as the `<id>.json` of the worker and reads its page as the person gets it; null once it is not `isWanted` any more. */
  const publishedOf = async (round, worker, text, isWanted) => {
    if (!isWanted()) return null;
    await writeText(round, worker, text);
    if (!isWanted()) return null;
    worker.published = true;
    const state = await watch.tracked(() => startStateOf(round.folder, { pageId: START_PAGE_ID }));
    if (!isWanted()) return null;
    const { refusals = [], blocksPick = false, error = null } = componentOf(round, worker, state);
    // A template that does not parse cannot be split either: the split would name the same error again.
    const { reason: uncut, refused: marks } = blocksPick
      ? { reason: null, refused: [] }
      : await splitCheckOf(round.folder, { round: round.number, id: worker.id });
    if (!isWanted()) return null;

    return {
      state,
      lines: [...refusals, ...(uncut ? [`${round.dir}/${worker.id}.html: ${uncut}`] : [])],
      marks,
      isUndrawable: !!(uncut || blocksPick || error),
    };
  };

  const renderOf = async (round, worker, state) => {
    if (!renderCheck) return { findings: [] };
    const dir = round.shotDir?.dir ?? null;
    const drawn = variantIn(round, worker, state);
    const { rendered } = await drawnPageOf({
      state,
      round: round.number,
      shown: drawn,
      render: (one, id) => renderCheck(one, round.number, id, { shotDir: dir }),
    });

    return withOpenedOf(
      {
        state,
        id: worker.id,
        drawId: `${round.number}-${worker.id}-${worker.looks}`,
        component: drawn.page.component,
        drawn,
        drawings: await roundDrawingsOf(round.folder, round.dir, worker.id),
        dir,
        renderBitmaps,
        savePng,
      },
      rendered,
    );
  };

  /** How a worker ends whose last version nobody read, as its time was over or its session failed: the page stands when it draws. */
  const unreadEndOf = async (round, worker) => {
    await worker.ended;
    if (!live(round) || !existsSync(fileOf(round, worker, 'html'))) return 'dropped';
    const { errors, text } = await headOf(round, worker);
    worker.refused = errors;
    if (errors.length) return 'dropped';
    const read = await publishedOf(round, worker, text, () => live(round));
    if (!read) return 'dropped';
    worker.refused = read.lines;
    if (read.isUndrawable) return 'dropped';
    const { findings } = await renderOf(round, worker, read.state).catch((error) => {
      renderFailedOf(round, worker)(error);

      return { findings: [] };
    });
    if (!findings.some(({ kind }) => kind === 'not-drawn')) return 'settled';
    worker.refused = renderedFindingLinesOf(findings);

    return 'dropped';
  };

  const replyOf = async (round, worker, event) => {
    if (!active(round, worker)) return;
    if (event.error) {
      logFailure(round, event.error);

      return finishWorker(round, worker, endStateOf(worker));
    }
    const { errors, text, html, data } = await headOf(round, worker);
    const dataErrors = await dataErrorsOf(round, worker, data);
    const isDataUntold = dataErrors.length > 0 && !worker.dataTold;
    worker.dataTold ||= isDataUntold;
    if (errors.length) {
      const { designRefusalsOf } = await import('./design-refusals.mjs');
      const { sourceRefusalsIn } = await import('./source-refusals.mjs');

      return refuse(round, worker, [
        ...errors,
        ...dataErrors,
        ...designRefusalsOf(html ?? '', `${worker.id}.html`),
        ...sourceRefusalsIn(fileOf(round, worker, 'component.ts'), round.folder),
      ]);
    }
    const read = await publishedOf(round, worker, text, () => active(round, worker));
    if (!read) return;
    const { state, lines, marks, isUndrawable } = read;
    const pageId = START_PAGE_ID;
    const unsplit = markFindingsOf({ pageId, round: round.number, variant: worker, refused: marks });
    const open = [...openLinesOf(round, worker, state), ...unsplit.map(({ text }) => text)];
    if (!lines.length && isDataUntold) return sendBack(round, worker, [...dataErrors, ...open]);
    if (lines.length)
      return refuse(round, worker, [...dataErrors, ...lines, ...open], isUndrawable ? 'dropped' : 'settled');
    // Read after `startStateOf`, which writes the head of the class: read before it, an unchanged page counts as a new version.
    const files = await versionFilesOf(round, worker);
    if (!active(round, worker)) return;
    const next = await nextLookOf(worker, {
      content: { files, look: variantIn(round, worker, state)?.look ?? null, text, variant: worker.variant },
      state,
      open,
      render: () => renderOf(round, worker, state),
      onFailed: renderFailedOf(round, worker),
    });
    if (!active(round, worker)) return;
    if (next.type === 'settled') return finishWorker(round, worker, 'settled');
    if (next.type === 'refused') return refuse(round, worker, next.lines);
    await sendBack(round, worker, next.lines, next);
  };

  /** Takes the look the worker left in its `<id>.json`; returns why Studio cannot read it. */
  const takeLookOf = async (round, worker) => {
    const { foundations: planned, ...head } = worker.variant;
    const own = planned ? await readText(fileOf(round, worker)) : null;
    if (own === null) return [];
    try {
      const { foundations } = JSON.parse(own);
      lookOf(foundations, head);
      worker.variant = { ...head, foundations };

      return [];
    } catch (error) {
      return [`${round.dir}/${worker.id}.json: ${error.message}`];
    }
  };

  const variantIn = (round, worker, state) =>
    state.layoutRounds?.find(({ number }) => number === round.number)?.variants.find(({ id }) => id === worker.id);

  const componentOf = (round, worker, state) => variantIn(round, worker, state)?.page.component ?? {};

  const openLinesOf = (round, worker, state) =>
    roundFindingsOf({ state })
      .filter(({ key }) => key.startsWith(`round:${round.dir}/${worker.id}.html:`))
      .filter(({ rule, unseen }) => rule !== 'design-refusal' && !unseen)
      .map(({ text }) => text);

  /** Sends a page Studio cannot draw back once; after that the version rendered before it stays, or the worker ends as `end`. */
  const refuse = async (round, worker, lines, end = 'dropped') => {
    if (!active(round, worker)) return;
    worker.refused = lines;
    if (!mayRefuse(worker)) {
      recorder?.verdict({ key: worker.key, type: 'round-refused', variant: worker.id, lines });

      return finishWorker(round, worker, endStateOf(worker, end));
    }
    await sendBack(round, worker, lines);
  };

  const sendBack = async (round, worker, lines, { undrawn = [], shots = [], only = null, again = false } = {}) => {
    worker.state = 'repairing';
    chat.setStatus(round.session, drawingStatusOf(round.workers, round.startedAt, now));
    await refresh(round);
    if (!active(round, worker)) return;
    const message = repairPromptOf(lines, { undrawn, shots, files: filesNamedOf(round, worker), only, again });
    recorder?.sent({ key: worker.key, sessionId: worker.sessionId, variant: worker.id, message, sent: message });
    worker.agent.send(message, { images: shots.map(({ path }) => path) });
  };

  const restoreBestOf = async (round, worker) => {
    const { text, variant, undrawn } = worker.best;
    const files = { ...worker.best.files };
    const drawings = files['drawings.html'];
    if (drawings && undrawn.length)
      files['drawings.html'] = withoutDrawings(
        drawings,
        undrawn.map(({ id }) => id),
      );
    const paths = versionPathsOf(round, worker);
    const texts = {
      [`${round.dir}/${worker.id}.json`]: text,
      ...Object.fromEntries(Object.entries(files).map(([key, content]) => [paths[key], content])),
    };
    const next = Object.fromEntries(Object.entries(texts).filter(([, content]) => content !== null));
    const remove = Object.keys(texts).filter((path) => texts[path] === null);
    const restored = serialized(round.folder, async () => {
      if (!live(round)) return;
      await finishReplaceFiles(round.folder);
      await landsLater(round.folder, () => replaceFiles(round.folder, { next, remove }));
      for (const path of Object.keys(texts)) worker.writes.wrote(join(round.folder, path));
    });
    await writing(round, restored);
    worker.variant = variant;
  };

  // Outside the queue of the product a `landsLater` of another task drops the copy, and the finished variant stays without its page.
  const copyInTurn = (folder, paths, options) => serialized(folder, () => copyWritten(folder, paths, options));

  const finishWorker = async (round, worker, end) => {
    if (worker.ending) return;
    worker.ending = true;
    worker.endedAt = now();
    clearTimeout(worker.timer);
    worker.steps.stop();
    worker.ended = worker.agent.stop();
    // The state changes only after the restore: a round closes as soon as every worker is settled or dropped, and it reads the files then.
    const restored = async () => {
      await restoreBestOf(round, worker);

      return end;
    };
    const isRestored = end === 'settled' && worker.best && live(round);
    const read = end === 'unread' ? await tried(round, () => unreadEndOf(round, worker), 'dropped') : end;
    const state = isRestored ? await tried(round, restored, 'dropped') : read;
    if (state === 'settled' && live(round)) {
      await copyInTurn(round.folder, [], { isMeant: isOfVariant(round.dir, worker.id), newOutside: round.dir });
    }
    // Before the state: the last worker closes the round as soon as every state is set, and would offer a half page still in its place.
    if (state === 'dropped' && live(round)) await setAside(round, worker);
    worker.state = state;
    if (!live(round)) return;
    if (state === 'dropped') {
      worker.published = false;
      await copyInTurn(round.folder, [], { isMeant: isOfVariant(round.dir, worker.id) });
    }
    const isLast = round.workers.every(({ state: done }) => done === 'settled' || done === 'dropped');
    if (!isLast) chat.setStatus(round.session, drawingStatusOf(round.workers, round.startedAt, now));
    // Before the round closes: it overtakes a read that began without the files of this worker, which would show the worker with neither text nor page.
    const shown = refresh(round);
    await (isLast ? closeRound(round) : shown);
  };

  const refresh = (round) => watch.refresh(round.key, round.session.productId);

  /** Releases the findings the workers left in the round: each had its repairs, so they no longer keep the person from it. Returns them with the state they stand in. */
  const releaseLeftoversOf = async (round) => {
    const tag = activeRoundOf(round.folder).tag;
    const state = await watch.tracked(() => startStateOf(round.folder, { pageId: START_PAGE_ID }));
    if (!live(round)) return null;
    const leftovers = roundFindingsOf({ state }).filter((finding) => finding.round === tag);
    watch.releaseRoundFindings(
      round.session.productId,
      leftovers.map(({ key }) => key),
    );

    return { state, leftovers };
  };

  const recommend = async (round, worker) => {
    const head = JSON.parse(await readFile(fileOf(round, worker), 'utf8'));
    if (live(round)) await writeText(round, worker, `${JSON.stringify({ ...head, recommended: true }, null, 2)}\n`);
  };

  const closeRound = async (round) => {
    const survivors = [];
    for (const worker of round.workers.filter(({ state }) => state === 'settled')) {
      const { html, css } = await versionFilesOf(round, worker);
      const page = JSON.stringify([html, css ?? '', worker.variant.foundations]);
      const twin = survivors.find((survivor) => survivor.page === page);
      if (twin) await setAside(round, worker);
      else survivors.push({ worker, page, name: worker.name });
    }
    if (!live(round)) return;
    const isPlannedLeft = survivors.some(({ worker }) => worker.id === round.recommended);
    if (!isPlannedLeft && survivors.length > 1) await tried(round, () => recommend(round, survivors[0].worker));
    if (!live(round)) return;
    const released = await tried(round, () => releaseLeftoversOf(round), { state: {}, leftovers: [] });
    if (!released || !live(round)) return;
    if (!survivors.length) {
      await rmdir(join(round.folder, round.dir)).catch(() => undefined);
      if (!live(round)) return;
    }
    const { state, leftovers } = released;
    round.closed = true;
    round.session.isRoundClosed = true;
    clearTimeout(round.refreshTimer);
    rounds.delete(round.folder);
    dropShots(round);
    await copyInTurn(round.folder, [round.dir]);
    await refresh(round);
    if (survivors.length) {
      const text = announcementOf(
        survivors.map(({ name }) => name),
        survivors.length === 1
          ? null
          : (recommendedOf(state.layoutRounds?.find(({ number }) => number === round.number)?.variants ?? [])?.name ??
              null),
        round.workers.filter((worker) => !survivors.some((one) => one.worker === worker)).map(({ name }) => name),
      );
      const id = randomUUID();
      chat.record(round.session, (items) => withAgentText(items, id, text));
      emit({ key: round.key, type: 'text', id, text });
      for (const line of roundGaveUpLinesOf(leftovers.filter(({ variant }) => variant))) {
        const told = { id: randomUUID(), text: line };
        chat.record(round.session, (items) => [...items, { kind: 'error', ...told }]);
        emit({ key: round.key, type: 'error', ...told });
      }
      chat.releaseBusy(round.session, 'round');
    } else tellNothingDrawn(round.key, round.session);
  };

  const tellNothingDrawn = (key, session) => {
    const line = { id: randomUUID(), text: 'Die Entwürfe der Startseite sind nicht gelungen.' };
    chat.record(session, (items) => [...items, { kind: 'error', ...line }]);
    emit({ key, type: 'error', ...line });
    chat.releaseBusy(session, 'broken');
  };

  /** The send options that open the first start page round for a message to the `requested` step on page `pageId`: the brief instruction and the fan-out, or none once the start page has a round or a pick, a round runs, or the CLI is Codex. */
  const firstRoundOf = async (folder, requested, pageId = START_PAGE_ID) => {
    if (pageId !== START_PAGE_ID || rounds.has(folder)) return {};
    if (readAgentSettingsSync(agentSettingsPath).cli === 'codex') return {};
    const step = await stepOf(folder);
    const opens = sessionStepFor(step, requested, { isPagePicked: isStartPagePicked(folder) }) === 'startseite';
    if (!opens || (await hasStartPageOf(folder))) return {};

    const { dir } = pageFilesOf(START_PAGE_ID);
    const isAgain = existsSync(join(folder, dir, 'layouts-round-1'));

    return {
      instruction: `${isAgain ? `${AGAIN_INSTRUCTION}\n` : ''}${LAYOUT_BRIEF_INSTRUCTION}\n${LOOK_BRIEF_INSTRUCTION}`,
      fanOut: { pageId: START_PAGE_ID, looks: true },
    };
  };

  const endRound = (round) => {
    round.closed = true;
    clearTimeout(round.refreshTimer);
    dropShots(round);
    for (const worker of round.workers) {
      clearTimeout(worker.timer);
      worker.steps.stop();
      worker.ended ??= worker.agent.stop();
    }
  };

  const stop = () => {
    for (const round of rounds.values()) endRound(round);
    rounds.clear();
  };

  /**
   * Ends the round of the product `folder` alone, null when none runs. `ended` resolves once no drawer can write any more; `names` says which files the drawers wrote,
   * `holds` which files lie in its folder, `isNew` which shown ones the round brought. The round holds its place until `leave`.
   */
  const stopIn = (folder) => {
    const round = rounds.get(folder);
    if (!round) return null;
    for (const worker of round.workers) if (!worker.ending) worker.writes.ending();
    endRound(round);
    const before = round.shownBefore.length ? new Set(round.shownBefore) : null;
    const ended = Promise.all(round.workers.map((worker) => worker.ended)).then(async (ends) => {
      if (ends.includes(false)) console.error(`Studio v3: a stopped drawer of ${round.key} may still run`);
      await Promise.allSettled(round.writing);
    });

    return {
      ended,
      names: (file) => round.workers.some((worker) => worker.writes.names(file)),
      holds: (file) => file.startsWith(join(folder, round.dir, '/')) && !before?.has(relative(folder, file)),
      isNew: (path) => (before ? !before.has(path) : path.startsWith(`${round.dir}/`)),
      leave: async () => {
        await rmdir(join(folder, round.dir)).catch(() => undefined);
        if (rounds.get(folder) === round) rounds.delete(folder);
      },
    };
  };

  return { start, startFailed, stopIn, firstRoundOf, activeRoundOf, owns, blocks, marked, stop };
}
