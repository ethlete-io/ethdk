import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { partFrameOf } from '../src/app/canvas-layout.ts';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const part = (id, text) => `<studio-part ref="${id}">${text}</studio-part>`;
const STATES = ['default', 'hover', 'focus', 'disabled'];

const PRODUCTS = [
  {
    name: 'shop',
    source: SHOP,
    file: 'elements/filter/filter.html',
    id: 'filtern',
    text: 'Filtern',
    edited: 'Auswahl',
    appearance: { variant: 'filled' },
  },
  {
    name: 'club',
    source: CLUB,
    file: 'elements/spieltag/spieltag.html',
    id: 'karten',
    text: 'Karten kaufen',
    edited: 'Zum Verkauf',
    appearance: { variant: 'outline' },
  },
];

const boxOf = (state) => `[data-frame-box="teil-${state}:desktop"]`;

for (const { name, source, file, id, text, edited, appearance } of PRODUCTS) {
  test(`a part in the canvas shows its hover, focus and disabled state (${name})`, { timeout: 280_000 }, async (t) => {
    const html = `${source[file]}<div style="display: grid; gap: 12px; justify-items: start">${part('davor', 'Davor')}${part(id, text)}${part(id, text)}</div>`;
    const { page, product, canvas, errors } = await openProduct(t, {
      ...source,
      [file]: html,
      'parts.json': JSON.stringify({
        parts: {
          [id]: { name: text, kind: 'button', appearance },
          davor: { name: 'Davor', kind: 'button', appearance },
        },
        settledAt: {},
      }),
    });
    await page.addStyleTag({
      content: 'et-canvas * { visibility: hidden !important; } et-canvas iframe { visibility: visible !important; }',
    });

    const partsShown = (label) =>
      waitFor(
        () =>
          canvas().evaluate(
            ({ states, id, label }) =>
              states.every((state) => {
                const button = document.querySelector(
                  `[data-frame-box="teil-${state}:desktop"] [data-ready] [data-studio-part-ground] > [data-part-id="${id}"][et-button]:not([data-studio-part-ground], [data-studio-part-beside])`,
                );

                return button?.textContent.trim() === label && button.matches('[disabled]') === (state === 'disabled');
              }),
            { states: STATES, id, label },
          ),
        `every cell shows the part "${label}"`,
      );
    const drawCells = async (label) => {
      await waitFor(
        () => canvas().evaluate(() => !!document.querySelector('[data-frame-id="page:desktop"][data-ready]')),
        'the page',
      );
      const base = await canvas().evaluate(() => {
        const frames = window.ng.getComponent(document.querySelector('et-canvas-frames'));
        const { setContent } = frames.bridge;
        window.__sizes = {};
        window.__draw = (drawn) => setContent({ ...frames.content(), frames: drawn });
        frames.bridge.setContent = () => undefined;
        frames.bridge.setView = () => undefined;
        frames.bridge.onMeasure(({ partSizes }) => Object.assign(window.__sizes, partSizes));
        document.querySelector('[data-canvas-hit-surface]').previousElementSibling.style.transform = 'none';

        return { ...frames.content().frames[0], parts: frames.content().parts };
      });
      let partSizes = {};
      await waitFor(async () => {
        const frames = STATES.map((state, index) => ({
          ...partFrameOf({ option: base, partId: id, id: `teil-${state}`, x: 20, y: 20 + index * 120, partSizes }),
          ...(state === 'default' ? {} : { state }),
        }));
        await canvas().evaluate((drawn) => window.__draw(drawn), frames);
        const next = await canvas().evaluate(() => window.__sizes);
        const settled = JSON.stringify(next) === JSON.stringify(partSizes) && frames.every((frame) => frame.w > 32);
        partSizes = { ...next };
        await page.waitForTimeout(300);

        return settled;
      }, 'every cell measured');
      await partsShown(label);
    };

    const shownIn = (state) =>
      canvas()
        .locator(`${boxOf(state)} [data-part-id="${id}"]:not([data-studio-part-beside])`)
        .first();
    const lookOf = (state) =>
      shownIn(state).evaluate((button) => {
        const readOf = (element, pseudo) => {
          const style = getComputedStyle(element, pseudo);

          return Object.fromEntries(
            [...style].filter((key) => !key.startsWith('--')).map((key) => [key, style.getPropertyValue(key)]),
          );
        };

        return [
          readOf(button),
          readOf(button, '::before'),
          readOf(button, '::after'),
          ...[...button.querySelectorAll('*')].map((inner) => readOf(inner)),
        ];
      });
    const settledLookOf = async (state) => {
      await page.waitForTimeout(100);
      await waitFor(
        () => canvas().evaluate(() => document.getAnimations().every(({ playState }) => playState !== 'running')),
        'the transitions end',
        10_000,
      );

      return lookOf(state);
    };
    const stateSelectorsHit = (pseudo) =>
      canvas().evaluate(
        (selector) =>
          [...document.querySelectorAll('[et-button]')]
            .filter((button) => button.matches(selector))
            .map((button) => [button.closest('[data-frame-box]').dataset.frameBox, button.textContent.trim()]),
        pseudo,
      );
    const leave = async () => {
      const { x, y } = await canvas().locator(boxOf('disabled')).boundingBox();
      await page.mouse.move(x + 5, y + 110);
      await waitFor(async () => !(await stateSelectorsHit(':hover')).length, 'the mouse left the buttons', 10_000);
    };
    const force = () => page.evaluate(() => window.studioV3.forceBoardStates());
    const assertForced = async (label) => {
      assert.deepEqual(await stateSelectorsHit(':hover'), [['teil-hover:desktop', label]]);
      assert.deepEqual(await stateSelectorsHit(':focus-visible'), [['teil-focus:desktop', label]]);
      assert.deepEqual(await stateSelectorsHit('[disabled]'), [['teil-disabled:desktop', label]]);
    };
    const shot = async (step) => {
      if (!shotDir) return;
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({
        path: join(shotDir, `${name}-${step}.png`),
        clip: { x: 0, y: 0, width: 900, height: 600 },
      });
    };

    await drawCells(text);
    await leave();
    const rest = await settledLookOf('default');
    await shownIn('default').hover();
    assert.deepEqual(await stateSelectorsHit(':hover'), [['teil-default:desktop', text]], 'the real mouse hovers');
    const hovered = await settledLookOf('default');
    assert.notDeepEqual(hovered, rest, 'a real hover changes the look');
    await leave();
    assert.deepEqual(await settledLookOf('default'), rest);
    const pageFocus = await shownIn('default').evaluate((button) => {
      button.focus({ focusVisible: true });

      return button.matches(':focus-visible');
    });
    assert.ok(pageFocus, 'the comparison button has the focus');
    const focused = await settledLookOf('default');
    await shownIn('default').evaluate((button) => button.blur());

    await force();
    await assertForced(text);
    assert.deepEqual(await settledLookOf('hover'), hovered, 'the forced hover is a real hover');
    const focusLook = await settledLookOf('focus');
    assert.deepEqual(focusLook, focused, 'the forced focus is a real focus');
    assert.ok(
      focusLook.some((style) => style['outline-style'] !== 'none' && parseFloat(style['outline-width']) >= 1),
      'the focus ring shows',
    );
    assert.deepEqual(await settledLookOf('default'), rest, 'the default cell stays at rest');
    const disabled = await settledLookOf('disabled');
    await shot('states');

    const attributesOf = (state) =>
      shownIn(state).evaluate((button) =>
        ['disabled', 'aria-disabled', 'tabindex'].map((key) => button.getAttribute(key)),
      );
    const setByTheSdk = (value) =>
      shownIn('default').evaluate((button, value) => {
        const directive = window.ng.getDirectives(button).find((item) => 'IS_BUTTON' in item);
        const key = Object.getOwnPropertySymbols(directive.disabled).find(
          (symbol) => directive.disabled[symbol]?.applyValueToInputSignal,
        );
        directive.disabled[key].applyValueToInputSignal(directive.disabled[key], value);
        window.ng.applyChanges(window.ng.getComponent(button));
      }, value);
    await setByTheSdk(true);
    await waitFor(async () => (await attributesOf('default'))[0] === '', 'the SDK disables its button', 5_000);
    assert.deepEqual(disabled, await settledLookOf('default'), 'disabled looks like the SDK button with [disabled]');
    assert.deepEqual(await attributesOf('disabled'), await attributesOf('default'));
    assert.notDeepEqual(disabled, rest);
    await setByTheSdk(false);

    await writeFile(join(product, file), html.replaceAll(text, edited));
    await partsShown(edited);
    await force();
    await assertForced(edited);

    const old = canvas();
    await old.evaluate(() => {
      window.__old = true;
      setTimeout(() => location.reload());
    });
    await waitFor(() => canvas().evaluate(() => !window.__old && !!window.ng), 'the canvas reloads');
    await drawCells(edited);
    assert.deepEqual(await stateSelectorsHit(':hover'), []);
    await force();
    await assertForced(edited);
    assert.equal((await settledLookOf('hover'))[0]['background-color'], hovered[0]['background-color']);

    await page.evaluate(() => window.studioV3.releaseBoardStates());
    assert.deepEqual(await stateSelectorsHit(':hover'), []);
    assert.deepEqual(await stateSelectorsHit(':focus-visible'), []);
    await shownIn('default').hover();
    assert.deepEqual(await stateSelectorsHit(':hover'), [['teil-default:desktop', edited]]);
    const field = page.locator('textarea:visible, input:visible').first();
    await field.hover();
    assert.ok(await field.evaluate((element) => element.matches(':hover')), 'the shell takes the mouse');
    await field.click();
    await page.keyboard.type('Hallo');
    assert.ok(await field.evaluate((element) => element.matches(':focus') && element.value.endsWith('Hallo')));
    assert.deepEqual(errors, []);
  });
}
