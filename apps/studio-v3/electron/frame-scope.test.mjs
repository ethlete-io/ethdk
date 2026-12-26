import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'postcss';
import sharp from 'sharp';
import { reachDrawingIds } from '../design-drawing-ids.mts';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';

const round = fileURLToPath(new URL('./fixtures/radio-hero-round', import.meta.url));
const shotDir = process.env['STUDIO_SHOT_DIR'];
const FRAMES = ['a', 'b'].flatMap((id) => ['desktop', 'phone'].map((device) => `r1:variante-${id}:${device}`));

/** Eight squares in a row, each painted through another kind of reference to an id both variants use. */
const DRAWING = `<section data-section="zeichnung"><svg class="zeichnung" viewBox="0 0 8 1" aria-hidden="true">
  <defs>
    <linearGradient id="g"><stop class="ton" /></linearGradient>
    <linearGradient id="h" href="#g" />
    <mask id="m"><rect class="teil" width="8" height="1" fill="white" /></mask>
    <clipPath id="c"><rect class="teil" width="8" height="1" /></clipPath>
    <filter id="f" x="0" y="0" width="1" height="1"><feFlood class="flut" /></filter>
    <rect id="u" class="flaeche" width="1" height="1" />
  </defs>
  <rect width="1" height="1" fill="url(#g)" />
  <path d="M1 .5h1v.001" stroke="url(#h)" stroke-width="1" fill="none" />
  <use href="#u" x="2" />
  <rect class="aus-css" x="3" width="1" height="1" />
  <rect x="4" width="1" height="1" style="fill: url(#g)" />
  <rect x="5" width="1" height="1" filter="url(#f)" />
  <rect class="flaeche" x="6" width="1" height="1" mask="url(#m)" />
  <rect class="flaeche geschnitten" x="7" width="1" height="1" />
</svg></section>
`;

const drawingCssOf = (desktop, phone) => `
.zeichnung { display: block; width: 100%; height: auto; --ton: ${desktop}; }
@media (max-width: 600px) { .zeichnung { --ton: ${phone}; } }
#g .ton { stop-color: var(--ton); }
.flut { flood-color: var(--ton); }
.flaeche { fill: var(--ton); }
.aus-css { fill: url(#g); }
.geschnitten { clip-path: url("#c"); }
`;

const DRAWN = {
  a: { desktop: [200, 0, 0], phone: [0, 140, 0] },
  b: { desktop: [0, 0, 200], phone: [180, 0, 180] },
};

test('a stylesheet reaches an element of a drawing by its written id, a link or an escaped sign stays', () => {
  const root = parse(
    '#a-g > stop, [href="#a-g"], .fill-\\[\\#abc\\] { color: #abc; fill: url(#a-g); mask: url("x.svg#a-g"); }',
  );
  reachDrawingIds(root);
  assert.equal(
    root.toString(),
    ':is(#a-g, [data-written-id="a-g"]) > stop, [href="#a-g"], .fill-\\[\\#abc\\] ' +
      '{ color: #abc; fill: var(--studio-ref-a-g, url(#a-g)); mask: url("x.svg#a-g"); }',
  );
});

test(
  'every canvas frame has its own radio groups, label targets and popovers, with the names and ids the agent wrote',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-frame-scope-'));
    const { project, roundDir } = await canvasProductOf(dir);
    await rm(roundDir, { recursive: true });
    await cp(round, roundDir, { recursive: true });
    for (const [id, { desktop, phone }] of Object.entries(DRAWN)) {
      const file = join(roundDir, `variante-${id}`);
      const css = drawingCssOf(`rgb(${desktop})`, `rgb(${phone})`);
      await writeFile(`${file}.html`, DRAWING + (await readFile(`${file}.html`, 'utf8')));
      await writeFile(`${file}.css`, (await readFile(`${file}.css`, 'utf8')) + css);
    }
    const { page } = await launchCanvasApp(t, { dir, project });
    t.after(() => rm(dir, { recursive: true, force: true }));
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /Produkt A/u })
      .first()
      .click();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });

    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));
      const ready = await frame?.locator('[data-frame-id][data-ready] [data-design-host] .hero').count();

      return ready === FRAMES.length ? frame : null;
    }, 'both variants painted on desktop and phone');
    const inFrame = (id, selector) => root.locator(`[data-design-host="${id}"] ${selector}`);
    const screen = root.locator('[data-screen] [data-design-host]');
    const slideIn = async (host) => (await host.locator('.folie:visible h2').allTextContents()).join();
    const shownOf = async () => ({
      frames: await Promise.all(FRAMES.map((id) => slideIn(root.locator(`[data-design-host="${id}"]`)))),
      prototype: (await screen.count()) ? await slideIn(screen) : null,
    });
    const shows = async (expected, what) => {
      await waitFor(async () => JSON.stringify(await shownOf()) === JSON.stringify(expected), what, 3000).catch(
        () => undefined,
      );
      assert.deepEqual(await shownOf(), expected, what);
    };
    const use = async (id, device) => {
      await page.locator(`[data-chip="r1:${id}:${device}"] [role=button]`).click();
      await openPrototype({ page, canvas: root }, device);
    };
    const [first, second] = ['Erster Titel', 'Zweiter Titel'];

    const untouched = [first, first, first, first];
    await shows({ frames: untouched, prototype: null }, 'the first slide is checked in every frame');

    await page.getByRole('button', { name: 'Einpassen' }).click();
    await waitFor(
      () =>
        inFrame('r1:variante-b:desktop', '.suche').evaluate(
          (field) => field.getBoundingClientRect().bottom <= window.innerHeight,
        ),
      'the last field of the round is in view',
      5000,
    );

    const drawnIn = async (id) => {
      const drawing = inFrame(id, '.zeichnung');
      const shot = sharp(
        await drawing.screenshot(shotDir ? { path: join(shotDir, `${id.replaceAll(':', '-')}.png`) } : {}),
      );
      const { data, info } = await shot.removeAlpha().raw().toBuffer({ resolveWithObject: true });

      return Array.from({ length: 8 }, (_, at) => {
        const start = (Math.floor(info.height / 2) * info.width + Math.floor(((at + 0.5) * info.width) / 8)) * 3;

        return [...data.subarray(start, start + 3)].join();
      });
    };
    if (shotDir) await page.screenshot({ path: join(shotDir, 'round.png') });
    const drawn = {};
    const expected = {};
    for (const [id, colours] of Object.entries(DRAWN)) {
      for (const [device, colour] of Object.entries(colours)) {
        const frame = `r1:variante-${id}:${device}`;
        drawn[frame] = await drawnIn(frame);
        expected[frame] = Array(8).fill(colour.join());
      }
    }
    assert.deepEqual(drawn, expected, 'each drawing is painted by the elements of its own frame');

    await use('variante-a', 'phone');
    await screen.locator('.folie-a .weiter').click();
    await shows({ frames: untouched, prototype: second }, 'a label for an id moves its own frame');
    await screen.locator('#hk-a').click();
    await shows({ frames: untouched, prototype: first }, 'a radio click changes its own frame');
    await screen.locator('.mehr').click();
    const openPopovers = () =>
      root
        .locator('[popover]')
        .evaluateAll((all) =>
          all
            .filter((popover) => popover.matches(':popover-open'))
            .map((popover) => (popover.closest('[data-screen]') ? 'the prototype' : 'a frame of the canvas')),
        );
    assert.deepEqual(await openPopovers(), ['the prototype'], 'a popover opens in its own frame');
    await screen.locator('.mehr').click();
    assert.deepEqual(await openPopovers(), [], 'the same button closes it');

    await leavePrototype({ page, canvas: root });
    await use('variante-b', 'desktop');
    await screen.locator('#hk-b').click();
    await shows({ frames: untouched, prototype: second }, "a radio in the page's own form can be clicked");
    await screen.locator('.suche').click();
    await page.keyboard.type('abc');
    await page.keyboard.press('Enter');
    assert.equal(
      await screen.locator('.suche').inputValue(),
      'abc',
      "Enter in a field outside a form does not click the page's first button",
    );
    await screen.locator('.knopf').click();
    assert.equal(await screen.locator('.suche').inputValue(), 'Knopf');
    assert.ok(root.url().includes('canvas.html') && !root.url().includes('hk='), 'no form navigates the canvas');
  },
);
