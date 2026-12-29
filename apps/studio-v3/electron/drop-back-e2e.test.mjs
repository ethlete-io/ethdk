import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { chooseProduct, CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const PAGE = 'pages/start/page.html';
const SHOWN = '[data-frame-box="page:desktop"]';

const sourceOf = (id) => `elements/${id}/${id}.component.ts`;

const withStand = (files, id) => {
  const source = files[sourceOf(id)] ?? `export class ${id[0].toUpperCase()}${id.slice(1)} {}`;

  return {
    ...files,
    [sourceOf(id)]: source.replace(/\{/u, "{ protected readonly stand = 'Klasse 0';"),
    [`elements/${id}/${id}.html`]: `${files[`elements/${id}/${id}.html`]}<em>{{ stand }}</em>`,
  };
};

const PRODUCTS = [
  {
    name: 'shop',
    files: withStand(SHOP, 'regal'),
    dragged: 'filter',
    other: 'regal',
    label: 'Filter',
    component: 'Sorte',
  },
  {
    name: 'club',
    files: withStand(CLUB, 'spieltag'),
    dragged: 'verein',
    other: 'spieltag',
    label: 'Verein',
    component: 'Spiel',
  },
];

const watchOrders = (keys) => {
  const run = (window.orderRun = {});
  window.shownOrders = {};
  const look = () => {
    if (window.orderRun !== run) return;
    for (const box of document.querySelectorAll('[data-frame-box]')) {
      const order = [...box.querySelectorAll(keys.map((key) => `[data-section="${key}"]`).join())]
        .filter((one) => one.checkVisibility({ opacityProperty: true }))
        .map((one) => one.dataset.section)
        .join();
      const orders = (window.shownOrders[box.dataset.frameBox] ??= []);
      if (order && orders.at(-1) !== order) orders.push(order);
    }
    requestAnimationFrame(look);
  };
  look();
};

const holdMessages = (kind) => {
  const send = MessagePort.prototype.postMessage;
  const held = (window.heldMessages = []);
  let port = null;
  let hear = null;
  const holdAnswersOf = (from) => {
    port = from;
    hear ??= port.onmessage;
    port.onmessage = (event) =>
      event.data?.kind === 'piece-answer' ? held.push(() => hear.call(port, event)) : hear.call(port, event);
  };
  MessagePort.prototype.postMessage = function (...args) {
    if (args[0]?.input?.type !== 'piece-drop') return send.apply(this, args);
    if (kind === 'drop') return held.push(() => send.apply(this, args));
    holdAnswersOf(this);
    send.apply(this, args);
  };
  window.passHeld = () => {
    MessagePort.prototype.postMessage = send;
    if (port) port.onmessage = hear;
    for (const pass of held) pass();
  };
  window.loseHeld = () => {
    MessagePort.prototype.postMessage = send;
  };
};

const reconnect = () =>
  new Promise((resolve) => {
    const document = 'forged-document-1';
    const listener = ({ data, ports: [port] }) => {
      if (!port || data?.document !== document) return;
      window.removeEventListener('message', listener);
      port.addEventListener('close', () => resolve());
      port.start();
      port.postMessage({ kind: 'ready', document });
    };
    window.addEventListener('message', listener);
    window.parent.postMessage({ studioCanvas: 'hello', document }, location.ancestorOrigins[0]);
  });

const withSecondProduct = async (design) => {
  await cp(join(design, 'produkt-a'), join(design, 'produkt-b'), { recursive: true });
  await writeFile(join(design, 'produkt-b', 'product.json'), JSON.stringify({ name: 'Produkt B' }));
  const config = JSON.parse(await readFile(join(design, 'config.json'), 'utf8'));
  config.products['produkt-b'] = config.products['produkt-a'];
  await writeFile(join(design, 'config.json'), JSON.stringify(config));
};

for (const { name, files, dragged, other, label, component } of PRODUCTS)
  test(`${name}: a dropped piece never jumps back`, { timeout: 600_000 }, async (t) => {
    const { page, canvas, product } = await openProduct(t, files, {
      prepare: withSecondProduct,
    });
    const read = (file) => readFile(join(product, file), 'utf8');
    const keys = [dragged, other];
    const orderOf = (text) =>
      keys.toSorted((a, b) => text.indexOf(`data-section="${a}"`) - text.indexOf(`data-section="${b}"`)).join();
    const written = async () => orderOf(await read(PAGE));
    const seen = () => canvas().evaluate(() => window.shownOrders);
    const texts = () =>
      canvas()
        .locator(`[data-frame-box] [data-section="${other}"] > em`)
        .evaluateAll((all) => all.map((one) => one.textContent));
    const shows = (text) =>
      waitFor(
        async () => {
          const all = await texts();

          return all.length >= 2 && all.every((one) => one === text);
        },
        `every frame shows ${text}`,
        90_000,
      );
    const changeOther = async (stand) =>
      writeFile(join(product, sourceOf(other)), (await read(sourceOf(other))).replace(/Klasse \d/u, `Klasse ${stand}`));
    const pull = async () => {
      const [first] = (await written()).split(',');
      const [from, to] = await Promise.all(
        keys.map((key) => canvas().locator(`${SHOWN} [data-section="${key}"]`).first().boundingBox()),
      );
      const beyond = first === dragged ? 0.3 : -0.3;
      await page.mouse.move(from.x + from.width / 2, from.y + 20);
      await page.mouse.down();
      await page.mouse.move(to.x + to.width * (0.5 + beyond), to.y + to.height * (0.5 + beyond), { steps: 15 });
      await page.waitForTimeout(500);
    };
    await shows('Klasse 0');
    await page.waitForTimeout(3000);
    const ordersNow = async () => {
      const now = await written();

      return [now, now.split(',').toReversed().join()];
    };

    const markDragged = () =>
      page
        .locator('et-tree[aria-label="Aufbau"] .et-tree-node-label')
        .filter({ has: page.locator(`[title="${label}"]`) })
        .first()
        .click();
    const pass = () => canvas().evaluate(() => window.passHeld());
    const dropHeld = async (kind, stand) => {
      await page.waitForTimeout(2500);
      const orders = await ordersNow();
      await canvas().evaluate(holdMessages, kind);
      await pull();
      await changeOther(stand);
      await page.waitForTimeout(3000);
      await page.mouse.up();
      await waitFor(() => canvas().evaluate(() => window.heldMessages.length), `the ${kind} is held`);

      return orders;
    };

    await markDragged();
    await page.waitForTimeout(1000);

    await t.test('a change held during the drag, with a slow write', async () => {
      const [start, swapped] = await dropHeld('drop', 1);
      await page.waitForTimeout(300);
      await canvas().evaluate(watchOrders, keys);
      await page.waitForTimeout(4000);
      const early = await texts();
      await pass();
      await waitFor(async () => (await written()) === swapped, 'the drop is written');
      await shows('Klasse 1');
      await page.waitForTimeout(2000);
      const orders = await seen();
      t.diagnostic(JSON.stringify({ early, orders }));
      assert.deepEqual(orders['page:desktop'], [swapped], 'the dragged frame');
      for (const [frame, shown] of Object.entries(orders))
        assert.ok([swapped, `${start}|${swapped}`].includes(shown.join('|')), `${frame}: ${shown.join(' | ')}`);
    });

    await t.test('an undo right after the drop', async () => {
      const [start, swapped] = await ordersNow();
      await page.waitForTimeout(2500);
      await pull();
      await page.mouse.up();
      await waitFor(async () => (await written()) === swapped, 'the drop is written');
      await canvas().evaluate(watchOrders, keys);
      await page.keyboard.press('Control+z');
      await waitFor(async () => (await written()) === start, 'the undo is written');
      await page.waitForTimeout(8000);
      const orders = await seen();
      t.diagnostic(JSON.stringify({ start, orders }));
      for (const [frame, shown] of Object.entries(orders))
        assert.ok(`${start}|${swapped}|${start}`.endsWith(shown.join('|')), `${frame}: ${shown.join(' | ')}`);
    });

    await t.test('a second pull before the first drop is answered', async () => {
      await dropHeld('drop', 2);
      await pull();
      await page.mouse.up();
      await page.waitForTimeout(1500);
      assert.ok(!(await texts()).includes('Klasse 2'), 'the change waits for the answer');
      await pass();
      await shows('Klasse 2');
    });

    await t.test('a drop whose write fails', async () => {
      const [start] = await dropHeld('drop', 3);
      await rename(join(product, PAGE), join(product, `${PAGE}.weg`));
      await pass();
      await page.waitForTimeout(2000);
      await rename(join(product, `${PAGE}.weg`), join(product, PAGE));
      await shows('Klasse 3');
      assert.equal(await written(), start);
    });

    await t.test('a drop Studio cannot read', async () => {
      const [start] = await ordersNow();
      await page.waitForTimeout(2500);
      await canvas().evaluate(() => {
        const send = MessagePort.prototype.postMessage;
        MessagePort.prototype.postMessage = function (message, ...rest) {
          const isDrop = message?.input?.type === 'piece-drop';
          if (isDrop) MessagePort.prototype.postMessage = send;
          send.call(
            this,
            isDrop ? { ...message, input: { ...message.input, text: 'x'.repeat(501) } } : message,
            ...rest,
          );
        };
      });
      await pull();
      await changeOther(4);
      await page.waitForTimeout(1500);
      await page.mouse.up();
      await shows('Klasse 4');
      assert.equal(await written(), start);
    });

    await t.test('the canvas connects anew before the answer', async () => {
      await dropHeld('drop', 5);
      await canvas().evaluate(() => window.loseHeld());
      await canvas().evaluate(reconnect);
      await shows('Klasse 5');
    });

    for (const [what, stand, leave, comeBack] of [
      [
        'page',
        6,
        () =>
          page
            .locator('nav[aria-label="Explorer"] .et-tree-node-label')
            .filter({ has: page.locator(`[title="${component}"]`) })
            .first()
            .dispatchEvent('click'),
        () => pageRowIn(page, 'Startseite').first().click(),
      ],
      ['product', 7, () => chooseProduct(page, /Produkt B/u), () => chooseProduct(page, /Produkt A/u)],
    ])
      await t.test(`the ${what} is left before the answer`, async () => {
        const [, swapped] = await dropHeld('answer', stand);
        assert.equal(await written(), swapped);
        await leave();
        await page.waitForTimeout(2000);
        await pass();
        await comeBack();
        await shows(`Klasse ${stand}`);
        await markDragged();
      });
  });
