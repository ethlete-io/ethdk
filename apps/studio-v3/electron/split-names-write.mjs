import { readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import ts from 'typescript';
import { isGeneratedPage } from './bausteine.mjs';
import { withoutDataMembers } from './data-loops.mjs';
import { isGeneratedDrawing } from './page-files.mjs';
import {
  layoutRoundNumberOf,
  newSectionRoundDirOf,
  pageFilesOf,
  pageIdOf,
  sectionRoundDirOf,
  START_PAGE_ID,
} from './page.mjs';
import { bausteineOf, editedOf, escaped, isReadable } from './split-rename.mjs';
import { isUnnamed } from './split-components.mjs';
import { namesPromptOf } from './split-names-prompt.mjs';
import { finishedSplitOf, isStandIn } from './split-start-page.mjs';
import { finishReplaceFiles, replaceFiles } from './start-page-replace.mjs';

const { dir: START_DIR, html: START_HTML, changes: CHANGES } = pageFilesOf(START_PAGE_ID);
/** The folders of a product whose files can name a Baustein. */
const NAMING_DIRS = ['pages', 'elements', 'components', 'comments'];
const TEXT_FILE = /\.(?:html|css|ts|json)$/u;
const BAUSTEIN_JSON = /^(?:elements|components)\/([^/]+)\/\1\.json$/u;
const LIVE_HTML = /^(?:(?:elements|components)\/([^/]+)\/\1|pages\/[^/]+\/(?:page|content))\.html$/u;

const readIfPresent = (path) =>
  readFile(path, 'utf8').catch((error) => {
    if (error?.code === 'ENOENT') return null;
    throw error;
  });

const productFilesOf = async (folder) => {
  const texts = {};
  const paths = new Set();
  const isPast = (path) =>
    dirname(path) === START_DIR && (path.endsWith('/previous') || layoutRoundNumberOf(path.split('/').at(-1)) !== null);
  // Without a `<id>.drawings.html` Studio made the drawings itself, and makes them again under the new id.
  const isOwnDrawings = (dir, name, entries) =>
    name === 'drawings' &&
    ['elements', 'components'].includes(dirname(dir)) &&
    !entries.some((entry) => entry.name === `${basename(dir)}.drawings.html`);
  const walk = async (dir, isDrawn = false) => {
    const entries = await readdir(join(folder, dir), { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!isPast(path)) await walk(path, isDrawn || isOwnDrawings(dir, entry.name, entries));
      } else if (!isDrawn || !isGeneratedDrawing(path)) {
        paths.add(path);
        const text = TEXT_FILE.test(path) ? await readIfPresent(join(folder, path)) : null;
        if (text !== null) texts[path] = text;
      }
    }
  };
  for (const dir of NAMING_DIRS) await walk(dir);

  return { texts, paths };
};

const SPLIT_JSON = /^components\/([^/]+)\/\1\.split\.json$/u;
const OWN_FILE =
  /^(?:(?:elements|components)\/([^/]+)\/\1|pages\/[^/]+\/(?:page|content))\.(?:html|css|json|component\.ts)$/u;

/** What a names turn over `split` asks for: the key of each Baustein, with true when it gets a name and false when only its inputs do. */
export const askedIn = ({ asked, plain, marked }) =>
  asked ?? new Map(bausteineOf(plain.files).map(({ key }) => [key, !marked.has(key)]));

const wordsOf = (states, input) =>
  states.filter((one) => one.input === input).flatMap(({ words }) => words.map((word) => `${input}.${word}`));

/**
 * The `split` of the product as it stands, for `namesTurnOf`: asks for the components in the files `written`, for each one without
 * a name or with a numbered input, and for what is left `open` (see `askedIn`). Null when there is none, or when `live`, the split of
 * a turn that still runs, asks for all of it and stands as it was written. Call it under `serialized(folder)`.
 */
export const standingSplitOf = async (folder, { written, open, live = null }) => {
  const { texts } = await productFilesOf(folder);
  const files = Object.fromEntries(
    Object.entries(texts).filter(([path]) => OWN_FILE.test(path) || SPLIT_JSON.test(path)),
  );
  const plain = Object.fromEntries(Object.entries(files).filter(([path]) => !SPLIT_JSON.test(path)));
  const all = bausteineOf(plain);
  const isWritten = (base) => written.some((path) => path.startsWith(`${base}.`));
  const isNew = ({ base, name, inputs, kind }) =>
    kind === 'component' && (isUnnamed(name) || inputs.some((input) => isStandIn(input, inputs)) || isWritten(base));
  const asked = new Map(
    all
      .filter((one) => open.has(one.key) || isNew(one))
      .map((one) => [one.key, open.get(one.key) || (one.kind === 'component' && isUnnamed(one.name))]),
  );
  if (live && [...asked.keys()].every((key) => askedIn(live).has(key)) && isStanding(texts, live)) return null;
  const named = all.filter(({ key }) => !asked.get(key));
  const standing = named
    .filter(({ key, base }) => !open.has(key) && !isWritten(base))
    .flatMap(({ key, inputs, states }) =>
      inputs
        .filter((one) => !isStandIn(one, inputs))
        .flatMap((one) => [one, ...wordsOf(states, one)].map((name) => `${key}.${name}`)),
    );
  const marked = new Set([...named.map(({ key }) => key), ...standing]);
  const prompt = asked.size ? namesPromptOf({ files: plain, marked, asked }) : null;
  if (!prompt) return null;
  const components = Object.entries(files).flatMap(([path, text]) => {
    const id = SPLIT_JSON.exec(path)?.[1];

    return id ? [{ id, ...JSON.parse(text) }] : [];
  });

  return { source: null, options: {}, plain: { files: plain, components, widened: [] }, files, marked, asked, prompt };
};

/** Whether a component of the product still waits for a name of its own or of an input, from its small files alone. */
export const hasUnnamed = async (folder) => {
  const jsonOf = async (path) => JSON.parse((await readIfPresent(join(folder, path)).catch(() => null)) ?? '{}');
  const ids = await readdir(join(folder, 'components')).catch(() => []);
  const all = await Promise.all(
    ids.map(async (id) => {
      const { name = '' } = await jsonOf(`components/${id}/${id}.json`);
      const inputs = ((await jsonOf(`components/${id}/${id}.split.json`)).slots ?? []).map((slot) => slot.name);

      return isUnnamed(name) || inputs.some((input) => isStandIn(input, inputs));
    }),
  );

  return all.some(Boolean);
};

const isPageNew = async (folder, { round, newest }) => {
  const adopted = JSON.parse((await readIfPresent(join(folder, 'start', 'adopted.json'))) ?? '{}');
  const dirs = await readdir(join(folder, START_DIR)).catch(() => []);

  return adopted.startseite !== round || dirs.some((dir) => layoutRoundNumberOf(dir) > newest);
};

const commentIn = (path, text) => {
  if (!path.startsWith('comments/')) return null;
  try {
    const comment = JSON.parse(text);

    return typeof comment?.componentId === 'string' ? comment : null;
  } catch {
    return null;
  }
};

const withoutComponentOf = (path, text) => {
  const comment = commentIn(path, text);

  return comment ? JSON.stringify({ ...comment, componentId: undefined }) : text;
};

/** The comments on a component that `finished` gives another id, by path, with the id and the name it has then. */
const commentsAfter = (texts, { split, finished }) => {
  const nameIn = (files, id) => JSON.parse(files[`components/${id}/${id}.json`] ?? '{}').name;

  return Object.fromEntries(
    Object.entries(texts).flatMap(([path, text]) => {
      const comment = commentIn(path, text);
      const id = comment && finished.renamed[`components/${comment.componentId}`];
      if (!id) return [];
      const isNamed = comment.section === nameIn(split.files, comment.componentId);
      const section = isNamed ? (nameIn(finished.files, id) ?? comment.section) : comment.section;

      return [[path, `${JSON.stringify({ ...comment, componentId: id, section }, null, 2)}\n`]];
    }),
  );
};

const isNamedIn = (keys, path, text) => {
  const [, , roundDir = ''] = path.split('/');
  const section = sectionRoundDirOf(roundDir)?.section;
  const isProposal = newSectionRoundDirOf(roundDir) !== null && path.endsWith('.json');
  const isRecord = path.startsWith('comments/') || path === CHANGES;

  return keys.some((key) => {
    const [dir, id] = key.split('/');
    if (section === id && path.startsWith(dir === 'components' ? 'components/' : 'pages/')) return true;
    if (isProposal && new RegExp(`"after"\\s*:\\s*"\\s*${id}\\s*"`, 'u').test(text)) return true;
    if (isRecord && new RegExp(`"(?:new:)?${id}"`, 'u').test(text)) return true;

    return new RegExp(`(?:studio-${dir.slice(0, -1)}-|${dir}/)${id}(?![\\w-])`, 'u').test(text);
  });
};

/** The source of a component without what Studio writes itself when the page is opened: its imports, decorator, class name and data set members. */
const ownSourceOf = (path, text) => {
  const source = ts.createSourceFile(path, withoutDataMembers(text), ts.ScriptTarget.Latest, true);

  return source.statements
    .filter((one) => !ts.isImportDeclaration(one))
    .map((one) =>
      ts.isClassDeclaration(one)
        ? `class {${one.members.map((member) => member.getFullText().trim()).join('\n')}}`
        : one.getFullText().trim(),
    )
    .join('\n');
};

const EMPTY_SOURCE = 'class {}';
const isComponentSource = (path) => path.endsWith('.component.ts');

/** True when the file at `path` says what the split wrote there; a component Studio completed or added itself counts as that. */
const isAsWritten = (path, text, written) => {
  if (text === undefined) return false;
  if (text === written) return true;
  if (!isComponentSource(path)) return false;

  return ownSourceOf(path, text) === (written === undefined ? EMPTY_SOURCE : ownSourceOf(path, written));
};

const isStanding = (texts, split) =>
  Object.entries(split.files).every(([path, text]) => isAsWritten(path, texts[path], text));

const dirsOf = (files) => new Set(Object.keys(files).map(dirname));

/** The files of the product that the split did not write. */
const othersOf = ({ texts, paths }, split) => {
  const dirs = dirsOf(split.files);

  return [...paths].filter(
    (path) => !(path in split.files) && !(dirs.has(dirname(path)) && isAsWritten(path, texts[path], undefined)),
  );
};

/** The keys of the Bausteine that `finished` gives another id while something beside the split names them, or stands in the way. */
const heldIn = ({ texts, others }, { split, finished }) => {
  const [before, after] = [dirsOf(split.files), dirsOf(finished.files)];
  const outside = others.filter((path) => path in texts).map((path) => [path, withoutComponentOf(path, texts[path])]);
  const isInTheWay = (dir) => before.has(dir) !== after.has(dir) && others.some((path) => path.startsWith(`${dir}/`));
  const keys = [...new Set(Object.keys(finished.renamed).map((key) => key.split('.')[0]))];

  return keys.filter(
    (key) =>
      isInTheWay(key) ||
      isInTheWay(`${dirname(key)}/${finished.renamed[key]}`) ||
      outside.some(([path, text]) => isNamedIn([key], path, text)),
  );
};

/** `finished` without a new id for what `heldIn` finds, and the keys it kept; the names of their inputs follow in the files that use them. */
const freeOf = (product, { split, answer, finished }) => {
  const { texts } = product;
  const others = othersOf(product, split);
  const pages = others.filter((path) => path in texts && path.endsWith('.html'));
  const unread = new Set(pages.filter((path) => !isReadable(texts[path])));
  const beside = Object.fromEntries(
    others
      .filter((path) => /\.(?:html|component\.ts)$/u.test(path) && !unread.has(path))
      .map((path) => [path, texts[path]]),
  );
  const kept = new Set();
  const closed = new Set();
  let free = finished;
  for (;;) {
    const held = heldIn({ texts, others }, { split, finished: free }).filter((key) => !kept.has(key));
    if (!held.length) return { free, kept };
    for (const key of held) {
      kept.add(key);
      if ([...unread].some((path) => isNamedIn([key], path, texts[path]))) closed.add(key);
    }
    free = finishedSplitOf(split, answer, { kept, closed, beside });
  }
};

/** The files, as `[path, text]`, that change only the visible names, of the Bausteine (of those in `only`) that still have the label of the split. */
const labelWritesOf = (folder, texts, { split, finished, only = null }) => {
  const live = Object.fromEntries(
    Object.entries(texts).filter(
      ([path]) =>
        BAUSTEIN_JSON.test(path) ||
        path.endsWith('.component.ts') ||
        (LIVE_HTML.test(path) && !isGeneratedPage(folder, path)),
    ),
  );
  const isNameInCss = Object.entries(texts).some(
    ([path, text]) => path.endsWith('.css') && text.includes('[data-name'),
  );
  const bausteine = bausteineOf(live);
  let entries = bausteine.flatMap((one) => {
    if (only && !only.has(one.key)) return [];
    const path = `${one.base}.json`;
    const next = finished.renamed[one.key] ?? one.id;
    const nextJson = finished.files[`${dirname(one.key)}/${next}/${next}.json`];
    if (live[path] !== split.files[path] || !nextJson || (one.kind === 'element' && isNameInCss)) return [];
    const label = JSON.parse(nextJson).name;

    return label === one.name ? [] : [{ one, path, label }];
  });
  for (;;) {
    const named = new Set(entries.map(({ one }) => one));
    const used = new Set(bausteine.filter((one) => !named.has(one)).map(({ name }) => pageIdOf(name)));
    const free = entries.filter(({ label }) => !used.has(pageIdOf(label)));
    if (free.length === entries.length) break;
    entries = free;
  }

  const edits = new Map();
  for (const { one, label } of entries)
    for (const { path, element } of one.places) {
      const mark = element.attributes.find(({ name }) => name === 'data-name');
      if (mark?.value !== one.name) continue;
      const { start, end } = mark.sourceSpan;
      const edit = { from: start.offset, to: end.offset, text: `data-name="${escaped(label)}"` };
      edits.set(path, [...(edits.get(path) ?? []), edit]);
    }

  const comments = Object.entries(texts).flatMap(([path, text]) => {
    const comment = commentIn(path, text);
    const renamed =
      comment &&
      entries.find(
        ({ one }) => one.kind === 'component' && one.id === comment.componentId && one.name === comment.section,
      );

    return renamed ? [[path, `${JSON.stringify({ ...comment, section: renamed.label }, null, 2)}\n`]] : [];
  });

  return [
    ...comments,
    ...entries.map(({ path, label }) => [path, JSON.stringify({ ...JSON.parse(live[path]), name: label })]),
    ...[...edits].map(([path, all]) => [path, editedOf(live[path], all)]),
  ];
};

/**
 * Writes the `answer` of a names turn over the split it was asked for, in one journalled write (`named`). A Baustein that something
 * beside the split names keeps its id and gets the visible name, the names of its inputs follow in the files outside the split (each that all of them can take), and once somebody changed a file of the split
 * that holds for all of them (`labels`); `renamed`, as `finishedSplitOf` returns it, is what got another id. Nothing is written once
 * the start page has another pick than `round`, its number in `start/adopted.json` when the split was written, or a round after `newest`, the last one there was then (`dropped`);
 * without a `round` that does not count. `isDropped` is asked once the write has its turn.
 */
export const writeNames = async (
  folder,
  { split, answer, round = null, newest = round, finished = finishedSplitOf(split, answer), isDropped = () => false },
) => {
  const wrote = { next: {}, remove: [] };
  if (isDropped()) return { state: 'dropped', renamed: {}, wrote };
  await finishReplaceFiles(folder);
  if (round !== null && (await isPageNew(folder, { round, newest }))) return { state: 'dropped', renamed: {}, wrote };
  const write = async (next, { remove = [], draws = true }) => {
    const { sources } = await replaceFiles(folder, { next, remove, draws });
    // Studio completes the component sources right after they are written.
    const completed = [...sources, ...Object.keys(next).filter((path) => path.endsWith('.component.ts'))];
    const texts = await Promise.all(
      completed.map(async (path) => [path, (await readIfPresent(join(folder, path))) ?? next[path]]),
    );
    const known = texts.filter(([, text]) => text !== undefined);
    Object.assign(wrote, { next: { ...next, ...Object.fromEntries(known) }, remove });
  };
  const product = await productFilesOf(folder);
  if (!isStanding(product.texts, split)) {
    const labels = finished.joined.length ? finishedSplitOf(split, { names: answer?.names }) : finished;
    const writes = labelWritesOf(folder, product.texts, { split, finished: labels });
    if (writes.length) await write(Object.fromEntries(writes), { draws: false });

    return { state: 'labels', renamed: {}, wrote };
  }

  const { free, kept } = freeOf(product, { split, answer, finished });
  const gone = Object.keys(split.files).filter((path) => !(path in free.files));
  const changed = Object.fromEntries(Object.entries(free.files).filter(([path, text]) => split.files[path] !== text));
  const next = { ...commentsAfter(product.texts, { split, finished: free }), ...free.beside, ...changed };
  if (kept.size) {
    const texts = Object.fromEntries(
      Object.entries({ ...product.texts, ...next }).filter(([path]) => !gone.includes(path)),
    );
    const isFree = (entry) => ![entry].flat().some((key) => kept.has(key));
    const same = Array.isArray(answer?.same) ? answer.same.filter(isFree) : [];
    const named = finishedSplitOf(split, { ...answer, same });
    Object.assign(next, Object.fromEntries(labelWritesOf(folder, texts, { split: free, finished: named, only: kept })));
  }
  // New folders first, the page last: whoever reads in between finds every Baustein that is placed.
  const orderOf = ([path]) => (path === START_HTML ? 2 : path in split.files ? 1 : 0);
  const writes = Object.entries(next).sort((a, b) => orderOf(a) - orderOf(b));
  const left = new Set(Object.keys(free.files).map(dirname));
  const remove = [...new Set(gone.map((path) => (left.has(dirname(path)) ? path : dirname(path))))];
  if (writes.length) await write(Object.fromEntries(writes), { remove });

  return { state: kept.size ? 'labels' : 'named', renamed: free.renamed, wrote };
};
