import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { drawComponentsIn, sectionPartsIn, splitPartsIn } from './bausteine.mjs';
import { CASES } from './fixtures/further-studio.mjs';

const productOf = async (t, id) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-part-ground-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, id);
  const write = async (path, text) => {
    const file = join(folder, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  };
  const read = (path) => readFile(join(folder, path), 'utf8');
  const levelsIn = async (dir, ending) =>
    Promise.all(
      (await readdir(join(folder, dir)))
        .filter((name) => /-level-\d+$/u.test(name))
        .map((name) =>
          read(`${dir}/${name}/${name}.${ending}`).catch((error) => {
            if (error.code !== 'ENOENT') throw error;
            return '';
          }),
        ),
    );

  return { folder, write, read, levelsIn };
};

const sourceOf = ({ file }) => readFile(file, 'utf8');
const pageGround = 'body { background: ivory; color: midnightblue; color-scheme: light; font-family: Georgia; }';

test('lagerleitstand: an authored section inherits the page ground without the page layout', async (t) => {
  const {
    id,
    pages: [page],
  } = CASES.find(({ id }) => id === 'lagerleitstand');
  const { folder, write, read, levelsIn } = await productOf(t, id);
  const section = page.section.id;
  const dir = `elements/${section}`;
  const drawings = `${dir}/drawings`;
  const html = page.html
    .replace('class="seite"', 'class="seite" etProvideSurface="raised"')
    .replace(`data-section="${section}"`, `data-section="${section}" studio-element-${section}`);
  const authored = '<section data-drawing="Eigen"><h2>Besetzung</h2></section>';
  const agentCss = 'h2 { text-transform: uppercase; }';
  const pageCss = `${pageGround}\nbody { padding: 48px; margin: auto; max-width: 700px; display: flex; }\nh2 { letter-spacing: 2px; }`;
  await write(`pages/${page.id}/page.html`, html);
  await write(`pages/${page.id}/page.css`, pageCss);
  await write(`${dir}/${section}.html`, '<h2>Besetzung</h2>');
  await write(`${dir}/${section}.drawings.html`, authored);
  await write(`${drawings}/eigen/eigen.css`, agentCss);

  const parts = sectionPartsIn(folder, page.id, { sections: [page.section], html });
  assert.deepEqual(drawComponentsIn(folder, parts), []);
  const [drawing] = parts[0].drawings;
  assert.equal(await read(`${drawings}/eigen/eigen.html`), authored);
  assert.equal(await read(`${drawings}/eigen/eigen.css`), agentCss);
  assert.match(await sourceOf(drawing), /data-free-body/u);
  const styles = (await levelsIn(drawings, 'css')).join('\n');
  assert.ok(styles.includes(pageCss));
  assert.match(styles, /:host\s*\{[^}]*max-inline-size:\s*none !important[^}]*padding:\s*0 !important/su);
  const ground = (await levelsIn(drawings, 'html')).join('\n');
  assert.match(ground, /<main [^>]*class="seite"[^>]*etProvideSurface="raised"/u);
  assert.doesNotMatch(ground, /Übersicht|@for|Halle A/u);
});

test('tischlerei: component cases and their value table inherit the first section ground', async (t) => {
  const {
    id,
    pages: [page, other],
  } = CASES.find(({ id }) => id === 'tischlerei');
  const { folder, write, read, levelsIn } = await productOf(t, id);
  const section = page.section.id;
  const dir = 'components/karte';
  const drawings = `${dir}/drawings`;
  const html = page.html.replace(
    `data-section="${section}"`,
    `data-section="${section}" studio-element-${section} [leute]="people()"`,
  );
  const sectionHtml = `@for (person of leute(); track person) {
    @let tone = person;
    <article class="karte" [etProvideColor]="'accent'" [class.active]="tone" [etProvideSurface]="tone">
      <button studio-component-karte></button><span>Nachbar</span>
    </article>
  }`;
  const authored = '<div data-drawing="Eigen"><button studio-component-karte></button></div>';
  const sectionCss = ':host { background: sienna; color: snow; color-scheme: dark; font-family: serif; }';
  const otherHtml = `${other.html}<div class="second-place" studio-component-karte></div>`;
  await write(`pages/${page.id}/page.html`, html);
  await write(`pages/${page.id}/page.css`, pageGround);
  await write(`pages/${other.id}/page.html`, otherHtml);
  await write(`elements/${section}/${section}.html`, sectionHtml);
  await write(`elements/${section}/${section}.css`, sectionCss);
  await write(
    `elements/${section}/${section}.component.ts`,
    'export class Leute { leute = input.required<string[]>(); }',
  );
  await write(`${dir}/karte.html`, '<strong>{{ tone() }}</strong>');
  await write(`${dir}/karte.component.ts`, "export class Karte { tone = input<'plain' | 'warm'>('plain'); }");
  await write(`${dir}/karte.drawings.html`, authored);

  const parts = [
    ...splitPartsIn(folder, page.id, html).components,
    ...splitPartsIn(folder, other.id, otherHtml).components,
  ];
  assert.deepEqual(drawComponentsIn(folder, parts), []);
  const table = parts[0].drawings.find(({ isTable }) => isTable);
  assert.ok(table);
  assert.match(await read(`${drawings}/${table.id}/${table.id}.html`), /data-use-cell/u);
  assert.equal(await read(`${drawings}/eigen/eigen.html`), authored);
  for (const drawing of [parts[0].drawings.find(({ id }) => id === 'eigen'), table]) {
    assert.match(await sourceOf(drawing), /data-free-body/u);
  }
  const styles = (await levelsIn(drawings, 'css')).join('\n');
  assert.equal(styles.split(pageGround).length - 1, parts[0].drawings.length);
  assert.equal(styles.split(sectionCss).length - 1, parts[0].drawings.length);
  const ground = (await levelsIn(drawings, 'html')).join('\n');
  assert.match(ground, /<section [^>]*data-drawing-around/u);
  assert.match(ground, /<article [^>]*class="karte"[^>]*\[etProvideColor\]="'accent'"/u);
  assert.doesNotMatch(ground, /@for|@let|tone|leute|Nachbar|second-place/u);
});

test('an authored part without a page keeps its standalone template', async (t) => {
  const { folder, write, read } = await productOf(t, 'tischlerei');
  const dir = 'components/lose';
  const authored = '<div data-drawing="Eigen">Lose</div>';
  await write(`${dir}/lose.html`, '<p>Lose</p>');
  await write(`${dir}/lose.drawings.html`, authored);
  const part = { id: 'lose', pages: [] };
  assert.deepEqual(drawComponentsIn(folder, [part]), []);
  assert.doesNotMatch(await sourceOf(part.drawings[0]), /data-free-body/u);
  assert.equal(await read(`${dir}/drawings/eigen/eigen.html`), authored);
  assert.deepEqual(await readdir(join(folder, dir, 'drawings')), ['eigen']);
});
