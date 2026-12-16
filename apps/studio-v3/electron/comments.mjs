import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GUIDE_STEPS } from './questions.mjs';

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

export const commentsFolderOf = (folder) => join(folder, 'comments');

/** A validated comment pinned on one frame: the frame is its step, round (null for "Aktuell") and option. */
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

  return {
    id: value.id,
    step: value.step,
    round: value.round,
    option: value.option,
    optionName: value.optionName,
    section: isText(value.section) ? value.section : null,
    x: Math.round(value.x),
    y: Math.round(value.y),
    text: value.text.trim(),
    createdAt: isText(value.createdAt) ? value.createdAt : null,
  };
}

export const commentIdOf = (now, suffix = randomBytes(2).toString('hex')) =>
  `${now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}-${suffix}`;

/** Writes a new comment as `comments/<id>.json` in the product folder and returns it. */
export async function addComment(folder, draft, now = new Date()) {
  const comment = commentOf({ ...draft, id: commentIdOf(now), createdAt: now.toISOString() });
  await mkdir(commentsFolderOf(folder), { recursive: true });
  await writeFile(join(commentsFolderOf(folder), `${comment.id}.json`), `${JSON.stringify(comment, null, 2)}\n`);

  return comment;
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
