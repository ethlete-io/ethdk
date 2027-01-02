import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct, SHOP } from './fixtures/split-canvas.mjs';

const PAGE = 'pages/start/page.component.ts';

/** Notes what each painted picture of a frame shows: its error, or whether it stands empty. */
const record = (box) =>
  box.evaluate((node) => {
    const seen = [];
    let isOn = true;
    const step = () => {
      if (!isOn) return;
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        const shown =
          node.querySelector('[data-design-error]')?.textContent ?? (node.innerText.trim() ? 'page' : 'empty');
        if (shown !== seen.at(-1)) seen.push(shown);
      };
      channel.port2.postMessage(null);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    window.stopRecord = () => {
      isOn = false;

      return seen;
    };
  });

const files = SHOP;

test('a page stays drawn while its code is written anew', { timeout: 300_000 }, async (t) => {
  const { page, product, canvas, shot } = await openProduct(t, files);
  const box = canvas().locator('[data-frame-box="page:phone"]');
  await waitFor(() => box.locator('[data-ready]').count(), 'the page', 90_000);
  await page.waitForTimeout(2500);
  const write = (path, text) => writeFile(join(product, path), text);
  const pageCode = (mark) => files[PAGE].replace('Frisch geröstet', mark);
  const [elementCode, componentCode] = ['elements/regal/regal.component.ts', 'components/sorte/sorte.component.ts'];
  const withMember = (path) => files[path].replace(/ \}$/u, " protected readonly neu = 'neu'; }");
  const change = async (key, writes, mark) => {
    await record(box);
    for (const [path, text] of writes) await write(path, text);
    if (mark) await waitFor(() => box.evaluate((node, text) => node.innerText.includes(text), mark), key, 60_000);
    await page.waitForTimeout(2500);
    const seen = await canvas().evaluate(() => window.stopRecord());
    await shot(`code-shop-${key}`);

    return seen;
  };
  const pictures = {
    page: await change('page', [[PAGE, pageCode('Eins')]], 'Eins'),
    element: await change('element', [[elementCode, withMember(elementCode)]]),
    component: await change('component', [[componentCode, withMember(componentCode)]]),
    all: await change(
      'all',
      [
        [componentCode, files[componentCode]],
        [PAGE, pageCode('Zwei')],
        [elementCode, files[elementCode]],
      ],
      'Zwei',
    ),
  };
  assert.deepEqual(pictures, { page: ['page'], element: ['page'], component: ['page'], all: ['page'] });

  assert.deepEqual(
    await change('emptied', [[PAGE, '']]),
    ['page'],
    'a page whose class file is empty keeps its last picture',
  );
  assert.equal(await readFile(join(product, PAGE), 'utf8'), '', 'Studio writes nothing into the emptied file');
  assert.ok(await box.locator('[data-ready]').count(), 'no frame waits for an emptied file');
  assert.deepEqual(await change('filled', [[PAGE, pageCode('Vier')]], 'Vier'), ['page']);
  for (const [name, path] of [
    ['element', elementCode],
    ['component', componentCode],
  ]) {
    assert.deepEqual(await change(`${name}-emptied`, [[path, '']]), ['page'], `an empty ${name} class`);
    assert.equal(await readFile(join(product, path), 'utf8'), '', `Studio writes nothing into the ${name} class`);
    assert.deepEqual(await change(`${name}-filled`, [[path, withMember(path)]]), ['page'], `a filled ${name} class`);
  }

  const headless = await change('no-head', [[PAGE, 'export class Offen']]);
  assert.match(
    headless.at(-1),
    /Studio kann diese Seite nicht aufbauen/u,
    'a class Studio never completes is an error',
  );
  assert.deepEqual((await change('closed', [[PAGE, pageCode('Sechs')]], 'Sechs')).at(-1), 'page');

  const broken = await change('nothing', [[PAGE, 'export const nichts = 1;\n']]);
  assert.match(broken.at(-1), /Studio kann diese Seite nicht aufbauen/u);
  assert.deepEqual((await change('again', [[PAGE, pageCode('Drei')]], 'Drei')).at(-1), 'page');
});
