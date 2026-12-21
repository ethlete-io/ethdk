import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { compile } from 'tailwindcss';
import { SCROLLABLE_PART } from '../src/app/sdk-parts/scrollable.ts';

const { scrollableClass } = SCROLLABLE_PART.attrs;

const pageOf = async (t, body, css = '') => {
  const canvas = await readFile(new URL('../src/canvas/canvas.css', import.meta.url), 'utf8');
  const tailwind = await compile('@layer utilities { @tailwind utilities; }');
  const utilities = tailwind.build([...scrollableClass.split(' '), 'flex']);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(
    `<style>${canvas.replaceAll(/^@(?:import|source)[^;]*;$/gmu, '')}</style><style>${utilities}</style>` +
      `<style>@layer design-utilities { [data-design-host] .w-20 { width: 80px; } } ${css}</style>` +
      `<div data-design-host data-free-root data-own-classes style="width: 600px"><main data-free-body>${body}</main></div>`,
  );

  return page;
};

test('a scrollable on a plain page has a gap from the product spacing, its page can set gap and inset', async (t) => {
  const row = (id) =>
    `<et-scrollable id="${id}" data-part-id="reihe"><div class="et-scrollable-container ${scrollableClass}" style="display: grid"></div></et-scrollable>`;
  const page = await pageOf(
    t,
    `${row('fallback')}${row('spacing')}${row('own')}<div id="plain" class="flex" data-free-el></div>`,
    '#spacing { --space-3: 12px; } #own { --space-3: 12px; --track-gap: 30px; --track-inset: 20px; }',
  );
  const styleOf = (id) =>
    page.locator(`#${id} > div`).evaluate((track) => {
      const { columnGap, paddingLeft, scrollPaddingLeft } = getComputedStyle(track);

      return [columnGap, paddingLeft, scrollPaddingLeft];
    });

  assert.equal((await styleOf('fallback'))[0], '16px');
  assert.equal((await styleOf('spacing'))[0], '12px');
  assert.deepEqual(await styleOf('own'), ['30px', '20px', '20px']);
  assert.equal(
    await page.locator('#plain').evaluate((element) => getComputedStyle(element).display),
    'block',
    'the page keeps its own meaning of flex',
  );
});

test('a picture fills its box at its ratio, a class of the page or a utility sets another width', async (t) => {
  const picture = (id, classes = '') =>
    `<div style="width: 320px"><img id="${id}" class="${classes}" data-free-el data-image-state="real" alt="" style="aspect-ratio: 16 / 9; object-fit: cover" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1000' height='900'/%3E" /></div>`;
  const page = await pageOf(t, picture('plain') + picture('own', 'mini'), '.mini { width: 160px; }');
  const sizeOf = (id) => page.locator(`#${id}`).evaluate((image) => [image.offsetWidth, image.offsetHeight]);

  assert.deepEqual(await sizeOf('plain'), [320, 180]);
  assert.deepEqual(await sizeOf('own'), [160, 90]);
  await page.locator('[data-own-classes]').evaluate((host) => host.removeAttribute('data-own-classes'));
  await page.locator('#plain').evaluate((image) => image.classList.add('w-20'));
  assert.deepEqual(await sizeOf('plain'), [80, 45]);
});
