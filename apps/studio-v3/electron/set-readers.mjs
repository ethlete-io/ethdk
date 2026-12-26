import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dataMemberOf } from '../src/app/free-section.ts';
import { dataReadsOf } from './data-loops.mjs';
import { DATA_DIR, lackingFieldsOf } from './data-sets.mjs';
import { rowReadsOf } from './member-types.mjs';
import { isPageId, ownFilesOf } from './page.mjs';

const textOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);

const namesSet = (source, { id }) =>
  source.includes(`'${id}'`) || source.includes(`"${id}"`) || source.includes(`this.${dataMemberOf(id)}`);

const lineOf = ({ set, field }) => `liest das Feld "${field}", ${DATA_DIR}/${set}.json hat es nicht`;

/** What the class `source` and the loops of its template `html` over the rows the class hands on read that the data sets `sets` lack, as `{ inClass, inTemplate }`, one text per field. */
const lackingInClassOf = ({ html, source }, sets) => {
  if (!source || !sets.some((set) => namesSet(source, set))) return { inClass: [], inTemplate: [] };
  const { lacking, members } = rowReadsOf(source, sets);
  const own = Object.keys(members).filter((name) => !sets.some(({ id }) => dataMemberOf(id) === name));
  const inTemplate = dataReadsOf(html, own)
    .loops.filter(({ isRows }) => isRows)
    .flatMap(({ set: name, fields }) =>
      fields
        .filter((field) => !members[name].fields.includes(field))
        .map((field) => lineOf({ set: members[name].set, field })),
    );

  return { inClass: lacking.map(lineOf), inTemplate };
};

/** Whether `text` names a data set for which `changed(id)` holds. */
const namesChanged = (text, changed) =>
  [...text.matchAll(/\bdata\/([a-z0-9-]+)\.json/gu)].some(([, id]) => changed(id));

/** `{ file, line }` for each field of a data set for which `changed(id)` holds that a template or class reads and its set lacks. */
const lackingOfFiles = ({ htmlFile, classFile, html, source }, sets, changed) => {
  const { inClass, inTemplate } = lackingInClassOf({ html, source }, sets);

  return [
    ...[...new Set([...lackingFieldsOf(html, sets), ...inTemplate])].map((line) => ({ file: htmlFile, line })),
    ...inClass.map((line) => ({ file: classFile, line })),
  ].filter(({ line }) => namesChanged(line, changed));
};

const foldersIn = (path) =>
  existsSync(path)
    ? readdirSync(path, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map(({ name }) => name)
    : [];

const standingFilesOf = (folder) => [
  ...foldersIn(join(folder, 'pages'))
    .filter(isPageId)
    .map(ownFilesOf)
    .map(({ html, source }) => ({ htmlFile: html, classFile: source })),
  ...['elements', 'components'].flatMap((kind) =>
    foldersIn(join(folder, kind)).flatMap((id) => {
      const dir = `${kind}/${id}`;
      const classFile = `${dir}/${id}.component.ts`;

      return readdirSync(join(folder, dir))
        .filter((name) => name.endsWith('.html') && !name.endsWith('.drawings.html'))
        .map((name) => ({ htmlFile: `${dir}/${name}`, classFile }));
    }),
  ),
];

/** The errors a change of the data sets for which `changed(id)` holds leaves in the standing pages, sections and components of the product `folder`, as `{ file, line }`. */
export const brokenReadersOf = (folder, sets, changed) => {
  const broken = standingFilesOf(folder).flatMap(({ htmlFile, classFile }) =>
    lackingOfFiles(
      {
        htmlFile,
        classFile,
        html: textOf(join(folder, htmlFile)) ?? '',
        source: textOf(join(folder, classFile)),
      },
      sets,
      changed,
    ),
  );

  return [...new Map(broken.map((one) => [`${one.file}: ${one.line}`, one])).values()];
};

/** The round findings among `findings` that name a data set for which `changed(id)` holds. */
export const findingsOfSets = (findings, changed) =>
  findings.filter(({ rule, text }) => ['data-field', 'design-refusal'].includes(rule) && namesChanged(text, changed));

/** What the class of an open variant with the template `file` reads that its data sets lack, as `lackingFieldsOf` gives it. */
export const lackingInVariantOf = (folder, { file, html, sets }) => {
  const { inClass, inTemplate } = lackingInClassOf(
    { html, source: textOf(join(folder, file.replace(/\.html$/u, '.component.ts'))) },
    sets,
  );

  return [...inTemplate, ...inClass];
};
