import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The variant files of a layout round fixture folder, as the round reader takes them: `[{ id, text }]` in file order. */
export const layoutRoundFixture = (name) => {
  const dir = fileURLToPath(new URL(`./${name}/`, import.meta.url));

  return readdirSync(dir)
    .sort()
    .map((file) => ({ id: file.slice(0, -'.json'.length), text: readFileSync(`${dir}${file}`, 'utf8') }));
};

/** The same files with each variant parsed, for a test that changes one before it hands the round over. */
export const layoutRoundFixtureData = (name) =>
  layoutRoundFixture(name).map(({ id, text }) => ({ id, data: JSON.parse(text) }));

/** Variant data back into reader input. */
export const layoutRoundFilesOf = (variants) => variants.map(({ id, data }) => ({ id, text: JSON.stringify(data) }));

/** The files of a start page round of free pages, as the round reader takes them: `[{ id, text, html, css }]` in id order. */
export const freeRoundFixture = (name) => {
  const dir = fileURLToPath(new URL(`./${name}/`, import.meta.url));

  return readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => {
      const id = file.slice(0, -'.json'.length);
      const read = (ext) => readFileSync(`${dir}${id}.${ext}`, 'utf8');

      return { id, text: read('json'), html: read('html'), css: read('css') };
    });
};
