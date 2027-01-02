import { existsSync, readdirSync, statSync, watch } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { tellFailure } from './chat-failure.mjs';
import { chatLogPathOf, readChatLog, settledQuestionsPathOf, withoutLeftQuestions } from './chat-log.mjs';
import { pastedUrlsOf } from './chat-pictures.mjs';
import { PAGE_DIR, START_PAGE_ID } from './page.mjs';
import { readJson, readText, startStateOf, writeSources } from './product-state.mjs';
import { workPlacesOf } from './round-starts.mjs';
import { questionSetOf } from './questions.mjs';
import { pictureQuestionAvailable } from './picture-question.mjs';
import { queueOf, serialized } from './queue.mjs';
import { changedAheadOf, isReplacing, readWhole, syncShown } from './shown-copy.mjs';
import { finishReplaceFiles } from './start-page-replace.mjs';
import { failedLineOf, missingVariantLineOf } from './turn-check.mjs';
import { splitCheckOf } from './adopt.mjs';
import {
  isFailure,
  markFindingsOf,
  roundFindingsOf,
  sectionRoundTagOf,
  splitFindingOf,
  undrawnFindingOf,
  withDrawnRecommendationsOf,
  withoutFailedOf,
  withRoundsInWorkOf,
} from './round-check.mjs';
import { needsStartPage, sizeFindingsOf } from './size-check.mjs';
import { markedColourRoundsOf } from './sdk-rules.mjs';
import { lackingInVariantOf } from './set-readers.mjs';
import { writeSetTypes } from './set-types.mjs';

const isDirectory = (path) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

const MAYBE_OUTDATED = 'Die Ansicht zeigt vielleicht nicht den neuesten Stand. Sie lädt mit der nächsten Änderung neu.';
const WATCH_DEBOUNCE = 150;

/** Watches the folders the agent writes rounds into (`start`, `pages/start`), creating them first, with a watch on every folder of the product that reports every changed file; a folder that appears or moves re-opens the watch once per burst, so a replaced subfolder stays watched, and a re-open that fails calls `onFail`. Returns a closer. */
async function watchRoundFolders(folder, onChange, onFail = () => undefined) {
  for (const path of [join(folder, 'start'), join(folder, PAGE_DIR)]) {
    await mkdir(path, { recursive: true });
  }
  let watcher = null;
  let reopenTimer = null;
  let closed = false;
  // Workaround: on Linux a `recursive` watch of Node follows each file by its inode and reports no change of a file
  // after it was replaced by a rename once, so every folder has a watch of its own.
  const open = () => {
    const opened = [];
    const close = () => opened.forEach((one) => one.close());
    const add = (path) => {
      const changed = (_type, name) => {
        if (!name || isDirectory(join(path, String(name)))) reopenTimer ??= setTimeout(reopen, WATCH_DEBOUNCE);
        else onChange();
      };
      opened.push(watch(path, changed).on('error', () => undefined));
      for (const entry of readdirSync(path, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        try {
          add(join(path, entry.name));
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
    };
    try {
      add(folder);
    } catch (error) {
      close();
      throw error;
    }

    return { close };
  };
  const reopen = () => {
    reopenTimer = null;
    watcher?.close();
    watcher = null;
    if (closed) return;
    try {
      watcher = open();
    } catch (error) {
      onFail(error);
      return;
    }
    onChange();
  };
  watcher = open();

  return {
    close: () => {
      closed = true;
      clearTimeout(reopenTimer);
      watcher?.close();
      watcher = null;
    },
  };
}

export const productWatchOf = ({
  run,
  emit,
  productFolderOf,
  shownCopyOf = () => null,
  fanOutOf = () => null,
  looksOf = () => null,
  stateOf = startStateOf,
  startedOf = (_productId, state) => state,
  startedPagesOf = () => [],
  stepsOf = () => null,
  isWorkedOn = () => true,
  askedOf = () => () => true,
  onLanding = () => undefined,
  questionsHeldFor = () => false,
  renderBitmaps = null,
  onShown = () => undefined,
  onUnkept = () => undefined,
}) => {
  const watchers = new Map();
  const watchedFolders = new Map();
  const shownPages = new Map();
  const latestReads = new Map();
  const outdatedWindows = new Set();
  const announcedVariants = new Map();
  const announceWanted = new Set();
  const renames = new Map();
  const shownPageKeyOf = (key, productId) => `${key}|${productId}`;
  const shownPageIdFor = (key, productId) => shownPages.get(shownPageKeyOf(key, productId))?.id ?? null;
  const announceMissingVariants = (key, shownKey, state, announce) => {
    const lines = state.quietErrors?.map(missingVariantLineOf).filter(Boolean) ?? [];
    const before = announcedVariants.get(shownKey) ?? new Set();
    announcedVariants.set(shownKey, new Set(lines.filter((line) => announce || before.has(line))));
    if (!announce) return;
    for (const text of new Set(lines.filter((line) => !before.has(line)))) emit({ key, type: 'error', text });
  };
  const reads = new Set();
  /** Counts `read` as running for `clear()`; its failure reaches the caller only while the generation it started in lasts. */
  const tracked = (read) => {
    const at = run.generation;
    if (run.closed) return Promise.resolve();
    const running = read();
    reads.add(running);
    const done = () => reads.delete(running);

    return running.then(
      (value) => {
        done();

        return value;
      },
      (error) => {
        done();
        if (at === run.generation) throw error;
      },
    );
  };
  /** Per product the last state of each page since anything changed, as the window got it, and `stateFor` of the last read. */
  const knownStates = new Map();
  const knownStatesOf = (productId) => {
    const known = knownStates.get(productId) ?? { shown: new Map(), stateFor: null };
    knownStates.set(productId, known);

    return known;
  };
  /** Shows the state of `productId` in the chat of `key`; a call that a newer one overtakes resolves with that one, so what the caller emits next never comes before the state. */
  const emitStart = (key, productId, options) => {
    const shownKey = shownPageKeyOf(key, productId);
    if (!options?.isPageSwitch) knownStates.delete(productId);
    const overtaken = latestReads.get(shownKey);
    const watcher = watchers.get(productFolderOf(productId));
    // Before the read starts: it sees every change reported so far, and one reported later is due again.
    const isDue = watcher?.due.delete(key);
    const read = { shown: null, tookChange: isDue || !!overtaken?.tookChange };
    latestReads.set(shownKey, read);
    // Held outside the read: a newer call that overtakes this one must still announce.
    if (options?.announce) announceWanted.add(shownKey);
    read.shown = tracked(() => readAndEmit(key, productId, read, options));
    read.shown
      .catch(() => read.tookChange && watcher?.changed([key]))
      .finally(() => {
        read.tookChange = false;
      });

    return read.shown;
  };
  /** `emitStart` for a caller that does not await it: a failure shows in the chat of `key`. */
  const refresh = (key, productId) =>
    emitStart(key, productId).catch((error) => tellFailure(emit, key, MAYBE_OUTDATED, error));
  /** Gives the product the sources and the used pictures a state read made in the copy only. Queued before the window gets the state, so an action on that state finds them. */
  const writeProductSources = (key, folder) => {
    const at = run.generation;

    return tracked(() =>
      serialized(folder, async () => {
        if (at === run.generation && !(await isReplacing(folder))) await writeSources(folder, { setsChange: true });
      }),
    ).catch((error) => console.error(`Studio v3: the sources of ${folder} are not written: ${error.message}`));
  };
  /** Brings the copy in step, unless somebody works on the product: then it keeps the last finished state until the work ends. */
  const bringShown = (productId, options) =>
    syncShown(productFolderOf(productId), shownCopyOf(productId).folder, {
      ...options,
      isHeld: () => isWorkedOn(productId, options?.own),
    });
  /** The shown copy of `productId`, in step as far as nobody but the check `own` works on it: what an action of the person is computed from. */
  const broughtShown = async (productId, own = null) => {
    await bringShown(productId, { own });

    return shownCopyOf(productId).folder;
  };
  /** The page `pageId` of `productId` as the person sees it, with the file paths of the shown copy. */
  const shownStateOf = (productId, pageId) =>
    tracked(async () => {
      const folder = shownCopyOf(productId)?.folder;

      return folder && existsSync(folder) ? readWhole(folder, () => stateOf(folder, { pageId })) : null;
    });
  const pageChoices = new Map();
  const stepsTaken = new Map();
  /** Runs `step`, which changes the files of `productId` and then chooses the page to show; no state reaches a window before it ends. */
  const choosingPage = async (productId, step) => {
    const choice = Promise.withResolvers();
    pageChoices.set(productId, choice.promise);
    try {
      const result = await step();
      stepsTaken.set(productId, (stepsTaken.get(productId) ?? 0) + 1);

      return result;
    } finally {
      pageChoices.delete(productId);
      choice.resolve();
    }
  };
  const readAndEmit = async (key, productId, read, { isAgain = false, stateFor = null, stepsSeen = null } = {}) => {
    const at = run.generation;
    // Taken before the read: a change during it puts another map in place, and this state is not kept.
    let known = knownStatesOf(productId);
    const taken = stepsTaken.get(productId);
    const shownKey = shownPageKeyOf(key, productId);
    const shownBefore = shownPages.get(shownKey);
    const folder = productFolderOf(productId);
    const copy = shownCopyOf(productId);
    if (copy && !stateFor) {
      const onRead = () => {
        // The end of a replacement is reported only after the read that follows it began.
        if (latestReads.get(shownKey) !== read || !watchers.get(folder)?.due.delete(key)) return;
        read.tookChange = true;
        // This read sees that change and no other read follows it: what it finds is what is kept.
        known = knownStatesOf(productId);
      };
      await bringShown(productId, { isStopped: () => at !== run.generation, onRead });
      if (at !== run.generation) return;
    }
    const pageOptions = {
      pageId: shownBefore?.id ?? null,
      knownPageIds: shownBefore?.known ?? null,
      startedPages: startedPagesOf(productId),
    };
    const onRead = (readStateFor) => (known.stateFor = readStateFor);
    const readState = () =>
      stateFor ? stateFor(pageOptions) : stateOf(copy?.folder ?? folder, { ...pageOptions, onRead });
    const readShown = async () => ({
      drawn: await readState(),
      steps: stepsSeen ?? (await stepsOf(productId, copy?.folder)),
    });
    const { drawn, steps: found } = await (copy ? readWhole(copy.folder, readShown) : readShown());
    const state = copy ? copy.toProduct(drawn) : drawn;
    if (at !== run.generation) return;
    if (state.base === 'sdk') state.colorRounds = markedColourRoundsOf(state.colorRounds);
    // A newer call read the shown page later: this state may be of the page the person just left (page:show).
    const latest = latestReads.get(shownKey);
    if (latest !== read) return latest?.shown.catch(() => undefined);
    const { isBehind = false, isUnkept = false, ...steps } = found ?? {};
    // Only once: a copy that never gets equal to the product must not read for ever.
    if (isBehind && !isAgain) return emitStart(key, productId, { isAgain: true });
    if (copy && !stateFor) void writeProductSources(key, folder);
    // Only here, after the check of the generation: a read that outlives its watch must not write into a folder that is being deleted.
    if (state.dataRows) {
      for (const one of [folder, copy?.folder ?? folder]) writeSetTypes(one, state.dataSets);
    }
    const fanOut = fanOutOf();
    let open = openRoundFindingsOf(productId, state);
    if (open.length && !isWorkedOn(productId)) {
      for (const finding of open.filter(({ direct }) => !direct))
        releaseRoundFindings(productId, [finding.key], { isUntold: isFailure(finding) });
      open = open.filter(({ direct }) => direct);
    }
    // The copy stands still while somebody works, so nothing it shows is in work.
    if (copy && isWorkedOn(productId)) open = [];
    else if (isWorkedOn(productId)) open = [...open, ...(looksOf()?.openOf(folder, state) ?? [])];
    const started = startedOf(productId, withRoundsInWorkOf(withoutFailedOf(state, givenUpOf(productId, state)), open));
    const marked = fanOut ? fanOut.marked(folder, started) : started;
    const placed = withDrawnRecommendationsOf(looksOf()?.withPlaces?.(folder, marked) ?? marked);
    // Before the wait below: work that ends during it keeps its places until it lands.
    const isAsked = askedOf(productId);
    // What the copy does not have yet is what the work wrote since the last landing.
    const changing =
      copy && isWorkedOn(productId)
        ? workPlacesOf((await changedAheadOf(folder, copy.folder)).filter(isAsked), placed)
        : [];
    // From the copy: the window loads them there, and an address it cannot load yet is not asked for again.
    const pastedUrls = await pastedUrlsOf(copy?.folder ?? folder);
    const shownUrls = copy ? copy.toProduct(pastedUrls) : pastedUrls;
    const checked = {
      ...placed,
      ...(changing.length ? { changing } : {}),
      ...(renames.has(folder) ? { renames: renames.get(folder) } : {}),
      pastedUrls: shownUrls,
      ...(found ? { steps } : {}),
      ...(taken ? { stepsTaken: taken } : {}),
    };
    const shown = JSON.stringify(checked);
    const choice = pageChoices.get(productId);
    if (choice) {
      await choice;

      return at === run.generation ? emitStart(key, productId) : undefined;
    }
    const watcher = watchers.get(productFolderOf(productId));
    if (!watcher?.shown.has(key)) return;
    // The person went to another page or a step ended since the read began: this state would lead back to the page left, or show what the step brought as work of the agent.
    if (shownPages.get(shownKey)?.id !== shownBefore?.id || stepsTaken.get(productId) !== taken)
      return emitStart(key, productId);
    shownPages.set(shownKey, {
      id: state.pageId,
      name: state.page?.name ?? null,
      known: state.pages.map((candidate) => candidate.id),
    });
    // Before the state: a line about a change takes the undo away in the window, the state brings it back.
    onLanding(productId);
    const isOutdated = outdatedWindows.delete(key);
    known.shown.set(`${key}|${state.pageId}`, shown);
    onShown(copy?.folder ?? folder, checked, { isWorkedOn: isWorkedOn(productId) });
    if (isUnkept) onUnkept(key, productId);
    if (watcher.shown.get(key) === shown && !isOutdated) return;
    watcher.shown.set(key, shown);
    emit({ key, type: 'start', ...checked, errors: undefined });
    announceMissingVariants(key, shownKey, state, announceWanted.delete(shownKey));
  };
  /** Opens the page `id` from the last read of the product when nothing changed since; the read that follows corrects it. */
  const openPage = async (key, productId, id) => {
    showPage(key, productId, id);
    const watcher = watchers.get(productFolderOf(productId));
    const known = knownStates.get(productId);
    const shown = known?.shown.get(`${key}|${id}`);
    const isUnchanged =
      !!watcher?.active &&
      watcher.shown.has(key) &&
      !watcher.due.size &&
      !outdatedWindows.has(key) &&
      !pageChoices.has(productId) &&
      !isWorkedOn(productId);
    const correct = () =>
      void emitStart(key, productId, { isPageSwitch: true }).catch((error) =>
        tellFailure(emit, key, MAYBE_OUTDATED, error),
      );
    if (!isUnchanged) return emitStart(key, productId, { isPageSwitch: true });
    if (!shown) {
      const stepsSeen = shownState(key, productFolderOf(productId))?.steps;
      if (!known?.stateFor && !stepsSeen) return emitStart(key, productId, { isPageSwitch: true });
      // Ordering: read anew, the steps wait for a state that is being kept, and the page with them.
      await emitStart(key, productId, { isPageSwitch: true, stateFor: known?.stateFor, stepsSeen });
      correct();
      return;
    }
    const state = JSON.parse(shown);
    shownPages.set(shownPageKeyOf(key, productId), {
      id,
      name: state.page?.name ?? null,
      known: state.pages.map((candidate) => candidate.id),
    });
    watcher.shown.set(key, shown);
    emit({ key, type: 'start', ...state, errors: undefined });
    correct();
  };
  /** Makes the next state of the chat `key` reach the window even when it equals the last one: a `noted` line took the undo away there. */
  const windowOutdated = (key) => outdatedWindows.add(key);
  const releasedFindings = new Map();
  /**
   * Tells every later `start` event that a naming gives the parts of `renamed` (old key to new id) their new ids; call it
   * before the files change. An empty `renamed` takes the last naming back. Its place stays, as a pick counts namings.
   */
  const renamed = (productId, ids) => {
    const folder = productFolderOf(productId);
    const before = renames.get(folder) ?? [];
    const isTakenBack = !Object.keys(ids).length;
    if (isTakenBack && !before.length) return;
    renames.set(folder, [...(isTakenBack ? before.slice(0, -1) : before), ids]);
  };
  /** The id the component `id` has now, for a caller that knows the first `seen` namings of the product. A section keeps its `data-section`. */
  const idNow = (productId, { id, seen = 0 }) => {
    const folder = productFolderOf(productId);
    const all = renames.get(folder) ?? [];
    const after = (from) => all.slice(from).reduce((current, ids) => ids[`components/${current}`] ?? current, id);

    return [after(seen), id, after(0)].find((one) => existsSync(join(folder, 'components', one))) ?? id;
  };
  /** How many namings the product has had, `[key, key now]` of each part the ones after the first `seen` renamed, and `[place now, name, name now]` of each input and state word of a component they renamed. */
  const renamedSince = (productId, seen) => {
    const folder = productFolderOf(productId);
    const all = renames.get(folder) ?? [];
    const nowOf = new Map();
    let inside = [];
    for (const ids of all.slice(seen)) {
      const knownInside = new Set(inside.map(({ now }) => now.join('.')));
      for (const key of Object.keys(ids)) {
        const [, ...names] = /^(components\/[^.]+)\.([^.]+)(?:\.(.+))?$/su.exec(key) ?? [];
        const now = names.filter((name) => name !== undefined);
        if (now.length && !knownInside.has(key)) inside.push({ from: now.at(-1), now });
      }
      inside = inside.map(({ from, now: [part, input, ...word] }) => ({
        from,
        now: [
          ids[part] ? `components/${ids[part]}` : part,
          ids[`${part}.${input}`] ?? input,
          ...word.map((one) => ids[`${part}.${input}.${one}`] ?? one),
        ],
      }));
      const moved = Object.entries(ids).filter(([key]) => /^(?:components|elements)\/[^.]+$/u.test(key));
      const nextOf = new Map(moved.map(([key, id]) => [key, `${key.split('/')[0]}/${id}`]));
      const known = new Set(nowOf.values());
      for (const [key, now] of nowOf) nowOf.set(key, nextOf.get(now) ?? now);
      for (const [key, now] of nextOf) if (!known.has(key) && !nowOf.has(key)) nowOf.set(key, now);
    }

    return {
      count: all.length,
      parts: [...nowOf].filter(([key, now]) => key !== now && existsSync(join(folder, now))),
      inside: inside
        .filter(({ from, now }) => from !== now.at(-1) && existsSync(join(folder, now[0])))
        .map(({ from, now }) => [now.slice(0, -1).join('.'), from, now.at(-1)]),
    };
  };
  const sizeFindings = new Map();
  const alternativeFilesOf = ({ sectionRounds }) =>
    (sectionRounds ?? []).flatMap(({ alternatives }) => alternatives.flatMap(({ component }) => component?.file ?? []));
  const heldSizeFindingsOf = (state) => alternativeFilesOf(state).flatMap((file) => sizeFindings.get(file) ?? []);
  /** Renders the alternatives in `states`, one state per page, that name the one screen size they change; what they change on the other size counts as open until the next check. */
  const checkSizes = async (productId, states) => {
    if (!renderBitmaps) return;
    const at = run.generation;
    const folder = productFolderOf(productId);
    const isStartMissing =
      !states.some(({ pageId }) => pageId === START_PAGE_ID) &&
      states.some((state) => needsStartPage({ folder, state }));
    for (const state of [...states, ...(isStartMissing ? [await stateOf(folder, { pageId: START_PAGE_ID })] : [])]) {
      const found = await sizeFindingsOf({ folder, state, renderBitmaps });
      if (at !== run.generation) return;
      for (const [file, findings] of found) sizeFindings.set(file, findings);
    }
  };
  const splitFindings = new Map();
  const drawFindings = new Map();
  const drawKeyOf = (folder, { pageId, round, id = '' }) =>
    `${folder}|${round.startsWith('component:') ? '*' : (pageId ?? START_PAGE_ID)}|${round}|${id}`;
  const heldDrawFindingsOf = (folder, { pageId, sectionRounds = [] }) => {
    const shared = sectionRounds.filter(({ ownerId }) => ownerId);
    const held = [
      `${folder}|${pageId ?? START_PAGE_ID}|`,
      `${folder}|*|`,
      ...shared.map((round) => drawKeyOf(folder, { pageId: round.ownerId, round: sectionRoundTagOf(round) })),
    ];

    return [...drawFindings].flatMap(([key, finding]) => (held.some((one) => key.startsWith(one)) ? [finding] : []));
  };
  const variantLooked = (key, productId, { pageId, round, variant, error = null }) => {
    const folder = productFolderOf(productId);
    const at = drawKeyOf(folder, { pageId, round, id: variant.id });
    const isKnown = drawFindings.delete(at);
    if (error === null && !isKnown) return;
    if (error !== null) {
      const finding = undrawnFindingOf({ round, variant, error });
      drawFindings.set(at, finding);
      releaseRoundFindings(productId, [finding.key]);
      if (!isKnown) emit({ key, type: 'error', text: failedLineOf([variant.name]) });
    }
    void refresh(key, productId);
  };
  const drawFindingsAt = new Map();
  const ownDrawFindingsOf = (folder) => [...drawFindings].filter(([key]) => key.startsWith(`${folder}|`));
  /** Notes which drafts of `productId` are not drawn in its kept state `id`. */
  const keepDrawFindings = (productId, id) => {
    const folder = productFolderOf(productId);
    if (!drawFindingsAt.has(folder)) drawFindingsAt.set(folder, new Map());
    drawFindingsAt.get(folder).set(id, ownDrawFindingsOf(folder));
  };
  /** Holds the drafts that are not drawn in the kept state `id`, whose files are back, in place of those held now. */
  const stepDrawFindings = (productId, id) => {
    const folder = productFolderOf(productId);
    for (const [key] of ownDrawFindingsOf(folder)) drawFindings.delete(key);
    for (const [key, finding] of drawFindingsAt.get(folder)?.get(id) ?? []) drawFindings.set(key, finding);
  };
  /** Notes what the checks found on `productId` so far; the result goes back to it once the files are back too. */
  const notedFindings = (productId) => {
    const folder = productFolderOf(productId);
    const found = [sizeFindings, splitFindings, drawFindings].map((findings) => {
      const own = () => [...findings].filter(([key]) => key.startsWith(`${folder}/`) || key.startsWith(`${folder}|`));

      return { findings, own, before: own() };
    });
    const released = new Map(releasedFindings.get(folder));

    return () => {
      for (const { findings, own, before } of found) {
        for (const [key] of own()) findings.delete(key);
        for (const [key, value] of before) findings.set(key, value);
      }
      releasedFindings.set(folder, released);
    };
  };
  const splitKeyOf = (folder, { pageId }) => `${folder}|${pageId ?? START_PAGE_ID}`;
  const heldSplitFindingsOf = (folder, state) => splitFindings.get(splitKeyOf(folder, state)) ?? [];
  /** Splits every variant in `states` a person can still pick, without writing it; a refused one counts as open until the next check. Resolves with whether one is. */
  const checkSplits = async (productId, states) => {
    const at = run.generation;
    const folder = productFolderOf(productId);
    let refused = false;
    for (const state of states) {
      const pageId = state.pageId ?? START_PAGE_ID;
      const findings = [];
      for (const round of state.page ? [] : (state.layoutRounds ?? [])) {
        if (fanOutOf()?.owns(folder, `layout:${round.number}`)) continue;
        for (const variant of round.variants.filter(({ page }) => page.free)) {
          const { reason, refused: marks } = await splitCheckOf(folder, {
            pageId,
            round: round.number,
            id: variant.id,
          });
          if (reason) findings.push(splitFindingOf({ pageId, round: round.number, variant, reason }));
          findings.push(...markFindingsOf({ pageId, round: round.number, variant, refused: marks }));
        }
      }
      for (const round of state.sectionRounds ?? []) {
        const { section, number, after, component } = round;
        for (const variant of round.alternatives.filter(({ free, unreadable }) => free && !unreadable)) {
          const pick = { pageId, section, round: number, id: variant.id, after, component };
          const { refused: marks } = await splitCheckOf(folder, pick);
          findings.push(...markFindingsOf({ pageId, round, variant, refused: marks }));
        }
      }
      if (at !== run.generation) return false;
      splitFindings.set(splitKeyOf(folder, state), findings);
      refused ||= findings.length > 0;
    }

    return refused;
  };
  /** The round findings in `state` somebody still has to handle: neither released nor of a round the fan-out draws. `readsClasses` also checks what the classes read from the data sets, `withUntold` adds the released ones the agent never heard of. */
  const openRoundFindingsOf = (productId, state, options) => {
    const folder = productFolderOf(productId);
    const released = releasedFindings.get(folder);
    const fanOut = fanOutOf();

    return allRoundFindingsOf(folder, state, options).filter(
      ({ key, round }) =>
        (!released?.has(key) || (options?.withUntold && released.get(key))) && !fanOut?.owns(folder, round),
    );
  };
  const givenUpOf = (productId, state) => {
    const folder = productFolderOf(productId);
    const released = releasedFindings.get(folder);

    return released?.size ? allRoundFindingsOf(folder, state).filter(({ key }) => released.has(key)) : [];
  };
  const allRoundFindingsOf = (folder, state, { readsClasses = false } = {}) => {
    const lackingIn = readsClasses ? (variant) => lackingInVariantOf(folder, variant) : undefined;
    const held = [
      ...heldSizeFindingsOf(state),
      ...heldSplitFindingsOf(folder, state),
      ...heldDrawFindingsOf(folder, state),
    ];

    return [...roundFindingsOf({ state, lackingIn }), ...held];
  };
  /** Lands what the work on `productId` left, as one change; resolves once every chat on it got the state. */
  const workEnded = (productId) =>
    Promise.all(
      [...(watchers.get(productFolderOf(productId))?.shown.keys() ?? [])].map((key) => refresh(key, productId)),
    );
  const keysOn = (productId) => [...(watchers.get(productFolderOf(productId))?.shown.keys() ?? [])];
  /** Sends the steps of `productId` alone, once they can have changed without its files. */
  const tellSteps = (productId) =>
    tracked(async () => {
      const at = run.generation;
      // A state read before would reach the window later and take the steps away again.
      await Promise.allSettled(keysOn(productId).map((key) => latestReads.get(shownPageKeyOf(key, productId))?.shown));
      if (at !== run.generation) return;
      const { undo, redo, off } = (await stepsOf(productId, shownCopyOf(productId)?.folder)) ?? {};
      if (at !== run.generation || undo === undefined) return;
      const steps = { undo, redo, ...(off && { off }) };
      knownStates.delete(productId);
      const { shown } = watchers.get(productFolderOf(productId)) ?? { shown: new Map() };
      for (const [key, state] of shown) {
        if (!state) continue;
        shown.set(key, JSON.stringify({ ...JSON.parse(state), steps }));
        emit({ key, type: 'steps', steps });
      }
    });
  const releaseRoundFindings = (productId, keys, { isUntold = false } = {}) => {
    const folder = productFolderOf(productId);
    if (!releasedFindings.has(folder)) releasedFindings.set(folder, new Map());
    for (const key of keys) releasedFindings.get(folder).set(key, isUntold);
  };

  const emitHistory = async (key, target) => {
    const items = await readChatLog(chatLogPathOf(target.folder));
    if (target.generation === run.generation) emit({ key, type: 'history', items: withoutLeftQuestions(items) });

    return items;
  };

  const emitOpenQuestions = async (key, productId, target, items) => {
    if (questionsHeldFor(productId)) return;
    const start = join(target.folder, 'start');
    const text = await readText(join(start, 'questions.json'));
    if (text === null) return;
    const answers = (await readJson(join(start, 'answers.json'))) ?? {};
    const settled = await readText(settledQuestionsPathOf(target.folder));
    if (target.generation !== run.generation || questionsHeldFor(productId) || text === settled) return;
    try {
      const set = questionSetOf(text);
      if (set.questions.some((question) => question.id in answers)) return;
      if (set.picturesFor && !(await pictureQuestionAvailable(set, target.folder, items, answers))) return;
      if (target.generation !== run.generation || questionsHeldFor(productId)) return;
      if (
        items.some(
          (item) => item.kind === 'questions' && !item.next && JSON.stringify(item.set) === JSON.stringify(set),
        )
      )
        return;
      emit({ key, type: 'questions', set });
    } catch (error) {
      console.warn(`Studio v3: the questions of ${productId} do not show: ${error.message}`);
    }
  };

  const watchQueues = new Map();
  const watchProduct = (key, productId) => {
    if (!watchQueues.has(key)) watchQueues.set(key, queueOf());

    const target = { generation: run.generation, folder: productFolderOf(productId) };

    return watchQueues.get(key).run(() => watchProductNow(key, productId, target));
  };
  const watchProductNow = async (key, productId, target) => {
    const stale = () => target.generation !== run.generation;
    if (stale()) return;
    await serialized(target.folder, () => finishReplaceFiles(target.folder)).catch((error) => {
      tellFailure(emit, key, 'Eine Änderung ist nicht fertig geschrieben.', error);
    });
    if (stale()) return;
    const items = await emitHistory(key, target);
    await emitOpenQuestions(key, productId, target, items);
    if (stale()) return;
    const { folder } = target;
    if (watchedFolders.get(key) === folder && watchers.get(folder)?.active) {
      watchers.get(folder).shown.set(key, null);
      await emitStart(key, productId, { announce: true });
      return;
    }
    unwatch(key);
    if (!watchers.get(folder)?.active) {
      let timer = null;
      const due = new Set();
      const changed = (keys) => {
        for (const one of keys) due.add(one);
        clearTimeout(timer);
        timer = setTimeout(() => {
          const shown = watchers.get(folder)?.shown;
          const dueNow = [...due].filter((one) => shown?.has(one));
          due.clear();
          for (const one of dueNow) void refresh(one, productId);
        }, WATCH_DEBOUNCE);
      };
      const fsWatcher = await watchRoundFolders(
        folder,
        () => {
          knownStates.delete(productId);
          const copy = shownCopyOf(productId);
          // Ahead of the debounced state read, so a frame shows an edit at once; a failure shows with that read.
          if (copy && !stale()) void tracked(() => bringShown(productId, { isStopped: stale })).catch(() => undefined);
          changed(watchers.get(folder)?.shown.keys() ?? []);
        },
        () => {
          const failed = watchers.get(folder);
          if (!failed) return;
          failed.close();
          failed.active = false;
        },
      );
      const close = () => {
        clearTimeout(timer);
        fsWatcher.close();
      };
      const current = watchers.get(folder);
      if (stale() || current?.active) close();
      else if (current) Object.assign(current, { close, due, changed, active: true });
      else watchers.set(folder, { shown: new Map(), close, due, changed, active: true });
    }
    if (stale() || !watchers.has(folder)) return;
    watchers.get(folder).shown.set(key, null);
    watchedFolders.set(key, folder);
    await emitStart(key, productId, { announce: true });
  };
  const unwatch = (key) => {
    const folder = watchedFolders.get(key);
    watchedFolders.delete(key);
    const watcher = folder ? watchers.get(folder) : null;
    if (!watcher) return;
    watcher.shown.delete(key);
    if (watcher.shown.size) return;
    watcher.close();
    watchers.delete(folder);
  };

  const shownPage = (key, productId) => shownPages.get(shownPageKeyOf(key, productId));
  const showPage = (key, productId, id) =>
    shownPages.set(shownPageKeyOf(key, productId), { ...shownPage(key, productId), id });
  const shownState = (key, folder) => {
    const emitted = watchers.get(folder)?.shown.get(key);

    return emitted ? JSON.parse(emitted) : null;
  };
  const shownStates = () => [...watchedFolders].map(([key, folder]) => [basename(folder), shownState(key, folder)]);
  /** Forgets every watched product; resolves once no tracked state read runs any more. */
  const clear = () => {
    shownPages.clear();
    knownStates.clear();
    latestReads.clear();
    announcedVariants.clear();
    announceWanted.clear();
    outdatedWindows.clear();
    releasedFindings.clear();
    sizeFindings.clear();
    splitFindings.clear();
    drawFindings.clear();
    drawFindingsAt.clear();
    for (const watcher of watchers.values()) watcher.close();
    watchers.clear();
    watchedFolders.clear();
    watchQueues.clear();

    return Promise.allSettled([...reads]).then(() => undefined);
  };

  return {
    emitStart,
    shownStateOf,
    refresh,
    windowOutdated,
    tracked,
    checkSizes,
    openRoundFindingsOf,
    allRoundFindingsOf,
    checkSplits,
    variantLooked,
    keepDrawFindings,
    stepDrawFindings,
    notedFindings,
    releaseRoundFindings,
    workEnded,
    keysOn,
    tellSteps,
    renamed,
    idNow,
    renamedSince,
    watchProduct,
    shownPage,
    showPage,
    choosingPage,
    openPage,
    shownPageIdFor,
    shownState,
    broughtShown,
    shownStates,
    clear,
  };
};
