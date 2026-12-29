import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const PAGE = 'pages/start/page.html';
const FRAME = '[data-frame-box="page:desktop"]';
/** Longer than a change needs from the disk to the page. */
const HELD_MS = 4000;

const sourceOf = (id) => `elements/${id}/${id}.component.ts`;
const templateOf = (id) => `elements/${id}/${id}.html`;

/** `files` with a class value and a template text in both parts that a later change can replace. */
const withStands = (files, parts) => ({
  ...files,
  ...Object.fromEntries(
    parts.flatMap((id) => {
      const source = files[sourceOf(id)] ?? `export class ${id[0].toUpperCase()}${id.slice(1)} {}`;

      return [
        [sourceOf(id), source.replace(/\{/u, "{ protected readonly stand = 'Klasse 0';")],
        [templateOf(id), `${files[templateOf(id)]}<em>{{ stand }}</em><small>Vorlage 0</small>`],
      ];
    }),
  ),
});

const PRODUCTS = [
  {
    name: 'shop',
    files: withStands(SHOP, ['filter', 'regal']),
    dragged: 'filter',
    other: 'regal',
    label: 'Filter',
    component: 'Sorte',
  },
  {
    name: 'club',
    files: withStands(CLUB, ['spieltag', 'verein']),
    dragged: 'verein',
    other: 'spieltag',
    label: 'Verein',
    component: 'Spiel',
  },
];

/** Notes the held piece and counts per frame each new element of the section `key`. */
const watchPiece = ({ key, frame }) => {
  const wanted = `[data-section="${key}"]`;
  const seen = new WeakSet(document.querySelectorAll(wanted));
  window.heldPiece = document.querySelector(`${frame} ${wanted}`);
  window.pieceMounts = {};
  window.mountWatch?.disconnect();
  window.mountWatch = new MutationObserver((changes) => {
    for (const added of changes.flatMap(({ addedNodes }) => [...addedNodes])) {
      if (added.nodeType !== Node.ELEMENT_NODE) continue;
      for (const one of [added, ...added.querySelectorAll(wanted)]) {
        const box = one.matches(wanted) && !seen.has(one) && one.closest('[data-frame-box]')?.dataset.frameBox;
        if (!box) continue;
        seen.add(one);
        window.pieceMounts[box] = (window.pieceMounts[box] ?? 0) + 1;
      }
    }
  });
  window.mountWatch.observe(document.body, { childList: true, subtree: true });
};

for (const { name, files, dragged, other, label, component } of PRODUCTS)
  test(`${name}: a change during a drag waits for its end`, { timeout: 500_000 }, async (t) => {
    const { page, canvas, product, shot } = await openProduct(t, files);
    const read = (file) => readFile(join(product, file), 'utf8');
    const edit = async (file, from, to) => {
      const text = await read(file);
      assert.match(text, from, file);
      await writeFile(join(product, file), text.replace(from, to));
    };
    const rowOf = (row) =>
      page
        .locator('nav[aria-label="Explorer"] .et-tree-node-label')
        .filter({ has: page.locator(`[title="${row}"]`) })
        .first();
    const sectionOf = (key) => canvas().locator(`${FRAME} [data-section="${key}"]`).first();
    const textsOf = (key, tag) =>
      canvas()
        .locator(`[data-frame-box] [data-section="${key}"] > ${tag}`)
        .evaluateAll((all) => all.map((one) => one.textContent));
    const shows = (key, tag, text) =>
      waitFor(
        async () => {
          const texts = await textsOf(key, tag);

          return texts.length >= 2 && texts.every((one) => one === text);
        },
        `every frame shows ${text} in ${key}`,
        30_000,
      );
    const orderOf = (text) =>
      [dragged, other].sort((a, b) => text.indexOf(`data-section="${a}"`) - text.indexOf(`data-section="${b}"`));
    const shownOrder = async () =>
      (
        await canvas()
          .locator(`${FRAME} [data-section]`)
          .evaluateAll((all) => all.map((one) => one.dataset.section))
      ).filter((key) => key === dragged || key === other);
    const showsOrder = (wanted) =>
      waitFor(async () => (await shownOrder()).join() === wanted.join(), `the page shows ${wanted}`, 30_000);
    const heldNow = () =>
      canvas().evaluate(() => ({
        isConnected: window.heldPiece.isConnected,
        isLifted: getComputedStyle(window.heldPiece).viewTransitionName === 'studio-lifted',
        mounts: window.pieceMounts,
      }));

    const pull = async (what, { change, end, changePressed = () => undefined }) => {
      await page.waitForTimeout(2500);
      const [first] = await shownOrder();
      const from = await sectionOf(dragged).boundingBox();
      const to = await sectionOf(other).boundingBox();
      const beyond = first === dragged ? 0.3 : -0.3;
      await canvas().evaluate(watchPiece, { key: dragged, frame: FRAME });
      await page.mouse.move(from.x + from.width / 2, from.y + 20);
      await page.mouse.down();
      await changePressed();
      await page.mouse.move(to.x + to.width * (0.5 + beyond), to.y + to.height * (0.5 + beyond), { steps: 15 });
      await page.waitForTimeout(500);
      assert.equal((await heldNow()).isLifted, true, `${what}: the drag began`);
      await change();
      await page.waitForTimeout(HELD_MS);
      await shot(`drag-hold-${name}-${what}`);
      assert.deepEqual(await heldNow(), { isConnected: true, isLifted: true, mounts: {} }, what);
      await end();
    };
    const drop = () => page.mouse.up();
    const cancel = async () => {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      await page.mouse.up();
    };
    const comeBackUnpressed = () =>
      canvas().evaluate(() =>
        document.body.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, buttons: 0 })),
      );
    const mountsNow = () => canvas().evaluate(() => Object.values(window.pieceMounts));

    await waitFor(async () => (await textsOf(dragged, 'em')).length >= 2, 'the page is drawn', 90_000);
    await page.waitForTimeout(3000);
    await page
      .locator('et-tree[aria-label="Aufbau"] .et-tree-node-label')
      .filter({ has: page.locator(`[title="${label}"]`) })
      .first()
      .click();
    const start = orderOf(await read(PAGE));
    const swapped = start.toReversed();

    await t.test('the class of another part, then a drop', async () => {
      await pull('other-class-drop', {
        change: () => edit(sourceOf(other), /Klasse \d/u, 'Klasse 1'),
        end: drop,
      });
      await waitFor(async () => orderOf(await read(PAGE)).join() === swapped.join(), 'the drop is written');
      await shows(other, 'em', 'Klasse 1');
      await showsOrder(swapped);
    });

    await t.test('the class of the dragged part twice, then Escape', async () => {
      await pull('own-class-cancel', {
        change: async () => {
          await edit(sourceOf(dragged), /Klasse \d/u, 'Klasse 2');
          await page.waitForTimeout(1500);
          await edit(sourceOf(dragged), /Klasse \d/u, 'Klasse 3');
        },
        end: cancel,
      });
      await shows(dragged, 'em', 'Klasse 3');
      await showsOrder(swapped);
      assert.deepEqual(orderOf(await read(PAGE)), swapped);
      await page.waitForTimeout(2000);
      assert.deepEqual([...new Set(await mountsNow())], [1], 'each frame mounts once');
    });

    await t.test('the template of the dragged part, then a drop', async () => {
      await pull('own-template-drop', {
        change: () => edit(templateOf(dragged), /Vorlage \d/u, 'Vorlage 1'),
        end: drop,
      });
      await waitFor(async () => orderOf(await read(PAGE)).join() === start.join(), 'the drop is written');
      await shows(dragged, 'small', 'Vorlage 1');
      await showsOrder(start);
    });

    await t.test('the template of another part, then the pointer is lost', async () => {
      await pull('other-template-lost', {
        change: () => edit(templateOf(other), /Vorlage \d/u, 'Vorlage 2'),
        end: async () => {
          await canvas().evaluate(() => window.dispatchEvent(new Event('blur')));
          await page.waitForTimeout(300);
          await page.mouse.up();
        },
      });
      await shows(other, 'small', 'Vorlage 2');
      await showsOrder(start);
      assert.deepEqual(orderOf(await read(PAGE)), start);
    });

    await t.test('the class of the dragged part between the press and the first move', async () => {
      await pull('own-class-pressed', {
        changePressed: async () => {
          await edit(sourceOf(dragged), /Klasse \d/u, 'Klasse 6');
          await page.waitForTimeout(HELD_MS);
          const pressed = await heldNow();
          if (!pressed.isConnected) await page.mouse.up();
          assert.deepEqual(pressed, { isConnected: true, isLifted: false, mounts: {} });
        },
        change: () => undefined,
        end: cancel,
      });
      await shows(dragged, 'em', 'Klasse 6');
      await showsOrder(start);
    });

    for (const [what, stand, end] of [
      ['a press without a move', 7, () => page.mouse.up()],
      ['a press whose release is lost', 8, comeBackUnpressed],
    ])
      await t.test(what, async () => {
        await page.waitForTimeout(2500);
        const from = await sectionOf(dragged).boundingBox();
        await canvas().evaluate(watchPiece, { key: dragged, frame: FRAME });
        await page.mouse.move(from.x + from.width / 2, from.y + 20);
        await page.mouse.down();
        await edit(sourceOf(dragged), /Klasse \d/u, `Klasse ${stand}`);
        await page.waitForTimeout(HELD_MS);
        const early = await mountsNow();
        await end();
        await shows(dragged, 'em', `Klasse ${stand}`);
        await page.mouse.up();
        assert.deepEqual(early, []);
      });

    await t.test('the page itself, then a drop', async () => {
      let changed = '';
      await pull('page-drop', {
        change: async () => {
          await edit(PAGE, /$/u, '\n<p data-late>Neu</p>');
          changed = await read(PAGE);
        },
        end: drop,
      });
      await waitFor(
        async () => (await canvas().locator(`${FRAME} [data-late]`).count()) === 1,
        'the page shows its change',
        30_000,
      );
      await showsOrder(start);
      assert.equal(await read(PAGE), changed);
    });

    await t.test('the class of the dragged part, then the page is left', async () => {
      await pull('own-class-left', {
        change: () => edit(sourceOf(dragged), /Klasse \d/u, 'Klasse 4'),
        end: async () => {
          await rowOf(component).dispatchEvent('click');
          await waitFor(async () => !(await heldNow()).isLifted, 'leaving the page ends the drag', 30_000);
          await page.mouse.up();
        },
      });
      await pageRowIn(page, 'Startseite').first().click();
      await shows(dragged, 'em', 'Klasse 4');
      await edit(sourceOf(other), /Klasse \d/u, 'Klasse 5');
      await shows(other, 'em', 'Klasse 5');
      await showsOrder(start);
    });
  });
