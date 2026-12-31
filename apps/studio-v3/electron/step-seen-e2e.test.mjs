import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { PICKS } from './fixtures/section-pick.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import { workOf } from './fixtures/step-buttons.mjs';
import { BESIDE, filesOf, SHOTS, studioOn } from './fixtures/step-view.mjs';
import { toldAgent } from './fixtures/told-agent.mjs';

const boxCssOf = (id) => `
  @media (min-width: 1000px) {
    [data-section="${id}"] { width: 0 !important; min-width: 0 !important; margin-left: 62% !important; padding-inline: 0 !important; overflow: visible !important; }
    [data-section="${id}"] > * { width: 340px !important; min-width: 340px !important; max-width: none !important; }
  }
  @media (max-width: 767px) {
    [data-section="${id}"] { box-sizing: border-box; width: 1500px !important; max-width: none !important; }
  }`;

const AT_DESKTOP = { chosen: 'Desktop', stand: { device: 'desktop', isPast: false } };
const placeCssOf = (id, width) => `
  @media (min-width: 1000px) {
    [data-section="${id}"] { position: relative; width: ${width} !important; min-width: 0 !important; margin-left: 62% !important; padding-inline: 0 !important; overflow: visible !important; }
  }`;
const piecesIn = (html) => `<div class="huelle"><div class="innen">${html}</div></div><div class="menue">Menü</div>`;
const SEEN = [
  {
    what: 'whatever its box',
    cssOf: boxCssOf,
    stands: [
      { name: 'zero', ...AT_DESKTOP },
      { name: 'wide', chosen: 'Mobil', stand: { device: 'phone', isPast: true } },
    ],
  },
  {
    what: 'not what nobody sees in it',
    markup: piecesIn,
    look: '.innen { width: 340px; } .menue { position: absolute; top: 0; left: -900px; width: 880px; height: 200px; background: teal; opacity: 0; }',
    cssOf: (id) => placeCssOf(id, '340px'),
    stands: [{ name: 'unseen', ...AT_DESKTOP }],
  },
  {
    what: 'also what stands free of a box that cuts off',
    markup: piecesIn,
    look: '.menue { display: none; } .huelle { height: 0; overflow: hidden; } .innen { position: absolute; width: 340px; }',
    cssOf: (id) => placeCssOf(id, '0'),
    stands: [{ name: 'free', ...AT_DESKTOP }],
  },
  {
    what: 'also what a box cuts off only the other way',
    markup: piecesIn,
    look: '.menue { display: none; } .huelle { width: 0; overflow-y: clip; } .innen { width: 340px; }',
    cssOf: (id) => placeCssOf(id, '0'),
    stands: [{ name: 'axis', ...AT_DESKTOP }],
  },
];

for (const [one, { what: seenOf, markup = (html) => html, look = '', cssOf, stands }] of PICKS.flatMap((pick) =>
  SEEN.map((look) => [pick, look]),
)) {
  test(`${one.name}: a step shows what is seen of a section, ${seenOf}`, { timeout: 400_000 }, async (t) => {
    const { id, words } = BESIDE[one.name];
    const files = Object.fromEntries(
      Object.entries(await filesOf(t, one, { named: true })).filter(([file]) => !file.includes('-round-1/')),
    );
    const path = `elements/${id}/${id}.html`;
    files[path] = markup(files[path]);
    const changed = files[path].replace(...words);
    files['pages/start/page.css'] = `${files['pages/start/page.css'] ?? ''}\n${cssOf(id)}`;
    files[`elements/${id}/${id}.css`] += look;
    files['pages/team/page.json'] = JSON.stringify({ free: true, split: true, name: 'Team' });
    files['pages/team/content.html'] = '<section data-section="leute" data-name="Leute"><h1>Leute</h1></section>';
    const wish = 'Bitte den Bereich anders nennen.';
    const agent = await toldAgent([{ when: wish, files: { [path]: changed }, say: 'Fertig.' }]);
    t.after(agent.clear);
    const { page, product, canvas } = await openProduct(t, files);
    const shot = async (of, step) => {
      if (!SHOTS || !step.startsWith('box-')) return;
      await mkdir(SHOTS, { recursive: true });
      await of.screenshot({ path: join(SHOTS, `undo-${step}-${one.name}.png`) });
    };
    const { undo, redo, read, settled } = studioOn(page, shot);
    const desktop = canvas().locator('[data-frame-box="page:desktop"]');
    const showsTeam = async () => (await desktop.getByRole('heading', { name: 'Leute', exact: true }).count()) === 1;
    /** How much of the section the frame of `device` shows, and how much of that is in the viewport. */
    const drawnOn = async (device) => {
      const view = await page.locator('et-canvas').first().boundingBox();
      const offset = await page.locator('et-canvas iframe').first().boundingBox();

      return canvas().evaluate(
        ([section, of, seen, origin]) => {
          const frame = document.querySelector(`[data-frame-box="page:${of}"]`);
          const drawn = [...frame.querySelectorAll(`[data-section="${section}"]`)].find((el) => el.checkVisibility());
          const edge = frame.getBoundingClientRect();
          const boxes = [...drawn.querySelectorAll('*')]
            .filter((child) => child.checkVisibility({ opacityProperty: true }))
            .map((child) => child.getBoundingClientRect())
            .filter(({ width, height }) => width && height);
          const left = Math.max(edge.left, Math.min(...boxes.map((box) => box.left)));
          const right = Math.min(edge.right, Math.max(...boxes.map((box) => box.right)));
          const top = Math.min(...boxes.map((box) => box.top));
          const from = seen.x - origin.x;
          const shown = Math.min(right, from + seen.width) - Math.max(left, from);

          return {
            width: right - left,
            shown: Math.max(0, shown),
            room: seen.width,
            isTopIn: top >= seen.y - origin.y && top < seen.y - origin.y + seen.height,
            top: top - seen.y + origin.y,
          };
        },
        [id, device, view, offset],
      );
    };
    const askedOf = () =>
      page.evaluateHandle(() => window.ng.getComponent(document.querySelector('et-canvas')).wantedReveal());
    /** Whether Studio led the view to what the last step changed; `asked` is what it led to before that step. */
    const isLedOn = (asked) =>
      page.evaluate((before) => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        const wanted = view.wantedReveal();

        return wanted !== before && wanted === view.settledReveal;
      }, asked);
    const input = page.getByLabel('Nachricht an den Agent');
    await input.fill(wish);
    await input.press('Enter');
    await waitFor(async () => (await readFile(join(product, path), 'utf8')) === changed, 'the section changed');
    await waitFor(workOf(page).isFree, 'the agent finished');
    await settled('changed');
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await settled('fitted');
    while ((await read()).view[0] < 1.4) await page.getByRole('button', { name: 'Vergrößern', exact: true }).click();
    await settled('zoomed');
    const standAt = async ({ device, isPast }) => {
      const { top } = await drawnOn(device);
      await page.evaluate(
        ([of, past, down]) => {
          const view = window.ng.getComponent(document.querySelector('et-canvas'));
          const { x, y, w } = view.layout().frames.find((frame) => frame.id === `page:${of}`);
          view.viewMovedByHand();
          view.viewMoved = true;
          view.tx.set(past ? -12 - (x + w) * view.scale() : 24 - x * view.scale());
          view.ty.update((ty) => (past ? ty + 80 - down : 24 - y * view.scale()));
        },
        [device, isPast, top],
      );

      return settled('left');
    };
    const texts = [files[path], changed];
    let at = 1;

    for (const { name, chosen, stand } of stands)
      for (const isAway of [true, false])
        for (const step of ['undo', 'redo']) {
          const what = `box-${name}-${step}-${isAway ? 'away' : 'open'}`;
          await page.getByRole('radio', { name: chosen, exact: true }).click();
          const left = await standAt(stand);
          const asked = await askedOf();
          assert.equal((await drawnOn(stand.device)).shown, 0, `${what}: nothing of the section is in view before`);
          if (isAway) {
            await pageRowIn(page, 'Team').click();
            await waitFor(showsTeam, 'the other page shows');
            await settled('other page');
          }
          at = 1 - at;
          await (step === 'undo' ? undo : redo).click();
          await waitFor(async () => (await readFile(join(product, path), 'utf8')) === texts[at], `${what} written`);
          await waitFor(async () => !(await showsTeam()), `${what} shows the page`);
          // A view read before Studio answered the step stands still where it was left.
          await waitFor(() => isLedOn(asked), `${what} led the view`);
          const after = await settled(what);
          const seen = await drawnOn(stand.device);
          assert.equal(after.view[0], left.view[0], `${what}: the zoom stays`);
          const told = JSON.stringify({ seen, view: after.view, left: left.view });
          assert.ok(seen.isTopIn, `${what}: the section shows from its top ${told}`);
          assert.ok(seen.shown >= Math.min(seen.width, seen.room * 0.9) - 1, `${what}: all of it is in view ${told}`);
        }

    const boxesOnTheWayIn = await canvas().evaluate((section) => {
      const menue = document.querySelector('[data-frame-box="page:desktop"] .menue');
      if (!menue?.checkVisibility()) return [];
      const { site } = window.ng
        .getComponent(document.querySelector('et-canvas-frames'))
        .pageSites()
        .find(({ element }) => element.contains(menue));
      const widthOf = () =>
        site.sectionDom.sectionRectOf(section).map(({ left, right }) => Math.round(right - left))[0];
      const motion = menue.animate([{ opacity: 0 }, { opacity: 1 }], 60_000);
      const start = widthOf();
      motion.currentTime = 30_000;
      const middle = widthOf();
      motion.cancel();

      return [start, middle, widthOf()];
    }, id);
    t.diagnostic(`on the way in ${JSON.stringify(boxesOnTheWayIn)}`);
    const [first, half, hidden] = boxesOnTheWayIn;
    assert.equal(first, half, 'what comes in counts from its first moment');
    if (first) assert.ok(hidden < first, 'what stays clear does not count');
  });
}
