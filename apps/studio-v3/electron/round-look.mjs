import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { pickRefusalOf } from './adopt.mjs';
import { writeAtomic } from './atomic-write.mjs';
import {
  changeShotsOf,
  drawPageNow,
  HOVER,
  hoverShotsOf,
  openedShotsOf,
  showsAtRest,
  undrawnStatesOf,
  variantShotsOf,
} from './change-shots.mjs';
import { ownSetsFileOf } from './data-loops.mjs';
import { withoutDrawings } from './drawings-file.mjs';
import {
  componentRoundsOf,
  isRoundOf,
  layoutRoundNumberOf,
  newSectionRoundDirOf,
  onlyNodesOf,
  pageFilesOf,
  sectionRoundDirOf,
  START_PAGE_ID,
} from './page.mjs';
import { readText, startStateOf } from './product-state.mjs';
import { sectionRoundTagOf } from './round-check.mjs';
import { renderedFindingLinesOf } from './round-render.mjs';

const MAX_REFUSAL_REPAIRS = 1;
const MAX_LOOKS = 2;
const VARIANT_FILES = ['html', 'css', 'component.ts', 'sets'];

const DEVICE_NAME = { desktop: 'Desktop', phone: 'Mobil' };
const shotNameOf = ({ device, screen, state }) =>
  state
    ? `${DEVICE_NAME[device]}, „${state}“`
    : screen
      ? `${DEVICE_NAME[device] ?? device}, erster Bildschirm`
      : (DEVICE_NAME[device] ?? device);

const SHOT_JUDGEMENT =
  'Lies alle Bilder, Desktop und Mobil je als ganze Seite: führt, was die Person laut Brief zuerst braucht, was trägt jede Fläche, wo ruht die Seite, was wiederholt sich? Überarbeite sie, wenn du sie besser machen kannst, und behebe, was kaputt ist, sonst behalte sie.';

const SECOND_LOOK_JUDGEMENT =
  'Das ist die Seite nach deiner Änderung. Lies alle Bilder und behebe nur, was dabei kaputtgegangen ist oder nicht gewirkt hat, sonst behalte sie.';

const HOVER_JUDGEMENT = `Auf „${HOVER}“ liegt der Zeiger auf allem zugleich: Ist dort alles so gut zu lesen wie in Ruhe?`;

const REQUEST_JUDGEMENT =
  'Das ist der Stand nach deiner Änderung. Lies alle Bilder, auch die der Person, und vergleiche: sieht es so aus, wie sie es oben verlangt, und ist der Rest unverändert? Behebe, was abweicht oder kaputt ist, sonst behalte es.';
const REQUEST_HEAD = 'Das hat die Person verlangt:';

const OUTCOME =
  'Hast du seit der Nachricht der Person etwas nachgebessert, sag ihr danach in einem kurzen Satz, was. Sonst antworte nicht.';

const REFUSED = 'Studio hat deine Variante nicht übernommen:';
const PLACE_FINDINGS = 'Das fiel beim Zeichnen auf:';
const STATE_FINDINGS = 'Die Seite steht, aber diese Zustände aus ihrer `.drawings.html` zeigt Studio nicht:';
const looksLikeThePageOf = (id) =>
  `Die Seite sieht damit aus wie vorher: öffnet sich die Änderung erst, zeichne die Seite in \`${id}.drawings.html\` so, dass man sie sieht; zeigt sie nur ein Teil mit anderen Eingaben, zeichne sie in dessen eigener \`.drawings.html\``;

const onlyLineOf = (only) =>
  only
    ? `\nMit data-only erklärt – Nur Mobil: ${only.phone.join(', ') || 'keins'}. Nur Desktop: ${only.desktop.join(', ') || 'keins'}. Prüfe an den Bildern, ob das so gewollt ist.`
    : '';

const PAGE_ONLY_FINDINGS = ['section-space'];

export const repairPromptOf = (
  lines,
  { undrawn = [], shots = [], files, unchanged = [], only = null, again = false, isPlace = false, isRequested = false },
) => {
  const listOf = (head, list) => (list.length ? `${head}\n${list.map((line) => `- ${line}`).join('\n')}\n` : '');
  const states = undrawn.map(({ name, reason }) => (name ? `„${name}“: ${reason}` : reason));
  const findings = listOf(isPlace ? PLACE_FINDINGS : REFUSED, lines) + listOf(STATE_FINDINGS, states);
  if (!shots.length && !unchanged.length) return `${findings}Korrigiere ${files} mit Edit und beende dann den Zug.`;
  const listed = [
    ...shots.map((shot) => `- ${shotNameOf(shot)} (${shot.width}×${shot.height} px): ${shot.path}`),
    ...unchanged.map((device) => `- ${DEVICE_NAME[device]}, ganze Seite: sieht aus wie vorher`),
  ].join('\n');
  const judgement = isRequested ? REQUEST_JUDGEMENT : again || isPlace ? SECOND_LOOK_JUDGEMENT : SHOT_JUDGEMENT;

  const hover = shots.some(({ state }) => state === HOVER) ? ` ${HOVER_JUDGEMENT}` : '';

  return `${findings}So sieht deine Variante gerendert aus:\n${listed}${onlyLineOf(only)}\n${judgement}${hover}${findings ? ' Behebe dabei die Befunde oben.' : ''}\nÄndere dafür ${files} mit Edit, oder lass sie unverändert, und beende dann den Zug.`;
};

/** The drawings the variant `id` in `roundDir` brings along; its frame shows the first one. */
export const roundDrawingsOf = async (folder, roundDir, id) => {
  const { pageDrawingsIn, roundDrawingsFileOf } = await import('./page-drawings.mjs');

  const { drawings, errors } = pageDrawingsIn(folder, roundDrawingsFileOf(roundDir, id));

  return errors.length ? [{ id: null, name: null, error: errors.join('\n') }] : drawings;
};

const errorOf = (findings) => findings.find(({ kind, text }) => kind === 'not-drawn' && text)?.text ?? null;

const isUndrawn = ({ findings }) => findings.some(({ kind }) => kind === 'not-drawn');

/** `rendered`, what `render(state, id)` gives for the page variant `shown`, with the `state` and the variant it shows: one that is not drawn in the state its frame opens with is drawn without it. */
export const drawnPageOf = async ({ state, round, shown, render }) => {
  const rendered = await render(state, shown.id);
  const { component } = shown.page;
  if (!isUndrawn(rendered) || !component.condition || showsAtRest(component.condition))
    return { state, shown, rendered };
  // Under its own id the frame would count as ready with the state drawn before.
  const id = `${shown.id}-zu`;
  const rest = { ...shown, id, page: { ...shown.page, component: { ...component, condition: undefined } } };
  const atRest = {
    ...state,
    layoutRounds: state.layoutRounds.map((one) =>
      one.number === round ? { ...one, variants: one.variants.map((own) => (own.id === shown.id ? rest : own)) } : one,
    ),
  };

  return { state: atRest, shown: rest, rendered: await render(atRest, id) };
};

/** `rendered` with a picture of each of the `drawings` of the page with `component` and of what the pointer changes on it; `input` is that of `openedShotsOf` and `hoverShotsOf`. */
export const withOpenedOf = async (input, rendered) => {
  const { id, drawings, dir, renderBitmaps, savePng } = input;
  if (isUndrawn(rendered)) return rendered;
  let undrawn = drawings.flatMap(({ id: state, name, error }) => (error ? [{ id: state, name, reason: error }] : []));
  if (!dir || !renderBitmaps || !savePng) return { ...rendered, undrawn };
  try {
    const opened = await openedShotsOf(input);
    undrawn = [...undrawn, ...opened.undrawn];
    const hovered = await hoverShotsOf(input);

    return {
      ...rendered,
      findings: [...rendered.findings, ...opened.findings],
      shots: [...(rendered.shots ?? []), ...opened.shots, ...hovered.shots],
      undrawn,
    };
  } catch (error) {
    console.error(`Studio v3: the opened states of ${id} are not drawn: ${error.message}`);

    return { ...rendered, undrawn };
  }
};

export const freshLook = () => ({ refusalRepairs: 0, looks: 0, renderedKey: null, best: null, told: [], undrawn: [] });

export const mayRefuse = (variant) => {
  if (variant.refusalRepairs >= MAX_REFUSAL_REPAIRS) return false;
  variant.refusalRepairs++;

  return true;
};

const contentKeyOf = ({ files, sets, look = null, drawings = [] }, state) => {
  const icons = look ? look.foundations.icons : state.icons;
  const svgs = Object.entries(state.iconSvgs?.[icons?.svgKey] ?? {});

  return JSON.stringify([files, sets, look, drawings, svgs.filter(([name]) => files.html.includes(name))]);
};

export const nextLookOf = async (variant, { content, state, open = [], render, onFailed }) => {
  const key = contentKeyOf(content, state);
  if (key === variant.renderedKey) return { type: 'settled' };
  let rendered;
  variant.undrawn = [];
  try {
    rendered = await render();
  } catch (error) {
    onFailed(error);

    return { type: 'settled' };
  }
  const { findings, shots = [], unchanged = [], only = null, undrawn = [] } = rendered;
  const lines = [...renderedFindingLinesOf(findings), ...open];
  const count = findings.length + open.length;
  // Before `best` and `renderedKey`: either would let a page that is not drawn survive the round.
  if (findings.some(({ kind }) => kind === 'not-drawn')) return { type: 'refused', lines, error: errorOf(findings) };
  variant.renderedKey = key;
  variant.undrawn = undrawn;
  if (!variant.best || count <= variant.best.findings) variant.best = { ...content, findings: count, undrawn };
  const isWorthALook = findings.length || shots.length || unchanged.length || (open.length && !variant.looks);
  if (variant.looks >= MAX_LOOKS || !isWorthALook) return { type: 'settled' };
  variant.looks++;
  const untold = undrawn.filter(({ name }) => !variant.told.includes(name));
  variant.told.push(...untold.map(({ name }) => name));

  return {
    type: 'look',
    lines,
    undrawn: untold,
    shots,
    unchanged,
    only: only ?? onlyNodesOf(content.files.html),
    again: variant.looks > 1,
  };
};

export const shotRootOf = (recorder) => {
  let made = null;
  let temporary = null;
  const make = async () => {
    if (recorder?.dir) {
      const dir = join(recorder.dir, 'round-shots');
      await mkdir(dir, { recursive: true });

      return dir;
    }

    return (temporary = await mkdtemp(join(tmpdir(), 'studio-v3-round-shots-')));
  };

  return {
    dir: () => (made ??= make()),
    clear: () => {
      if (temporary) rmSync(temporary, { recursive: true, force: true });
      temporary = null;
      made = null;
    },
  };
};

const namesIn = (dir) => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};

const roundsIn = (folder) =>
  namesIn(join(folder, 'pages')).flatMap((pageId) =>
    namesIn(join(folder, 'pages', pageId)).flatMap((name) => {
      const number = layoutRoundNumberOf(name);

      return number === null
        ? []
        : [{ pageId, number, id: `${pageId}/${number}`, dir: join(folder, 'pages', pageId, name) }];
    }),
  );

const placeRoundsIn = (folder) => [
  ...namesIn(join(folder, 'pages')).flatMap((pageId) =>
    namesIn(join(folder, 'pages', pageId)).flatMap((name) => {
      const after = newSectionRoundDirOf(name);
      const of = after ?? sectionRoundDirOf(name);
      const { dir } = pageFilesOf(pageId);

      return of
        ? [
            {
              pageId,
              number: of.number,
              id: `${dir}/${name}`,
              dir: join(folder, dir, name),
              place: { ...of, after: !!after },
            },
          ]
        : [];
    }),
  ),
  ...namesIn(join(folder, 'components')).flatMap((component) => {
    const { dir } = componentRoundsOf(component);

    return namesIn(join(folder, dir)).flatMap((name) => {
      const of = sectionRoundDirOf(name);

      return of?.section === component
        ? [
            {
              pageId: null,
              number: of.number,
              id: `${dir}/${name}`,
              dir: join(folder, dir, name),
              place: { ...of, component: true },
            },
          ]
        : [];
    });
  }),
];

const textIn = (path) => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
};

const variantIn = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) ?? {};
  } catch {
    return {};
  }
};

const drawnIn = (dir) => {
  const drawn = new Map();
  const files = namesIn(dir).filter((name) => /\.(?:html|css|component\.ts)$/u.test(name));
  const sets = namesIn(join(dir, 'data')).map((name) => join('data', name));
  const add = (id, name, content) => drawn.set(id, `${drawn.get(id) ?? ''}${JSON.stringify([name, content])}`);
  for (const name of [...files, ...sets].sort()) add(basename(name).split('.')[0], name, textIn(join(dir, name)));
  for (const id of [...drawn.keys()]) {
    const { foundations } = variantIn(join(dir, `${id}.json`));
    if (!foundations) continue;
    add(id, 'foundations', foundations);
    for (const name of namesIn(join(dir, 'icons', id)).sort()) add(id, name, textIn(join(dir, 'icons', id, name)));
  }

  return drawn;
};

const PAGE_FOLDERS = ['elements', 'components', 'data', 'assets', 'pages'];
const isRoundPath = (path) => path.split('/').some((name) => /-round-\d+$/u.test(name));

/** Changes with everything the page of `state` is drawn from; the rounds, which it does not show, leave it as it is. */
const pageKeyOf = (folder, state) => {
  const { pageId, page, adopted, colors, typography, spacing, icons, base, dataSets, designImageUrls } = state;
  const files = PAGE_FOLDERS.flatMap((name) => {
    let paths;
    try {
      paths = readdirSync(join(folder, name), { recursive: true });
    } catch {
      return [];
    }

    return paths
      .filter((path) => !isRoundPath(path))
      .sort()
      .flatMap((path) => {
        const stat = statSync(join(folder, name, path), { throwIfNoEntry: false });

        return stat?.isFile() ? [`${name}/${path}|${stat.size}|${stat.mtimeMs}`] : [];
      });
  });

  return JSON.stringify([
    pageId,
    page.component?.file,
    adopted,
    colors,
    typography,
    spacing,
    icons,
    base,
    dataSets,
    designImageUrls,
    files,
  ]);
};

export function chatLooksOf({
  chat,
  watch,
  productFolderOf,
  shownStateOf = async () => null,
  renderCheck = null,
  renderBitmaps = null,
  savePng = null,
  openRender = null,
  shownPageIdFor = () => null,
  recorder = null,
  shotRoot,
  isFanOutRound = () => false,
}) {
  const looks = new Map();
  const measuredPlaces = new Map();
  let pageDrawn = { key: null, shots: new Map() };

  const pageNowOf = (folder, state) => {
    const key = `${folder}|${pageKeyOf(folder, state)}`;
    if (pageDrawn.key !== key) pageDrawn = { key, shots: new Map() };

    return pageDrawn.shots;
  };

  /** Loads the hidden window and draws the shown page as it is while the agent works, so its look finds both. */
  const prepare = async (session, folder) => {
    // The turn counts as open once the message is sent, right after `turnStarted`.
    await null;
    if (session.openTurns.quiet) return;
    openRender?.();
    const pageId = shownPageIdFor(session.key, session.productId) ?? START_PAGE_ID;
    const state = await watch.tracked(() => startStateOf(folder, { pageId }));
    if (!state?.page?.split || !state.page.component || state.page.component.error) return;
    if (!session.openTurns.open) return;
    await drawPageNow({ state, pageNow: pageNowOf(folder, state), renderBitmaps });
  };

  const folderOf = (session) => (session.productId ? productFolderOf(session.productId) : null);
  const allRoundsIn = (folder) => [...roundsIn(folder), ...(renderBitmaps && savePng ? placeRoundsIn(folder) : [])];
  const isLive = (look) => looks.get(look.id) === look && chat.liveSession(look.session.key) === look.session;
  const openOf = (folder, pageId) =>
    [...looks.values()].filter(
      (look) => !look.place && look.folder === folder && look.pageId === pageId && isLive(look),
    );
  const ofSession = (session) => [...looks.values()].filter((look) => look.session === session);
  const end = (ended) => {
    for (const look of ended) if (looks.get(look.id) === look) looks.delete(look.id);
  };

  const isFanOuts = (folder, { pageId, number, place }) =>
    !place && pageId === START_PAGE_ID && isFanOutRound(folder, `layout:${number}`);

  const turnStarted = (session) => {
    const folder = renderCheck && folderOf(session);
    if (!folder) return;
    session.roundsBefore = new Map(
      allRoundsIn(folder).map((round) => [round.id, isFanOuts(folder, round) ? null : drawnIn(round.dir)]),
    );
    if (renderBitmaps && savePng) {
      prepare(session, folder).catch((error) =>
        console.error(`Studio v3: the page is not drawn ahead: ${error.message}`),
      );
    }
  };

  const changedIn = (session, folder, round) => {
    const before = session.roundsBefore.get(round.id);
    if (!before || session.openTurns.quiet || isFanOuts(folder, round)) return [];

    return [...drawnIn(round.dir)].filter(([id, drawn]) => before.get(id) !== drawn).map(([id]) => id);
  };

  const turnEnded = (session) => {
    const folder = renderCheck && folderOf(session);
    if (!folder || !session.roundsBefore) return;
    const { message } = session;
    if (message?.request) (session.requests ??= new Map()).set(message.messageIds.join(), message);
    for (const round of allRoundsIn(folder)) {
      const { pageId, number, dir, place = null } = round;
      const id = `${folder}|${round.id}`;
      const live = looks.has(id) && isLive(looks.get(id)) ? looks.get(id) : null;
      const isNew = !session.roundsBefore.has(round.id);
      const changed = isNew ? [] : changedIn(session, folder, round);
      if (live) {
        for (const variant of changed) {
          live.only?.add(variant);
          live.variants.delete(variant);
        }
        continue;
      }
      if (place ? !(isNew || changed.length) : isNew ? pageId === START_PAGE_ID && number === 1 : !changed.length)
        continue;
      const only = isNew ? null : new Set(changed);
      looks.set(id, {
        id,
        session,
        folder,
        pageId,
        number,
        dir,
        place,
        only,
        variants: new Map(),
        begun: false,
      });
    }
  };

  const placeKeyOf = (folder, pageId, round) => `${folder}|${pageId ?? START_PAGE_ID}|${sectionRoundTagOf(round)}`;

  const withPlaces = (folder, state) => {
    if (!measuredPlaces.size || !state.sectionRounds?.length) return state;

    return {
      ...state,
      sectionRounds: state.sectionRounds.map((round) => {
        const measured = measuredPlaces.get(placeKeyOf(folder, state.pageId, round));
        if (!measured) return round;

        return {
          ...round,
          alternatives: round.alternatives.map((one) =>
            measured.has(one.id) ? { ...one, places: measured.get(one.id) } : one,
          ),
        };
      }),
    };
  };

  const placeMeasured = (look, { state, round, id, places }) => {
    const key = placeKeyOf(look.folder, state.pageId, round);
    const measured = measuredPlaces.get(key) ?? new Map();
    const isKnown = measured.delete(id);
    if (Object.keys(places).length) measured.set(id, places);
    else if (!isKnown) return;
    measuredPlaces.set(key, measured);
    void watch.refresh(look.session.key, look.session.productId);
  };

  const copyOf = (look) => ({
    ...look,
    variants: new Map([...look.variants].map(([id, variant]) => [id, { ...variant, told: [...variant.told] }])),
  });

  const personWrote = (session, { isAnswerBeside = false } = {}) => {
    const own = ofSession(session);
    session.looksLeft ??= new Map();
    for (const look of own) {
      const { only } = session.looksLeft.get(look.id) ?? look;
      session.looksLeft.set(look.id, { ...look, only: only && look.only && new Set([...only, ...look.only]) });
    }
    const ended = own.filter(({ begun }) => begun);
    if (!ended.length) return;
    if (isAnswerBeside) {
      // Not `end`: it releases the round without its look, and an answer that changes nothing starts no other.
      if (!session.openTurns.open) for (const { id, fresh } of ended) looks.set(id, fresh);

      return;
    }
    end(ended);
    void watch.refresh(session.key, session.productId);
  };

  /** Starts the looks anew in `session` that the messages of `stopped` ended or held back before their work landed. */
  const takenOver = (stopped, session) => {
    session.requests = stopped.requests;
    for (const look of stopped.looksLeft?.values() ?? [])
      looks.set(look.id, { ...look, session, variants: new Map(), begun: false, running: false });
  };

  const checkTimedOut = (session) => {
    const ended = ofSession(session);
    if (!ended.length) return;
    end(ended);
    void watch.refresh(session.key, session.productId);
  };

  const filesOf = (look, id) => {
    const base = `${pageFilesOf(look.pageId).dir}/layouts-round-${look.number}/${id}`;

    return {
      ...Object.fromEntries(VARIANT_FILES.map((ext) => [ext, `${base}.${ext}`])),
      sets: ownSetsFileOf(`${base}.html`),
    };
  };

  const isShownAtPart = async ({ folder, pageId, place, session }) => {
    const { showsAtPart } = await import('./page-drawings.mjs');
    const isWritten = (path) => !!session.writesOfTurn?.names(path);

    return showsAtPart(folder, { pageId, place, isWritten });
  };

  const contentOf = async (look, { id, look: ownLook = null }, state) => {
    const paths = filesOf(look, id);
    const texts = await Promise.all(VARIANT_FILES.map((ext) => readText(join(look.folder, paths[ext]))));

    return {
      files: Object.fromEntries(VARIANT_FILES.map((ext, at) => [ext, texts[at] ?? ''])),
      missing: VARIANT_FILES.filter((_, at) => texts[at] === null),
      sets: state.dataSets ?? null,
      look: ownLook,
      drawings: await roundDrawingsOf(look.folder, relative(look.folder, look.dir), id),
    };
  };

  const putVariantFile = async (look, path, text) => {
    if (text === null) rmSync(path, { force: true });
    else await writeAtomic(path, text);
    look.session.writesOfTurn?.wrote(path);
  };

  const restoreBest = async (look, id, content) => {
    const { best } = look.variants.get(id);
    // A page of before a data set or its look changed may read fields or icons that are gone.
    if (!best || JSON.stringify([best.sets, best.look]) !== JSON.stringify([content.sets, content.look])) return false;
    const paths = filesOf(look, id);
    for (const ext of VARIANT_FILES) {
      if (best.files[ext] === content.files[ext]) continue;
      if (look.session.isStopping) return true;
      await putVariantFile(look, join(look.folder, paths[ext]), best.missing.includes(ext) ? null : best.files[ext]);
    }

    return true;
  };

  const dropUndrawn = async (look, id) => {
    const { undrawn } = look.variants.get(id);
    if (!undrawn.length || look.session.isStopping) return;
    const path = join(look.dir, `${id}.drawings.html`);
    const text = await readText(path);
    if (text === null || !isLive(look)) return;
    const left = withoutDrawings(
      text,
      undrawn.map((one) => one.id),
    );
    if (left !== text) await putVariantFile(look, path, left);
  };

  /** A further page is rendered inside the start page's shared parts: what is measured there is no fault of the variant. */
  const ownOf = (look, { files }, rendered) =>
    look.pageId === START_PAGE_ID
      ? rendered
      : {
          ...rendered,
          only: null,
          findings: rendered.findings.filter(
            ({ sectionId }) => !sectionId || files.html.includes(`data-section="${sectionId}"`),
          ),
        };

  /** What the person wrote since the shown state landed, without a message a stop took out of the chat. */
  const requestsOf = ({ requests, items }) =>
    [...(requests?.values() ?? [])].filter(({ messageIds }) =>
      messageIds.every((id) => items.some((item) => item.id === id)),
    );

  const shownVariantOf = async (look, id) => {
    look.shown ??= shownStateOf(look.session.productId, look.pageId).catch((error) => {
      console.error(`Studio v3: the shown state of ${look.pageId} cannot be read: ${error.message}`);

      return null;
    });
    const state = await look.shown;
    const drawn = state?.layoutRounds
      ?.find(({ number }) => number === look.number)
      ?.variants.find((variant) => variant.id === id);

    return drawn?.page?.component && !drawn.page.component.error ? { state, drawn } : null;
  };

  /** `rendered` with the changed places instead of the whole pages; the first phone screen stays, as a fixed bar and an open menu show only there. */
  const withPlacesOf = async (look, { shown, state, before, variant, shotDir }, rendered) => {
    if (!before || !renderBitmaps || !savePng || rendered.findings.some(({ kind }) => kind === 'not-drawn'))
      return rendered;
    variant.drawnBefore ??= new Map();
    try {
      const { shots, unchanged } = await variantShotsOf({
        before,
        after: { state, drawn: shown },
        id: shown.id,
        drawId: `${look.number}-${shown.id}-${variant.looks}`,
        drawnBefore: variant.drawnBefore,
        dir: shotDir,
        renderBitmaps,
        savePng,
      });

      return { ...rendered, unchanged, shots: [...shots, ...(rendered.shots ?? []).filter(({ screen }) => screen)] };
    } catch (error) {
      console.error(`Studio v3: the changed places of ${shown.id} are not drawn: ${error.message}`);

      return rendered;
    }
  };

  const stepOf = async (look, shown, state, shotDir) => {
    const { id, name } = shown;
    if (!look.variants.has(id)) look.variants.set(id, { ...freshLook(), done: false });
    const variant = look.variants.get(id);
    if (variant.done) return null;
    const content = await contentOf(look, shown, state);
    const before = look.only && (await shownVariantOf(look, id));
    const isRequested = !!before && requestsOf(look.session).length > 0;
    const isRefused =
      shown.page.component?.refusals?.length ||
      (await pickRefusalOf(look.folder, { pageId: look.pageId, round: look.number, id }));
    const next = isRefused
      ? { type: 'settled' }
      : await nextLookOf(variant, {
          content,
          state,
          render: async () => {
            const drawn = await drawnPageOf({
              state,
              round: look.number,
              shown,
              render: (one, as) => renderCheck(one, look.number, as, { shotDir }),
            });
            const whole = ownOf(look, content, drawn.rendered);
            const rendered = await withPlacesOf(look, { ...drawn, before, variant, shotDir }, whole);
            const drawId = `${look.number}-${id}-${variant.looks}`;
            const { component } = shown.page;
            const { drawings } = content;

            return withOpenedOf(
              { state, id, drawId, component, drawn: shown, drawings, dir: shotDir, renderBitmaps, savePng },
              rendered,
            );
          },
          onFailed: (error) => {
            console.error(`Studio v3: round render of ${id}: ${error.message}`);
            recorder?.verdict({ key: look.session.key, type: 'round-render-failed', variant: id, text: error.message });
          },
        });
    if (!isLive(look)) return null;
    if (next.type === 'settled' || (next.type === 'refused' && !mayRefuse(variant))) {
      variant.done = true;
      const isDrawn = await restoreBest(look, id, content);
      if (!isLive(look)) return null;
      if (isDrawn || next.error) told(look, look.pageId, shown, isDrawn ? null : next.error);
      await dropUndrawn(look, id);

      return null;
    }
    const files = Object.values(filesOf(look, id))
      .map((path) => `\`${path}\``)
      .join(', ');

    const text = repairPromptOf(next.lines, { ...next, again: next.again || !!before, files, isRequested });

    return { shots: next.shots ?? [], isRequested, text: `Variante „${name}“:\n${text}` };
  };

  const told = (look, pageId, { id, name }, error) =>
    watch.variantLooked(look.session.key, look.session.productId, {
      pageId,
      round: look.place ? sectionRoundTagOf(look.place) : `layout:${look.number}`,
      variant: { id, name },
      error,
    });

  const isLookedAt = ({ only }, id) => !only || only.has(id);

  /** The state of the page the changed place is on: a component shows on the first page that uses it. */
  const placeStateOf = async (look) => {
    const pageIds = [look.pageId ?? START_PAGE_ID];
    for (const pageId of pageIds) {
      const state = await startStateOf(look.folder, { pageId });
      const round = state.sectionRounds.find((one) => isRoundOf(one, look.place));
      if (round) return { state, round };
      if (!look.pageId && pageId === START_PAGE_ID) {
        pageIds.push(...state.pages.map(({ id }) => id).filter((id) => id !== START_PAGE_ID));
      }
    }

    return null;
  };

  const lookAtPlace = async (look, shotDir) => {
    // One look per change: what the agent leaves after it goes on, but a variant that still shows only its error.
    const again = look.asked ? look.undrawn : null;
    if (again && !again.size) return [];
    look.asked = true;
    look.undrawn = new Set();
    const found = await watch.tracked(() => placeStateOf(look));
    if (!isLive(look) || !found?.state.page?.component) return [];
    const { state, round } = found;
    const isRefused = watch
      .openRoundFindingsOf(look.session.productId, state)
      .some((finding) => finding.round === sectionRoundTagOf(round));
    if (isRefused) return [];
    const pageNow = pageNowOf(look.folder, state);
    const steps = [];
    const isRequested = requestsOf(look.session).length > 0;
    for (const { id, name, component, unreadable } of round.alternatives) {
      if (again && !again.has(id)) continue;
      if (!isLookedAt(look, id) || unreadable || !component || component.error || component.refusals?.length) continue;
      const drawId = `${look.place.section}-${look.number}-${id}`;
      const changed = await changeShotsOf({
        state,
        id: drawId,
        section: look.place.section,
        isNew: look.place.after,
        component,
        pageNow,
        dir: shotDir,
        renderBitmaps,
        savePng,
      }).catch((error) => {
        console.error(`Studio v3: round render of ${look.place.section} ${id}: ${error.message}`);
        recorder?.verdict({ key: look.session.key, type: 'round-render-failed', variant: id, text: error.message });

        return { shots: [], findings: [], unchanged: [], places: {}, isFailed: true };
      });
      if (!isLive(look)) return [];
      const error = errorOf(changed.findings);
      if (error && !again) look.undrawn.add(id);
      else if (error || !(changed.isFailed || isUndrawn(changed))) told(look, state.pageId, { id, name }, error);
      if (again) continue;
      const own = await roundDrawingsOf(look.folder, relative(look.folder, look.dir), id);
      const standing = (state.page.drawings ?? []).filter(({ name }) => !own.some((one) => one.name === name));
      const {
        shots,
        findings,
        unchanged,
        places,
        undrawn: ownUndrawn = [],
      } = await withOpenedOf(
        { state, id: drawId, drawId, component, drawings: own.slice(1), pageNow, dir: shotDir, renderBitmaps, savePng },
        changed,
      );
      if (!isLive(look)) return [];
      const isShown = !changed.isFailed && !isUndrawn(changed);
      const undrawn = [
        ...ownUndrawn,
        ...(isShown
          ? await undrawnStatesOf({ state, drawId, component, drawings: standing, pageNow, renderBitmaps })
          : []),
      ];
      if (!isLive(look)) return [];
      placeMeasured(look, { state, round, id, places });
      const lines = renderedFindingLinesOf(findings.filter(({ kind }) => !PAGE_ONLY_FINDINGS.includes(kind)));
      if (!shots.length && unchanged.length && !component.condition && !(await isShownAtPart(look)))
        lines.push(looksLikeThePageOf(id));
      if (!shots.length && !lines.length && !undrawn.length) continue;
      const files = namesIn(look.dir)
        .filter((file) => file.startsWith(`${id}.`) && /\.(?:html|css|component\.ts)$/u.test(file))
        .map((file) => `\`${relative(look.folder, join(look.dir, file))}\``)
        .join(', ');
      steps.push({
        shots,
        isRequested: isRequested && shots.length > 0,
        text: `Variante „${name}“:\n${repairPromptOf(lines, { undrawn, shots, unchanged: shots.length ? unchanged : [], files, isPlace: true, isRequested })}`,
      });
    }

    return steps;
  };

  const shotDirOf = async ({ session, pageId, number, place }) => {
    const name = [session.productId, pageId, place?.section, 'round', number, session.generation];
    const dir = join(await shotRoot.dir(), name.filter((part) => part !== null && part !== undefined).join('-'));
    mkdirSync(dir, { recursive: true });

    return dir;
  };

  const lookAt = async (look) => {
    if (look.place) return lookAtPlace(look, await shotDirOf(look));
    const state = await watch.tracked(() => startStateOf(look.folder, { pageId: look.pageId }));
    const round = state?.layoutRounds?.find(({ number }) => number === look.number);
    const isPicked = look.pageId === START_PAGE_ID && look.number <= (state?.adoptedUpTo?.startseite ?? 0);
    if (!isLive(look) || !round || isPicked) return [];
    const shotDir = await shotDirOf(look);
    const steps = [];
    for (const variant of round.variants.filter(({ id, page }) => page?.free && isLookedAt(look, id))) {
      if (!isLive(look)) return [];
      const step = await stepOf(look, variant, state, shotDir);
      if (step) steps.push(step);
    }

    return steps;
  };

  const run = async (key, session) => {
    const own = ofSession(session);
    if (!own.length || session.openTurns.open || own.some(({ running }) => running)) return;
    for (const look of own) Object.assign(look, { fresh: copyOf(look), begun: true, running: true });
    const steps = [];
    try {
      for (const look of own) {
        const found = await lookAt(look);
        if (found.length) steps.push(...found.map((step) => ({ ...step, look })));
        else end([look]);
      }
    } catch (error) {
      end(own);
      throw error;
    } finally {
      for (const look of own) look.running = false;
      if (own.some((look) => !look.place && !isLive(look))) void watch.refresh(key, session.productId);
    }
    const wanted = steps.filter(({ look }) => isLive(look));
    if (!wanted.length) return;
    const requests = wanted.some(({ isRequested }) => isRequested) ? requestsOf(session) : [];
    const head = requests.length ? [`${REQUEST_HEAD}\n${requests.map(({ request }) => request).join('\n\n')}`] : [];
    await chat.send(
      key,
      session.productId,
      `${[...head, ...wanted.map(({ text }) => text)].join('\n\n')}\n\n${OUTCOME}`,
      {
        silent: true,
        quiet: true,
        tellsOutcome: true,
        isRepair: true,
        step: session.step,
        only: session,
        images: [
          ...requests.flatMap(({ images }) => images),
          ...wanted.flatMap(({ shots }) => shots.map(({ path }) => path)),
        ],
        at: session.generation,
        isWanted: () => wanted.some(({ look }) => isLive(look)),
      },
    );
  };

  return {
    turnStarted,
    turnEnded,
    personWrote,
    takenOver,
    checkTimedOut,
    run,
    openOf: (folder, state) =>
      openOf(folder, state.pageId ?? START_PAGE_ID).map(({ number, only }) => ({ round: `layout:${number}`, only })),
    withPlaces,
    blocks: (folder, { pageId, round, id, section = null }) =>
      !section &&
      openOf(folder, pageId ?? START_PAGE_ID).some((look) => look.number === round && (!id || isLookedAt(look, id))),
    addDirs: async () => (renderCheck ? [await shotRoot.dir()] : []),
    clear: () => {
      looks.clear();
      measuredPlaces.clear();
      shotRoot.clear();
    },
  };
}
