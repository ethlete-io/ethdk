import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openPrototype } from './fixtures/prototype.mjs';
import { CLUB, copyOf, openProduct, roundShown, SHOP, writeRound } from './fixtures/split-canvas.mjs';

const CASES = [
  {
    name: 'a page with a column beside the content',
    files: SHOP,
    section: { id: 'regal', name: 'Regal' },
    element: { selector: '[studio-element-regal] h2', name: 'Frisch geröstet' },
    component: { selector: '[studio-component-sorte]', name: 'Nyeri', at: 0.5 },
    inside: { selector: '[studio-component-sorte] span', name: '17 Euro' },
  },
  {
    name: 'a page of full-width sections',
    files: CLUB,
    section: { id: 'verein', name: 'Verein' },
    element: { selector: '[studio-element-verein] p', name: 'Training am Dienstag um 18 Uhr' },
    component: { selector: '[studio-component-spiel]', name: 'Gegen Süd', at: 0.8 },
    inside: { selector: '[studio-component-spiel] b', name: 'Gegen Süd' },
  },
];

const inspecting = (app) => {
  const { page, canvas } = app;
  const mark = () =>
    canvas().evaluate(() => {
      const box = document.querySelector('[data-inspect-mark]')?.getBoundingClientRect().toJSON();
      const label = document.querySelector('[data-inspect-label]');

      return box && label
        ? { box, text: label.innerText, label: label.getBoundingClientRect().toJSON(), width: innerWidth }
        : null;
    });
  const placed = (frameId, { scale, x = 420, y = 60 }) =>
    page.evaluate(
      ({ frameId, scale, x, y }) => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        const frame = view.layout().frames.find(({ id }) => id === frameId);
        view.zoomBy(scale / view.scale());
        view.scale.set(scale);
        view.scrollStore.set({});
        view.tx.set(x - frame.x * scale);
        view.ty.set(y - frame.y * scale);
      },
      { frameId, scale, x, y },
    );
  const inFrame = (frameId, selector) => canvas().locator(`[data-frame-box="${frameId}"] ${selector}`).last();
  const move = async ({ x, y }) => {
    await page.mouse.move(x - 3, y);
    await page.mouse.move(x, y);
  };
  const inCanvas = (locator) =>
    locator.evaluate((element) => {
      const { left, top, right, bottom } = element.getBoundingClientRect();

      return { left, top, right, bottom, windowWidth: innerWidth, windowHeight: innerHeight };
    });
  const pointIn = async (locator, { across = 0.5, down = 0.5 } = {}) => {
    const spotOf = async () => {
      const { left, top, right, bottom, ...view } = await inCanvas(locator);

      return { x: left + (right - left) * across, y: top + (bottom - top) * down, ...view };
    };
    let spot = await spotOf();
    const isInView = spot.x > 40 && spot.x < spot.windowWidth - 40 && spot.y > 40 && spot.y < spot.windowHeight - 120;
    if (!isInView) {
      await page.evaluate(
        ({ x, y }) => {
          const view = window.ng.getComponent(document.querySelector('et-canvas'));
          view.tx.set(view.tx() + 400 - x);
          view.ty.set(view.ty() + 300 - y);
        },
        { x: spot.x, y: spot.y },
      );
      await waitFor(async () => {
        spot = await spotOf();

        return Math.abs(spot.x - 400) < 2 && Math.abs(spot.y - 300) < 2;
      }, 'the canvas shows the spot');
    }
    const frame = await page.locator('et-canvas iframe').boundingBox();

    return { x: frame.x + spot.x, y: frame.y + spot.y };
  };
  const shows = async (locator, name) => {
    let last;
    await waitFor(
      async () => {
        const [seen, at] = [await mark(), await inCanvas(locator)];
        const box = {
          left: Math.max(0, at.left),
          top: Math.max(0, at.top),
          right: Math.min(at.windowWidth, at.right),
          bottom: Math.min(at.windowHeight, at.bottom),
        };
        last = { seen, box, name };

        return (
          !!seen &&
          seen.text.startsWith(`${name} · `) &&
          ['left', 'top', 'right', 'bottom'].every((key) => Math.abs(seen.box[key] - box[key]) < 1.5)
        );
      },
      `the outline around ${name}`,
      10_000,
    ).catch(() => assert.fail(JSON.stringify(last)));
    const size = await locator.evaluate((element) => [element.offsetWidth, element.offsetHeight]);
    const drawn = last.seen.text.split(' · ').at(-1).split(' × ').map(Number);
    assert.ok(
      size.every((side, index) => Math.abs(side - drawn[index]) <= 1),
      `${last.seen.text} names the size on the page, ${size}`,
    );

    return last.seen;
  };
  const isGone = (why) => waitFor(async () => (await mark()) === null, `no outline ${why}`, 5_000);
  const staysAway = async (why) => {
    await page.waitForTimeout(400);
    assert.equal(await mark(), null, `no outline ${why}`);
  };

  return { mark, placed, inFrame, move, pointIn, shows, isGone, staysAway };
};

for (const { name, files, section, element, component, inside } of CASES) {
  test(`${name}: Ctrl and the pointer outline the innermost element`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, files);
    const { page, canvas, shot } = app;
    const { placed, inFrame, move, pointIn, shows, isGone, staysAway } = inspecting(app);
    const short = section.id;
    await canvas().locator('[data-frame-id="page:desktop"][data-ready]').waitFor({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1_500);
    const field = page.getByLabel('Nachricht an den Agent');

    for (const [device, scale] of [
      ['desktop', 0.5],
      ['desktop', 1],
      ['phone', 1],
    ]) {
      const frameId = `page:${device}`;
      await placed(frameId, { scale });
      await page.waitForTimeout(400);
      const at = (selector) => inFrame(frameId, selector);
      const hovered = [
        ['element', at(element.selector), element.name, {}],
        ['component', at(component.selector), component.name, { across: component.at, down: 0.5 }],
        ['inside', at(inside.selector), inside.name, {}],
        ['empty', at(`[data-section="${section.id}"]`), section.name, { across: 0.5, down: 0.02 }],
      ];
      await field.focus();
      await move(await pointIn(at(element.selector)));
      await staysAway('without Ctrl');
      await page.keyboard.down('Control');
      for (const [what, locator, label, spot] of hovered) {
        await move(await pointIn(locator, spot));
        await shows(locator, label);
        await shot(`${short}-${device}-${scale * 100}-${what}`);
      }
      await page.keyboard.up('Control');
      await isGone('after the release with the focus in Studio');
    }

    await placed('page:desktop', { scale: 0.5 });
    const target = inFrame('page:desktop', element.selector);
    await move(await pointIn(target));
    await page.keyboard.down('Control');
    await shows(target, element.name);
    await page.locator('nav[aria-label="Explorer"]').hover();
    await isGone('once the pointer leaves the canvas');
    await move(await pointIn(target));
    await shows(target, element.name);
    await page.keyboard.up('Control');
    await isGone('after the release');

    const canvasFocus = () => canvas().evaluate(() => document.hasFocus());
    await page.locator('et-canvas iframe').evaluate((frame) => frame.focus());
    assert.equal(await canvasFocus(), true, 'the canvas holds the focus');
    await page.keyboard.down('Control');
    await shows(target, element.name);
    assert.equal(await canvasFocus(), true, 'the canvas still holds the focus');
    await page.keyboard.up('Control');
    await isGone('after the release with the focus in the canvas');

    await field.focus();
    await page.keyboard.down('Control');
    await shows(target, element.name);
    const before = await target.boundingBox();
    await page.mouse.wheel(0, -120);
    await waitFor(async () => (await target.boundingBox()).width > before.width * 1.05, 'Ctrl and the wheel zoom');
    await page.keyboard.up('Control');
    await isGone('after the zoom');

    await page.getByRole('button', { name: 'Kommentar (C)' }).click();
    await page.keyboard.down('Control');
    await move(await pointIn(target));
    await staysAway('with the comment tool');
    await page.keyboard.up('Control');
    await page.getByRole('button', { name: 'Bewegen (V)' }).click();

    await move(await pointIn(target));
    await page.keyboard.down('Control');
    await shows(target, element.name);
    await page.mouse.down({ button: 'middle' });
    const from = await pointIn(target);
    await page.mouse.move(from.x + 40, from.y + 30, { steps: 4 });
    await staysAway('while the canvas is dragged');
    await page.mouse.up({ button: 'middle' });
    await page.keyboard.up('Control');

    await placed('page:desktop', { scale: 0.5 });
    await page.waitForTimeout(400);
    const drawn = await target.evaluate((element) => {
      const page = element.closest('[data-frame-box]');

      return [...page.querySelectorAll(element.localName)].indexOf(element);
    });
    const tag = await target.evaluate((element) => element.localName);
    const used = (await openPrototype({ page, canvas: canvas() })).locator(tag).nth(drawn);
    await used.scrollIntoViewIfNeeded();
    await page.keyboard.down('Control');
    await move(await pointIn(used));
    await staysAway('in the prototype');
    await page.keyboard.up('Control');
    assert.deepEqual(app.errors, []);
  });
}

test('Ctrl and the pointer outline an element of a draft', { timeout: 300_000 }, async (t) => {
  const app = await openProduct(t, SHOP);
  const { page } = app;
  const { placed, inFrame, move, pointIn, shows, isGone } = inspecting(app);
  const copy = copyOf(SHOP, 'regal');
  await writeRound(app.product, 'regal-round-1', {
    a: { ...copy, recommended: true },
    b: { files: { ...copy.files, html: `<h3>Andere Fassung</h3>${copy.files.html}` } },
  });
  await app.pick('Regal');
  await roundShown(app, { id: 'regal', alternatives: ['a', 'b'], devices: ['desktop'] });
  const frameId = 'section:regal:r1:b:desktop';
  await placed(frameId, { scale: 0.5 });
  await page.waitForTimeout(1_000);
  const heading = inFrame(frameId, '[studio-element-regal] h3');
  await page.keyboard.down('Control');
  await move(await pointIn(heading));
  await shows(heading, 'Andere Fassung');
  await page.keyboard.up('Control');
  await isGone('after the release');
});
