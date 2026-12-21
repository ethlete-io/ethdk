import assert from 'node:assert/strict';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';

const round = fileURLToPath(new URL('./fixtures/radio-hero-round', import.meta.url));
const FRAMES = ['a', 'b'].flatMap((id) => ['desktop', 'phone'].map((device) => `r1:variante-${id}:${device}`));

test(
  'every canvas frame has its own radio groups, label targets and popovers, with the names and ids the agent wrote',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-frame-scope-'));
    const { project, roundDir } = await canvasProductOf(dir);
    await rm(roundDir, { recursive: true });
    await cp(round, roundDir, { recursive: true });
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
    const shownOf = () =>
      Promise.all(FRAMES.map(async (id) => (await inFrame(id, '.folie:visible h2').allTextContents()).join()));
    const shows = async (expected, what) => {
      await waitFor(async () => JSON.stringify(await shownOf()) === JSON.stringify(expected), what, 3000).catch(
        () => undefined,
      );
      assert.deepEqual(await shownOf(), expected, what);
    };
    const operate = async (id) => {
      await inFrame(id, 'h1').dblclick();
      await waitFor(
        async () => (await root.locator(`[data-frame-box="${id}"]`).getAttribute('data-operating')) !== null,
        `mode on ${id}`,
      );
    };
    const [first, second] = ['Erster Titel', 'Zweiter Titel'];

    await shows([first, first, first, first], 'the first slide is checked in every frame');

    await operate('r1:variante-a:phone');
    await inFrame('r1:variante-a:phone', '.folie-a .weiter').click();
    await shows([first, second, first, first], 'a label for an id moves its own frame');
    await inFrame('r1:variante-a:phone', '#hk-a').click();
    await shows([first, first, first, first], 'a radio click changes its own frame');
    await inFrame('r1:variante-a:phone', '.mehr').click();
    const openPopovers = () =>
      root
        .locator('[popover]')
        .evaluateAll((all) =>
          all
            .filter((popover) => popover.matches(':popover-open'))
            .map((popover) => popover.closest('[data-design-host]').dataset.designHost),
        );
    assert.deepEqual(await openPopovers(), ['r1:variante-a:phone'], 'a popover opens in its own frame');
    await inFrame('r1:variante-a:phone', '.mehr').click();
    assert.deepEqual(await openPopovers(), [], 'the same button closes it');

    await operate('r1:variante-b:desktop');
    await inFrame('r1:variante-b:desktop', '#hk-b').click();
    await shows([first, first, second, first], "a radio in the page's own form can be clicked");
    await inFrame('r1:variante-b:desktop', '.suche').click();
    await page.keyboard.type('abc');
    await page.keyboard.press('Enter');
    assert.equal(
      await inFrame('r1:variante-b:desktop', '.suche').inputValue(),
      'abc',
      "Enter in a field outside a form does not click the page's first button",
    );
    await inFrame('r1:variante-b:desktop', '.knopf').click();
    assert.equal(await inFrame('r1:variante-b:desktop', '.suche').inputValue(), 'Knopf');
    assert.ok(root.url().includes('canvas.html') && !root.url().includes('hk='), 'no form navigates the canvas');
  },
);
