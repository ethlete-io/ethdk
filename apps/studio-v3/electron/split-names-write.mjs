import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import { serialized } from './adopt.mjs';
import { writeAllAtomic } from './atomic-write.mjs';
import { isGeneratedPage } from './bausteine.mjs';
import { withoutDataMembers } from './data-loops.mjs';
import {
  layoutRoundNumberOf,
  newSectionRoundDirOf,
  pageFilesOf,
  pageIdOf,
  sectionRoundDirOf,
  START_PAGE_ID,
} from './page.mjs';
import { bausteineOf, editedOf, escaped } from './split-rename.mjs';
import { finishedSplitOf } from './split-start-page.mjs';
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
  const walk = async (dir) => {
    const entries = await readdir(join(folder, dir), { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!isPast(path)) await walk(path);
      } else {
        paths.add(path);
        const text = TEXT_FILE.test(path) ? await readIfPresent(join(folder, path)) : null;
        if (text !== null) texts[path] = text;
      }
    }
  };
  for (const dir of NAMING_DIRS) await walk(dir);

  return { texts, paths };
};

const isPageNew = async (folder, round) => {
  const adopted = JSON.parse((await readIfPresent(join(folder, 'start', 'adopted.json'))) ?? '{}');
  const dirs = await readdir(join(folder, START_DIR)).catch(() => []);

  return adopted.startseite !== round || dirs.some((dir) => layoutRoundNumberOf(dir) > round);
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

/** True while the split stands as it was written and nothing beside it names, or stands in the way of, what `finished` renames. */
const isUntouched = ({ texts, paths }, { split, finished }) => {
  if (Object.entries(split.files).some(([path, text]) => !isAsWritten(path, texts[path], text))) return false;
  const dirsOf = (files) => new Set(Object.keys(files).map(dirname));
  const [before, after] = [dirsOf(split.files), dirsOf(finished.files)];
  const others = [...paths].filter(
    (path) => !(path in split.files) && !(before.has(dirname(path)) && isAsWritten(path, texts[path], undefined)),
  );
  const moved = [...before, ...after].filter((dir) => !before.has(dir) || !after.has(dir));
  if (others.some((path) => moved.some((dir) => path.startsWith(`${dir}/`)))) return false;
  const keys = [...new Set(Object.keys(finished.renamed).map((key) => key.split('.')[0]))];

  return !others.some((path) => path in texts && isNamedIn(keys, path, withoutComponentOf(path, texts[path])));
};

/** The writes that change only the visible names, of the Bausteine that still have the label of the split. */
const labelWritesOf = (folder, texts, { split, finished }) => {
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

    return renamed
      ? [[join(folder, path), `${JSON.stringify({ ...comment, section: renamed.label }, null, 2)}\n`]]
      : [];
  });

  return [
    ...comments,
    ...entries.map(({ path, label }) => [
      join(folder, path),
      JSON.stringify({ ...JSON.parse(live[path]), name: label }),
    ]),
    ...[...edits].map(([path, all]) => [join(folder, path), editedOf(live[path], all)]),
  ];
};

/**
 * Writes the `answer` of a names turn over the split it was asked for: whole, in one journalled write, while nobody
 * touched the split (`named`, `renamed` as `finishedSplitOf` returns it); else only the visible names, every id stays
 * (`labels`); not at all once the start page has a newer round or pick than `round`, its number in `start/adopted.json`
 * when the split was written (`dropped`).
 */
export const writeNames = (folder, { split, answer, round, finished = finishedSplitOf(split, answer) }) =>
  serialized(folder, async () => {
    await finishReplaceFiles(folder);
    if (await isPageNew(folder, round)) return { state: 'dropped', renamed: {} };
    const product = await productFilesOf(folder);
    if (isUntouched(product, { split, finished })) {
      const remove = [
        ...new Set(
          Object.keys(split.files)
            .filter((path) => !(path in finished.files))
            .map(dirname),
        ),
      ];
      // New folders first, the page last: whoever reads in between finds every Baustein that is placed.
      const orderOf = ([path]) => (path === START_HTML ? 2 : path in split.files ? 1 : 0);
      const next = Object.entries(finished.files)
        .filter(([path, text]) => split.files[path] !== text)
        .sort((a, b) => orderOf(a) - orderOf(b));
      const comments = commentsAfter(product.texts, { split, finished });
      if (next.length) await replaceFiles(folder, { next: { ...comments, ...Object.fromEntries(next) }, remove });

      return { state: 'named', renamed: finished.renamed };
    }
    const labels = finished.joined.length ? finishedSplitOf(split, { names: answer?.names }) : finished;
    const writes = labelWritesOf(folder, product.texts, { split, finished: labels });
    if (writes.length) await writeAllAtomic(writes);

    return { state: 'labels', renamed: {} };
  });
