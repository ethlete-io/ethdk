import { randomBytes } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { jsonTextOf, writeProduct } from './product-write.mjs';
import { isPageId, roundKindOf, START_PAGE_ID } from './page.mjs';
import { GUIDE_STEPS } from './questions.mjs';

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const sdkOf = ({ part, sections = [], drawn }) => {
  const isValid = [sections, drawn ?? []].every((words) => Array.isArray(words) && words.every(isText));
  if (!isText(part) || !isValid) throw new Error('sdk ist ungültig');

  return { part: part.trim(), sections, ...(drawn && { drawn }) };
};
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const DEVICES = ['desktop', 'phone'];
const WIDTHS = [1280, 390];

const COMMENTS_DIR = 'comments';
const commentsFolderOf = (folder) => join(folder, COMMENTS_DIR);
const commentFileOf = (id) => join(COMMENTS_DIR, `${id}.json`);

/**
 * A validated comment pinned on one frame: the frame is its step, round (null for "Aktuell") and option; on "Aktuell"
 * `adoptedRound` names the round the shown result came from; `device` (desktop, phone or null) is the page frame it sits on. `sentAt` null is a draft; `afterRound` is the step's newest
 * round when it was sent, `afterPageRound` the newest whole-page round then, on a pin of a page section. `pageId` names a further page the pin sits on; a start page pin has none.
 * `sdk` names the SDK component that stood alone on the canvas and the sections of the page that use it so.
 * With `sdk.drawn` it sits on a drawing of that component, on no page: the headings of the cell there, none beside a cell.
 * `sdkPart` names the SDK component the page writes under the pin: the agent is told it, the person never sees it.
 * `componentId` names the component that stood alone on the canvas; `x` and `y` are then points of its own frame.
 * Both fall by one when an answer rewrites that round, so the round itself answers the comment.
 */
export function commentOf(value) {
  if (!value || typeof value !== 'object') throw new Error('Kommentar ist kein Objekt');
  if (!isText(value.id) || !/^[a-z0-9-]+$/.test(value.id))
    throw new Error('Kommentar braucht eine "id" aus a-z, 0-9, -');
  if (!GUIDE_STEPS.includes(value.step)) throw new Error(`Kommentar "${value.id}" hat keinen gültigen "step"`);
  if (value.round !== null && !(Number.isInteger(value.round) && value.round >= 1)) {
    throw new Error(`Kommentar "${value.id}" braucht "round" als Zahl ab 1 oder null`);
  }
  if (!isText(value.option) || !isText(value.optionName)) {
    throw new Error(`Kommentar "${value.id}" braucht "option" und "optionName"`);
  }
  if (!isNumber(value.x) || !isNumber(value.y) || value.x < 0 || value.y < 0) {
    throw new Error(`Kommentar "${value.id}" braucht "x" und "y" im Frame`);
  }
  if (!isText(value.text)) throw new Error(`Kommentar "${value.id}" hat keinen Text`);
  if (value.pageId !== undefined && !isPageId(value.pageId)) {
    throw new Error(`Kommentar "${value.id}" braucht "pageId" als Seiten-id`);
  }

  return {
    id: value.id,
    step: value.step,
    round: value.round,
    option: value.option,
    optionName: value.optionName,
    section: isText(value.section) ? value.section : null,
    ...(isText(value.section) && isText(value.sdkPart) ? { sdkPart: value.sdkPart.trim() } : {}),
    x: Math.round(value.x),
    y: Math.round(value.y),
    text: value.text.trim(),
    createdAt: isText(value.createdAt) ? value.createdAt : null,
    adoptedRound: value.round === null && Number.isInteger(value.adoptedRound) ? value.adoptedRound : null,
    device: DEVICES.includes(value.device) ? value.device : null,
    sentAt:
      'sentAt' in value
        ? isText(value.sentAt)
          ? value.sentAt
          : null
        : isText(value.createdAt)
          ? value.createdAt
          : null,
    afterRound: Number.isInteger(value.afterRound) ? value.afterRound : null,
    ...(Number.isInteger(value.afterPageRound) ? { afterPageRound: value.afterPageRound } : {}),
    ...(value.pageId !== undefined && value.pageId !== START_PAGE_ID ? { pageId: value.pageId } : {}),
    ...(isText(value.componentId) ? { componentId: value.componentId.trim() } : {}),
    ...(value.sdk ? { sdk: sdkOf(value.sdk) } : {}),
    ...(isText(value.sectionId) ? { sectionId: value.sectionId.trim() } : {}),
    ...(isText(value.sectionId) && value.newSection === true ? { newSection: true } : {}),
    ...(isText(value.sectionId) && Number.isFinite(value.sectionY) ? { sectionY: value.sectionY } : {}),
    ...(WIDTHS.includes(value.width) ? { width: value.width } : {}),
  };
}

/** What a pin's round belongs to: a component (`componentId`), a section (`sectionId`, `newSection` for a round that adds one after it), else its step. */
export const targetOf = (comment) => {
  if (comment.componentId) return { kind: 'component', id: comment.componentId };
  if (comment.sectionId) return { kind: comment.newSection ? 'new' : 'section', id: comment.sectionId };

  return { kind: 'step', id: comment.step };
};

export const commentIdOf = (now, suffix = randomBytes(2).toString('hex')) =>
  `${now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}-${suffix}`;

const writeComments = (folder, comments) =>
  writeProduct(folder, {
    next: Object.fromEntries(comments.map((comment) => [commentFileOf(comment.id), jsonTextOf(comment)])),
  });

const writeComment = async (folder, comment) => {
  await writeComments(folder, [comment]);

  return comment;
};

const draftOf = async (folder, id) => {
  if (!isText(id) || !/^[a-z0-9-]+$/.test(id)) throw new Error('Unbekannter Kommentar');
  const comment = commentOf(JSON.parse(await readFile(join(commentsFolderOf(folder), `${id}.json`), 'utf8')));
  if (comment.sentAt !== null) throw new Error(`Kommentar "${id}" ist schon gesendet`);

  return comment;
};

/** Writes a new draft as `comments/<id>.json` in the product folder and returns it; a draft is not sent to the agent. */
export const addComment = (folder, draft, now = new Date()) =>
  writeComment(
    folder,
    commentOf({ ...draft, id: commentIdOf(now), createdAt: now.toISOString(), sentAt: null, afterRound: null }),
  );

export const updateDraft = async (folder, { id, text }) =>
  writeComment(folder, commentOf({ ...(await draftOf(folder, id)), text }));

export const deleteDraft = async (folder, id) => {
  await draftOf(folder, id);
  await writeProduct(folder, { remove: [commentFileOf(id)] });
};

/** Marks the drafts `ids` as sent, with the newest round of their target from `newestRoundOf(step, target, pageId)` (`target` from `targetOf`); returns them in pin order. `record` gets them before the first one is marked: when it fails, all stay drafts. */
export const sendDrafts = async (folder, ids, { newestRoundOf, record = () => undefined, now = new Date() }) => {
  const drafts = await Promise.all(ids.map((id) => draftOf(folder, id)));
  const sentOf = async (draft) => {
    const target = targetOf(draft);

    return {
      ...draft,
      sentAt: now.toISOString(),
      afterRound: await newestRoundOf(draft.step, target, draft.pageId),
      ...(['section', 'new', 'component'].includes(target.kind)
        ? { afterPageRound: await newestRoundOf(draft.step, { kind: 'step', id: draft.step }, draft.pageId) }
        : {}),
    };
  };
  const sent = await Promise.all(
    drafts.sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '')).map(sentOf),
  );
  await record(sent);
  if (sent.length) await writeComments(folder, sent);

  return sent;
};

const answeredBy = (comment, round) => {
  const target = targetOf(comment);
  const isOnItsPage = (comment.pageId ?? START_PAGE_ID) === (round.pageId ?? START_PAGE_ID);
  if (round.kind === 'section') {
    const kind = roundKindOf(round);
    const isAnswered =
      target.kind === kind &&
      target.id === round.target &&
      (kind === 'component' || isOnItsPage) &&
      comment.afterRound === round.number;

    return isAnswered ? { afterRound: round.number - 1 } : null;
  }
  const isOnStep = round.kind === 'layout' ? comment.step === 'startseite' && isOnItsPage : comment.step === round.kind;
  const field = target.kind === 'step' ? 'afterRound' : 'afterPageRound';

  return isOnStep && comment[field] === round.number ? { [field]: round.number - 1 } : null;
};

/** Lets each of `rounds` (`roundOfPath` with its `target`), rewritten by a turn that started at `startedAt`, answer the comments sent on it up to then. */
export const answerComments = async (folder, rounds, startedAt) => {
  for (const comment of (await readComments(folder)).comments) {
    if (comment.sentAt === null || Date.parse(comment.sentAt) > startedAt) continue;
    const answered = Object.assign({}, ...rounds.map((round) => answeredBy(comment, round)));
    if (Object.keys(answered).length) await writeComment(folder, { ...comment, ...answered });
  }
};

export const commentsMarkedAs = async (folder, marks = {}) =>
  Object.fromEntries(
    (await readComments(folder)).comments.flatMap((comment) => {
      const known = Object.entries(marks[comment.id] ?? {}).filter(([, number]) => number !== null);
      if (comment.sentAt === null || known.every(([field, number]) => comment[field] === number)) return [];

      return [[commentFileOf(comment.id), jsonTextOf({ ...comment, ...Object.fromEntries(known) })]];
    }),
  );

/** Makes the sent comments `ids` drafts again; one that is gone is left out. */
export const draftsAgain = async (folder, ids) => {
  const { comments } = await readComments(folder);
  const sent = comments.filter(({ id, sentAt }) => ids.includes(id) && sentAt !== null);
  const drafts = sent.map((comment) => ({ ...comment, sentAt: null, afterRound: null, afterPageRound: undefined }));
  if (drafts.length) await writeComments(folder, drafts);
};

const placeOf = (comment) =>
  comment.round === null
    ? `aktueller Stand „${comment.optionName}“${comment.adoptedRound ? ` (aus Runde ${comment.adoptedRound})` : ''}`
    : `„${comment.optionName}“${comment.device === 'phone' ? ' (Mobil)' : ''} aus Runde ${comment.round}${comment.newSection ? ' (neuer Abschnitt)' : ''}`;

const isOnWholePage = (comment) =>
  comment.step === 'startseite' && !comment.componentId && !comment.sdk && !comment.sectionId;

const sdkTextOf = ({ sdk }) => {
  if (!sdk) return '';
  const { part, sections, drawn } = sdk;
  if (drawn?.length) return `, SDK-Komponente ${part} (${drawn.join(' · ')})`;
  if (!sections.length) return `, SDK-Komponente ${part}`;

  return `, SDK-Komponente ${part} (${sections.length > 1 ? 'Abschnitte' : 'Abschnitt'} ${sections.join(', ')})`;
};

/** The one message a send gives the agent: the typed text, then each comment with its frame and the point in it. */
export function messageWithCommentsOf(text, comments) {
  if (!comments.length) return text;
  const lines = comments.map(
    (comment, index) =>
      `${index + 1}. Zu ${placeOf(comment)}${!comment.sdk?.drawn && (comment.pageId || comment.sdk) ? `, Seite ${comment.pageId ?? START_PAGE_ID}` : ''}${sdkTextOf(comment)}${comment.componentId ? `, Komponente ${comment.componentId}` : ''}${comment.sectionId && !comment.newSection ? `, Abschnitt ${comment.sectionId}` : ''}${isOnWholePage(comment) ? ', ganze Seite' : ''}${comment.width ? `, Breite ${comment.width}` : ''}${comment.section ? `, Bereich ${[comment.section, comment.sdkPart].filter(Boolean).join(' · ')}` : ''}, Punkt x ${comment.x} / y ${comment.y}: ${comment.text}`,
  );
  const head = 'Kommentare (Punkt in Pixeln ab der linken oberen Ecke des Frames):';

  return [text.trim(), [head, ...lines].join('\n')].filter(Boolean).join('\n\n');
}

/** Reads every comment of a product, oldest first; an unreadable file becomes an error line. */
export async function readComments(folder) {
  const files = (await readdir(commentsFolderOf(folder)).catch(() => [])).filter((file) => file.endsWith('.json'));
  const comments = [];
  const errors = [];
  for (const file of files) {
    try {
      comments.push(commentOf(JSON.parse(await readFile(join(commentsFolderOf(folder), file), 'utf8'))));
    } catch (error) {
      errors.push(`comments/${file} ist ungültig: ${error.message}`);
    }
  }
  comments.sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a.id.localeCompare(b.id));

  return { comments, errors };
}
