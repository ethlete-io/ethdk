import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { CLUB, copyOf, openProduct, SHOP, writeRound } from './fixtures/split-canvas.mjs';

const CASES = [
  { name: 'shop', files: SHOP, open: 'regal', title: 'Regal' },
  { name: 'club', files: CLUB, open: 'verein', title: 'Verein' },
];
const WIDTHS = [1024, 1280, 1440];
/** The prototype folds the explorer in, so its bar has more room at the same width. */
const SCREEN_WIDTHS = [800, 1024, 1440];

const faultsOf = (page) =>
  page.evaluate(() => {
    const canvas = document.querySelector('et-canvas');
    const area = canvas.getBoundingClientRect();
    const bars = [...canvas.querySelectorAll('div[etAutoSurface]')].filter(
      (bar) => bar.checkVisibility({ visibilityProperty: true }) && bar.querySelector('button'),
    );
    const isInside = (inner, outer) =>
      inner.left >= outer.left - 0.5 &&
      inner.right <= outer.right + 0.5 &&
      inner.top >= outer.top - 0.5 &&
      inner.bottom <= outer.bottom + 0.5;
    const nameOf = (element) => element.getAttribute('aria-label') ?? element.textContent.trim();
    const boxes = bars.map((bar) => ({
      name: nameOf(bar.querySelector('button')),
      bar,
      box: bar.getBoundingClientRect(),
    }));
    const faults = [];
    for (const { name, bar, box } of boxes) {
      if (!isInside(box, area)) faults.push(`${name}: leaves the canvas`);
      for (const other of boxes)
        if (
          other.bar !== bar &&
          box.left < other.box.right &&
          other.box.left < box.right &&
          box.top < other.box.bottom &&
          other.box.top < box.bottom
        )
          faults.push(`${name}: meets ${other.name}`);
      const isAlone = boxes.every(
        (other) => other.bar === bar || other.box.top >= box.bottom || other.box.bottom <= box.top,
      );
      if (isAlone && Math.abs(box.left + box.right - area.left - area.right) > 2) faults.push(`${name}: not centred`);
      for (const button of bar.querySelectorAll('button')) {
        const place = button.getBoundingClientRect();
        if (!isInside(place, box)) faults.push(`${nameOf(button)}: leaves its bar`);
        if (button.scrollWidth > button.clientWidth + 1) faults.push(`${nameOf(button)}: is cut off`);
        const text = document.createRange();
        text.selectNodeContents(button);
        if (new Set([...text.getClientRects()].map(({ top }) => Math.round(top / 8))).size > 2)
          faults.push(`${nameOf(button)}: breaks its text`);
        for (const x of [place.left + 3, (place.left + place.right) / 2, place.right - 3]) {
          const hit = document.elementFromPoint(x, (place.top + place.bottom) / 2);
          if (!button.disabled && !button.contains(hit))
            faults.push(`${nameOf(button)}: is covered at ${Math.round(x)}`);
        }
      }
    }

    return { faults, count: boxes.length };
  });

for (const { name, files, open, title } of CASES)
  test(`${name}: the bars at the bottom of the canvas stay inside it`, { timeout: 240_000 }, async (t) => {
    const app = await openProduct(t, files);
    const { page, canvas } = app;
    const seen = [];
    const look = async (what, count) => {
      await page.waitForTimeout(800);
      const found = await faultsOf(page);
      assert.equal(found.count, count, `${what}: the bars`);
      seen.push(...found.faults.map((fault) => `${what}, ${fault}`));
      await app.shot(`bars-${name}-${what.replaceAll(' ', '-')}`);
    };
    const coveredBy = async () => {
      const top = await page.evaluate(() =>
        Math.min(
          ...[...document.querySelectorAll('et-canvas div[etAutoSurface]')].map(
            (bar) => bar.getBoundingClientRect().top,
          ),
        ),
      );
      const box = await canvas().locator(`[data-frame-box="page:desktop"] [data-section="${open}"]`).boundingBox();

      return Math.round(box.y + box.height - top);
    };
    const refuse = (text) =>
      page.evaluate((refusal) => {
        const canvas = document.querySelector('et-canvas');
        window.ng.getOwningComponent(canvas).adoptRefusal.set(refusal);
        window.ng.applyChanges(window.ng.getComponent(canvas));
      }, text);
    await waitFor(
      () => canvas().locator(`[data-frame-box="page:desktop"] [data-section="${open}"]`).count(),
      'the page',
    );

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(500);
      await pageRowIn(page, 'Startseite').click();
      await look(`rest ${width}`, 2);
      await sectionRowsIn(page, title).first().click();
      await look(`section ${width}`, 3);
      const covered = await coveredBy();
      if (covered > 0) seen.push(`section ${width}, ${covered} px of the section are covered`);
    }

    await writeRound(app.product, `${open}-round-1`, { a: { files: copyOf(files, open).files } });
    const chip = page.locator(`[data-chip^="section:${open}:r1:a:"] [role="button"]`).first();
    await waitFor(() => chip.count(), 'the variant');
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(800);
      await page.evaluate(() => {
        const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
        canvas.fit();
      });
      await page.waitForTimeout(500);
      await chip.click();
      await look(`variant ${width}`, 2);
      await refuse('Die Variante passt nicht mehr zur Seite. Lass sie im Chat neu zeichnen.');
      await look(`refused ${width}`, 2);
      await refuse(null);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Prototyp', exact: true }).click();
    const screen = canvas().locator('[data-screen]');
    await waitFor(() => screen.isVisible(), 'the prototype');
    for (const width of SCREEN_WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await look(`prototype ${width}`, 1);
      const bar = await page.locator('[data-screen-tools]').boundingBox();
      const box = await screen.boundingBox();
      if (box.y + box.height > bar.y) seen.push(`prototype ${width}, the bar covers the page`);
    }
    assert.deepEqual(seen, []);
    assert.deepEqual(app.errors, []);
  });
