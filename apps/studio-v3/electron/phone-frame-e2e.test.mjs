import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { appendFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { launchCanvasApp, startPageTreeOf, waitFor } from './fixtures/canvas-app.mjs';
import { dragScrollbar } from './fixtures/drag-scrollbar.mjs';
import { CASES, productOf } from './fixtures/further-studio.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const LONG_PHONE = '\n@media (max-width: 600px) { body { padding-bottom: 3000px; } }\n';
const ROUND = 'pages/start/layouts-round-1';

const openStart = async (t, one, prepare) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-phone-frame-'));
  const { project, product } = await productOf(dir, one);
  await prepare(product);
  const { page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();

  return page;
};

const openPage = async (t, one) => {
  const page = await openStart(t, one, async (product) => {
    const { dir } = await writeSectionPick(
      product,
      PICKS.find(({ name }) => name === one.id),
      { named: true },
    );
    for (const round of [dir, ROUND]) await rm(join(product, round), { recursive: true });
    await writeFile(join(product, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
    await appendFile(join(product, 'pages/start/page.css'), LONG_PHONE);
  });
  const tree = await startPageTreeOf(page);
  const pick = (name) =>
    tree
      .locator('.et-tree-node-label')
      .filter({ has: page.locator(`[title="${name}"]`) })
      .first()
      .click({ timeout: 60_000 });

  return { page, pick, prefix: 'page' };
};

const openRound = async (t, one) => {
  const page = await openStart(t, one, (product) => appendFile(join(product, ROUND, 'seite.css'), LONG_PHONE));
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });

  return { page, prefix: 'r1:seite' };
};

const near = (actual, expected, message, by = 2) =>
  assert.ok(Math.abs(actual - expected) <= by, `${message}: ${actual}, expected ${expected}`);

for (const [index, one] of CASES.entries()) {
  const { id } = one;
  for (const [place, open] of Object.entries(index ? { round: openRound } : { page: openPage })) {
    test(
      `the phone frame is as tall as the desktop, the wheel zooms, the bar beside it scrolls (${id}, ${place})`,
      { timeout: 280_000 },
      async (t) => {
        const { page, pick, prefix } = await open(t, one);
        await page.setViewportSize({ width: 2000, height: 1100 });
        const canvas = await waitFor(
          async () => {
            const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));
            const ready = await frame?.locator(`[data-frame-id^="${prefix}:"][data-ready]`).count();

            return ready === 2 && frame;
          },
          'both frames',
          120_000,
        );
        const [desktop, phone] = ['desktop', 'phone'].map((device) =>
          canvas.locator(`[data-frame-box="${prefix}:${device}"]`),
        );
        const bar = page.locator(`[data-scrollbar="${prefix}:phone"]`);
        const shot = async (name) => {
          if (shotDir) await page.screenshot({ path: join(shotDir, `${id}-${place}-${name}.png`) });
        };
        const settle = () => page.waitForTimeout(700);
        const scrolled = () => phone.locator('[data-frame-scroll]').evaluate((element) => element.scrollTop);
        const widthOf = async () => (await phone.boundingBox()).width;
        const middleOf = async (target) => {
          const box = await target.boundingBox();

          return [box.x + box.width / 2, Math.min(box.y + box.height / 2, 900)];
        };
        await settle();
        const heightOf = (box) => box.evaluate((element) => element.offsetHeight);
        await waitFor(
          async () => (await heightOf(phone)) === (await heightOf(desktop)),
          'the phone frame is as tall as the desktop frame',
          20_000,
        );
        await bar.waitFor({ timeout: 20_000 });
        await settle();
        assert.equal(
          await page.locator(`[data-scrollbar="${prefix}:desktop"]`).count(),
          0,
          'only the longer page has a bar',
        );
        await shot('1-rest');

        const barStands = async () => {
          const [frame, box] = [await phone.boundingBox(), await bar.boundingBox()];
          assert.ok(box.x >= frame.x + frame.width, 'the bar is outside the design');
          near(box.x, frame.x + frame.width + 4, 'at its right edge', 1);
          near(box.height, frame.height, 'as tall as the frame', 1);
          assert.equal(box.width, 12, 'the same width at every zoom');
        };
        await barStands();

        for (const [target, name] of [
          [phone, 'phone frame'],
          [bar, 'scrollbar'],
          [desktop, 'desktop frame'],
        ]) {
          const before = await widthOf();
          await page.mouse.move(...(await middleOf(target)));
          await page.mouse.wheel(0, -120);
          await waitFor(async () => (await widthOf()) > before, `the wheel over the ${name} zooms`, 5_000);
          await settle();
          assert.equal(await scrolled(), 0, `the wheel over the ${name} scrolls nothing`);
          await barStands();
        }
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await settle();

        await dragScrollbar(page, { frame: phone, distance: 900 });
        await settle();
        const dragged = await scrolled();
        near(dragged, 900, 'the page follows the drag', 40);
        await page.mouse.move(300, 300);
        await settle();
        assert.equal(await scrolled(), dragged, 'the released bar stands');
        assert.equal(await canvas.locator('[data-screen]').count(), 0, 'no prototype');
        await shot('2-dragged');

        const zoomed = await widthOf();
        const screen = await openPrototype({ page, canvas }, 'phone');
        await waitFor(async () => !(await bar.count()), 'the prototype shows only the design', 5_000);
        const used = screen.locator('[data-frame-scroll]');
        const { width } = await screen.boundingBox();
        await page.mouse.move(...(await middleOf(screen)));
        await page.mouse.wheel(0, 200);
        await waitFor(
          () => used.evaluate((element) => element.scrollTop > 0),
          'the wheel scrolls the page of the prototype',
          5_000,
        );
        await settle();
        assert.equal((await screen.boundingBox()).width, width, 'and keeps the zoom');
        await leavePrototype({ page, canvas });
        await bar.waitFor();
        await settle();
        assert.equal(await widthOf(), zoomed, 'the canvas keeps its zoom');
        near(await scrolled(), dragged, 'the page stays where it was', 1);

        if (!pick) return;
        const names = await phone
          .locator('[data-section]')
          .evaluateAll((sections) =>
            sections
              .filter((section) => section.offsetHeight > 0 && getComputedStyle(section).position === 'static')
              .map((section) => ({ id: section.dataset.section, name: section.dataset.name })),
          );
        for (const section of [names.at(-1), names[0]]) {
          await pick(section.name);
          await settle();
          const [frame, box] = [
            await phone.boundingBox(),
            await phone.locator(`[data-section="${section.id}"]`).boundingBox(),
          ];
          assert.ok(
            box.y >= frame.y - 2 && box.y < frame.y + frame.height,
            `${section.name} is in the frame: ${JSON.stringify({ frame, box })}`,
          );
          await shot(`3-marked-${section.id}`);
        }
      },
    );
  }
}
