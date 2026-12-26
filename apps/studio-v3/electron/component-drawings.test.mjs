import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { isFreePageFile } from '../design-source-fence.mts';
import { drawComponentsIn, splitPartsIn } from './bausteine.mjs';
import { storeBase } from './sdk-base.mjs';
import { sdkCheckOf } from './sdk-rules.mjs';

const PRODUCTS = [
  {
    id: 'schild',
    source: "export class Schild { wort = input(''); }",
    html: '{{ wort() }}',
    drawing: (name) => `<div data-drawing="${name}"><b studio-component-schild wort="${name}"></b></div>`,
  },
  {
    id: 'messwert',
    source: 'export class Messwert { wert = input.required<number>(); }',
    html: '<i>{{ wert() }}</i>',
    drawing: (name) => `<p studio-component-messwert data-drawing="${name}" [wert]="4"></p>`,
  },
];

for (const { id, source, html, drawing } of PRODUCTS) {
  const productOf = async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-drawings-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const folder = join(root, 'produkt');
    const write = async (path, text) => {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), text);
    };
    await write(`components/${id}/${id}.html`, html);
    await write(`components/${id}/${id}.component.ts`, source);
    const read = () => {
      const html = `<section data-section="eins"><p studio-component-${id}></p></section>`;
      const { components } = splitPartsIn(folder, 'start', html);
      drawComponentsIn(folder, components);

      return components[0].drawings;
    };

    return { root, folder, write, read, dir: join(folder, 'components', id) };
  };

  test(`${id}: a drawing taken from the template leaves no file behind`, async (t) => {
    const { dir, write, read } = await productOf(t);
    const template = `components/${id}/${id}.drawings.html`;
    await write(template, ['Eins', 'Zwei', 'Drei'].map(drawing).join('\n'));
    assert.deepEqual(
      read().map(({ name, error }) => [name, error]),
      [
        ['Eins', undefined],
        ['Zwei', undefined],
        ['Drei', undefined],
      ],
    );
    await write(template, ['Eins', 'Drei'].map(drawing).join('\n'));
    assert.deepEqual(
      read().map(({ name }) => name),
      ['Eins', 'Drei'],
    );
    assert.deepEqual((await readdir(join(dir, 'drawings'))).sort(), ['drei', 'eins']);
    assert.equal(await readFile(join(dir, 'drawings/drei/drei.html'), 'utf8'), drawing('Drei'));
    await rm(join(dir, `${id}.drawings.html`));
    assert.equal(read(), undefined);
    assert.equal((await readdir(dir)).includes('drawings'), false);
  });

  test(`${id}: Studio takes away only the drawings it wrote itself`, async (t) => {
    const { dir, write, read } = await productOf(t);
    const template = `components/${id}/${id}.drawings.html`;
    const foreign = {
      'notiz.md': 'eine Notiz',
      'vorlage/bild.svg': '<svg></svg>',
      'zwei/skizze.txt': 'eine Skizze',
      'eins/eins.css': 'b { color: red; }',
    };
    const foreignNow = async () =>
      Object.fromEntries(
        await Promise.all(
          Object.keys(foreign).map(async (path) => [
            path,
            await readFile(join(dir, 'drawings', path), 'utf8').catch(() => null),
          ]),
        ),
      );
    for (const [path, text] of Object.entries(foreign)) await write(`components/${id}/drawings/${path}`, text);
    read();
    assert.deepEqual(await foreignNow(), foreign, 'without a drawings file');
    await write(template, ['Eins', 'Zwei', 'Drei'].map(drawing).join('\n'));
    read();
    await write(template, drawing('Eins'));
    assert.deepEqual(
      read().map(({ name }) => name),
      ['Eins'],
    );
    assert.deepEqual(await foreignNow(), foreign, 'beside a drawing that goes');
    assert.deepEqual(await readdir(join(dir, 'drawings/zwei')), ['skizze.txt']);
    assert.equal((await readdir(join(dir, 'drawings'))).includes('drei'), false);
    await rm(join(dir, `${id}.drawings.html`));
    assert.equal(read(), undefined);
    assert.deepEqual(await foreignNow(), foreign, 'once the drawings file is gone');
    assert.deepEqual(await readdir(join(dir, 'drawings/eins')), ['eins.css']);
  });

  test(`${id}: a drawing that comes or goes leaves the files of the others as they are`, async (t) => {
    const { dir, write, read } = await productOf(t);
    const names = ['Über 3 Zeilen', 'Zwei', 'Zwei', '日本', '中国', '!!'];
    const shown = async (list) => {
      await write(`components/${id}/${id}.drawings.html`, list.map(drawing).join('\n'));

      return read().map((one) => one.id);
    };
    const ids = await shown(names);
    assert.deepEqual(ids, ['ueber-3-zeilen', 'zwei', 'zwei-2', '65e5-672c', '4e2d-56fd', 'drawing']);
    assert.deepEqual((await readdir(join(dir, 'drawings'))).sort(), ids.toSorted());
    const stampsOf = () =>
      Promise.all(
        ids.slice(1).flatMap((one) =>
          ['html', 'component.ts'].map(async (ending) => {
            const { ino, mtimeNs } = await stat(join(dir, 'drawings', one, `${one}.${ending}`), { bigint: true });

            return `${ino}:${mtimeNs}`;
          }),
        ),
      );
    const before = await stampsOf();
    assert.deepEqual(await shown(names.slice(1)), ids.slice(1));
    assert.deepEqual(await stampsOf(), before);
    assert.deepEqual(await shown(names), ids);
    assert.deepEqual(await stampsOf(), before);
  });

  test(`${id}: a drawing read again keeps its class file as it is`, async (t) => {
    const { dir, write, read } = await productOf(t);
    await write(`components/${id}/${id}.drawings.html`, drawing('Eins'));
    read();
    const source = await readFile(join(dir, 'drawings/eins/eins.component.ts'), 'utf8');
    assert.match(source, new RegExp(`from '\\.\\./\\.\\./${id}\\.component'`, 'u'));
    read();
    assert.equal(await readFile(join(dir, 'drawings/eins/eins.component.ts'), 'utf8'), source);
  });

  test(`${id}: the code check names a drawing by the file the agent wrote, and its markup counts as the design's own`, async (t) => {
    const { root, folder, dir, write, read } = await productOf(t);
    await storeBase(root, 'produkt', 'sdk');
    await write(
      `components/${id}/${id}.drawings.html`,
      `${drawing('Eins')}<div data-drawing="Bunt" style="color: rgb(var(--et-surface-text))"></div>`,
    );
    read();
    const found = JSON.stringify(await sdkCheckOf({ root, productId: 'produkt', folder }));
    assert.match(found, new RegExp(`${id}\\.drawings\\.html`, 'u'));
    assert.doesNotMatch(found, /drawings\/bunt\//u);
    assert.equal(
      isFreePageFile(join('/projekt/.ethlete/design/produkt/components', id, 'drawings/eins/eins.html')),
      true,
    );
    assert.equal(isFreePageFile(join(dir, 'drawings/eins/eins.component.ts')), false);
  });
}
