import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { isRoundOf, layoutRoundNumberOf } from './page.mjs';
import { roundOfPath } from './round-starts.mjs';

const VOID = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));
const PIECE =
  /<!--[\s\S]*?-->|<\/([\w:-]+)\s*>|<([a-zA-Z][\w:-]*)(?:"[^"]*"|'[^']*'|[^'">])*>|@(?!let\b)[a-z][a-z ]*(?:\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)\s*)?\{|\{\{[\s\S]*?\}\}|@let [^;]*;|\}/gu;
const PATH = /"file_path"\s*:\s*("(?:[^"\\]|\\.)*")/u;
const CONTENT = /"content"\s*:\s*"((?:[^"\\]|\\u[0-9a-fA-F]{4}|\\[^u])*)/u;
const DRAFT_EVERY_MS = 2000;

/** The template `text` up to its last whole tag or block edge, with what is open there closed. */
export const closedTemplateOf = (text) => {
  const open = [];
  let end = 0;
  for (const match of text.matchAll(PIECE)) {
    const [piece, closing, opening] = match;
    if (closing) {
      const at = open.lastIndexOf(`</${closing}>`);
      if (at >= 0) open.length = at;
    } else if (opening) {
      if (!VOID.has(opening) && !piece.endsWith('/>')) open.push(`</${opening}>`);
    } else if (piece.endsWith('{')) open.push('}');
    else if (piece === '}' && open.at(-1) === '}') open.pop();
    end = match.index + piece.length;
  }

  return text.slice(0, end) + open.reverse().join('');
};

/** The path in the partial input `json` of a `Write`; null while it is missing. */
export const writtenPathOf = (json) => {
  const path = PATH.exec(json);

  return path && JSON.parse(path[1]);
};

/** The path and the text so far in the partial input `json` of a `Write`; null while one of them is missing. */
export const writtenPartOf = (json) => {
  const path = PATH.exec(json);
  const content = path && CONTENT.exec(json);

  return content ? { path: JSON.parse(path[1]), text: JSON.parse(`"${content[1]}"`) } : null;
};

/** Gives `write` the growing states of the first `Write` that `isTemplate` names, at most one every `everyMs` and none twice. Returns false for a `Write` it needs no more of. */
export const draftStatesOf = ({ isTemplate, write, everyMs = DRAFT_EVERY_MS, now = () => performance.now() }) => {
  let next = -Infinity;
  let last = '';
  let isOver = false;

  return ({ json, isDone }) => {
    if (isOver) return false;
    if (!isDone && now() < next) return;
    const path = PATH.exec(json);
    if (path && !isTemplate(JSON.parse(path[1]))) return false;
    const part = writtenPartOf(json);
    if (!part) return;
    isOver = isDone;
    const html = closedTemplateOf(part.text);
    if (html === last || !/<\w/u.test(html)) return;
    last = html;
    next = now() + everyMs;
    write(html);
  };
};

/** Whether the template `html` or a class in `source` reads a member that its own class does not have. */
const readsAhead = async (html, source) => {
  if (/\bextends\b/u.test(source)) return false;
  const [{ classReadsOf }, { classTextsOf, memberNamesOf }] = await Promise.all([
    import('./further-page.mjs'),
    import('./further-class.mjs'),
  ]);
  const isAhead = (reads, own) => [...reads].some((name) => !name.startsWith('$') && !own.has(name));
  const thisReadsOf = (text) => Array.from(text.matchAll(/\bthis\.([\w$]+)/gu), ([, name]) => name);

  return (
    isAhead(classReadsOf(html, 'draft.html', { isDrawing: true }), memberNamesOf(source)) ||
    classTextsOf(source).some((text) => isAhead(thisReadsOf(text), memberNamesOf(text)))
  );
};

const productBeside = async (copy, { design, dir }) => {
  const round = join(copy, dir);
  const filter = (path) => path !== round;
  for (const from of [copy, join(dirname(copy), 'config.json')])
    await cp(from, join(design, basename(from)), { recursive: true, filter }).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });

  return join(design, basename(copy));
};

const isAlternativeRefused = async (root, { dir, id, pageId }) => {
  const { startStateOf } = await import('./product-state.mjs');
  const { sectionRounds } = await startStateOf(root, { pageId });
  const round = roundOfPath(`${dir}/${id}.html`);
  const { component, unreadable } =
    sectionRounds
      .find((one) => isRoundOf(one, { ...round, section: round.target }))
      ?.alternatives.find((one) => one.id === id) ?? {};

  return !component || !!unreadable || (!!component.error && !component.draws);
};

const isRefused = async (root, { dir, id }) => {
  const { startStateOf } = await import('./product-state.mjs');
  const { layoutRounds } = await startStateOf(root, { pageId: basename(dirname(dir)) });
  const variant = layoutRounds
    .find(({ number }) => number === layoutRoundNumberOf(basename(dir)))
    ?.variants.find((one) => one.id === id);

  const { error, draws } = variant?.page?.component ?? {};

  return Boolean(error) && !draws;
};

/**
 * The draft `files` by path with the class of variant `id` headed for its template, made beside the copy so that neither the copy nor the drawer's files hold a half state; null when Studio cannot build or refuses the page, or it reads what is not written yet.
 * The template comes last: drawn with the class before it, a new part or pipe has no import and the frame breaks.
 */
export const withClassHead = async (files, { copy, dir, id, pageId = null }) => {
  const { freeDesignFilesOf, isEmptyClassSource, scaffoldDesignComponent } = await import('./design-component.mjs');
  const design = await mkdtemp(join(tmpdir(), 'studio-v3-draft-'));
  const [html, source] = ['html', 'component.ts'].map((ext) => `${dir}/${id}.${ext}`);
  try {
    const root = await productBeside(copy, { design, dir });
    for (const [path, content] of files) {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), content);
    }
    const isSection = layoutRoundNumberOf(basename(dir)) === null;
    // Reading the state writes the class of an alternative, so it comes before that class is read.
    if (isSection && (await isAlternativeRefused(root, { dir, id, pageId }))) return null;
    const names = [basename(copy), basename(dirname(dir)), basename(dir), id];
    const head = isSection
      ? null
      : scaffoldDesignComponent(join(root, dir), names, { root, files: freeDesignFilesOf(id) });
    if (head?.error) return null;
    const written = await readFile(join(root, source), 'utf8');
    if (isEmptyClassSource(written)) return null;
    if (await readsAhead(String(files.get(html)), written)) return null;
    if (!isSection && (await isRefused(root, { dir, id }))) return null;
    const ordered = new Map([...files].filter(([path]) => path !== html && path !== source));

    return ordered.set(source, written).set(html, files.get(html));
  } finally {
    await rm(design, { recursive: true, force: true });
  }
};
