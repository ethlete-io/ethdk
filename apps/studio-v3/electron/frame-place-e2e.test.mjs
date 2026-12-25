import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf, CASES, studioOf } from './fixtures/further-studio.mjs';

const WISH = 'Diese Stelle bitte ruhiger.';
const BAR = '<div class="unten">Immer da</div>';
const BAR_CSS = '\n.unten { position: fixed; inset: auto 0 0; padding: 20px 32px; background: rgb(200, 90, 40); }';
const SCREEN_H = { desktop: 800, phone: 844 };
const ABOVE = 2600;

for (const one of CASES) {
  test(
    `${one.id}: a wish far down the page shows every alternative one screen high at that place`,
    { timeout: 400_000 },
    async (t) => {
      const { id, name } = one.header;
      const studio = await studioOf(t, one);
      const { page, product } = studio;
      const framesOf = (prefix) =>
        page.evaluate(
          (start) =>
            window.ng
              .getComponent(document.querySelector('et-canvas'))
              .layout()
              .frames.filter((frame) => frame.id.startsWith(start))
              .map(({ id: frameId, device, h, contentH }) => ({ id: frameId, device, h, contentH })),
          prefix,
        );
      const shotOf = async (frameId, shot) => {
        await page.evaluate((wanted) => {
          const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
          const frame = canvas
            .layoutAt()(1)
            .frames.find((candidate) => candidate.id === wanted);
          canvas.scale.set(1);
          canvas.tx.set(40 - (frame?.x ?? 0));
          canvas.ty.set(60 - (frame?.y ?? 0));
        }, frameId);
        await page.waitForTimeout(1000);
        await studio.file(shot);
      };
      await studio.box('r1:seite:desktop').waitFor({ timeout: 60_000 });
      await page.waitForTimeout(2000);
      const [whole] = await framesOf('r1:seite:desktop');
      assert.equal(whole.h, whole.contentH, 'a round for the whole page is full height');
      await shotOf('r1:seite:desktop', 'whole-page');

      await studio.take('r1:seite');
      const own = (ending) => readFile(join(product, 'elements', id, `${id}.${ending}`), 'utf8').catch(() => '');
      await waitFor(() => own('html'), `the files of ${id}`, 60_000);
      await appendFile(
        join(product, 'pages/start/page.css'),
        `\nbody { padding-top: ${ABOVE}px; padding-bottom: 1400px; }`,
      );
      await studio.row(name).first().click();
      await page.waitForTimeout(3000);
      const [html, css, source] = await Promise.all([own('html'), own('css'), own('component.ts')]);
      const drawn = { html: `${html}${BAR}`, css: `${css}${BAR_CSS}`, ...(source ? { source } : {}) };
      const round = `pages/start/${id}-round-1`;
      await studio.script([
        {
          when: WISH,
          say: 'Zwei Wege gezeichnet.',
          files: { ...alternativeOf(round, 'a', drawn), ...alternativeOf(round, 'b', drawn) },
        },
      ]);
      await studio.say(WISH);
      const stateOf = (frame) =>
        studio.box(frame).evaluate((box, section) => {
          const at = box.getBoundingClientRect();
          const scale = at.height / box.offsetHeight;
          const inFrame = (element) => {
            const { top, bottom } = element.getBoundingClientRect();

            return { top: (top - at.top) / scale, bottom: (bottom - at.top) / scale };
          };
          const [place, bar] = [`[data-section="${section}"]`, '.unten'].map((query) => box.querySelector(query));

          return (
            place &&
            bar && {
              height: box.clientHeight,
              scrolled: box.querySelector('[data-frame-scroll]').scrollTop,
              place: inFrame(place),
              bar: inFrame(bar),
            }
          );
        }, id);
      try {
        for (const [device, height] of Object.entries(SCREEN_H)) {
          const states = await waitFor(
            async () => {
              const found = await Promise.all(
                ['a', 'b'].map(async (key) => {
                  const frame = `section:${id}:r1:${key}:${device}`;

                  return (await studio.box(frame).count()) ? stateOf(frame) : null;
                }),
              );

              return found.every((state) => state?.scrolled > 0) ? found : null;
            },
            `both alternatives stand at the place on ${device}`,
            90_000,
          );
          t.diagnostic(JSON.stringify(states));
          for (const state of states) {
            assert.equal(state.height, height);
            assert.ok(state.place.top >= -2 && state.place.top < height / 2, `${device}: the place is in the frame`);
            assert.ok(Math.abs(state.bar.bottom - height) <= 3, `${device}: the bar is at the edge of the frame`);
          }
          assert.equal(states[0].scrolled, states[1].scrolled, `${device}: the same place`);
        }
      } finally {
        await studio.file('place');
        for (const device of Object.keys(SCREEN_H)) await shotOf(`section:${id}:r1:a:${device}`, `place-${device}`);
      }
    },
  );
}
