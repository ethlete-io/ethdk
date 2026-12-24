import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { compile } from 'tailwindcss';
import { designTailwindCssOf } from '../design-tailwind.mts';
import { sizedLogoOf } from '../src/canvas/logo-url.ts';
import { quietBrowser } from './headless-electron.mjs';

const scrollableClass = 'gap-[var(--track-gap,var(--space-3,1.6rem))] px-(--track-inset) scroll-px-(--track-inset)';

const pageOf = async (t, body, css = '') => {
  const canvas = await readFile(new URL('../src/canvas/canvas.css', import.meta.url), 'utf8');
  const tailwind = await compile('@layer utilities { @tailwind utilities; }');
  const utilities = tailwind.build([...scrollableClass.split(' '), 'flex']);
  const browser = await chromium.launch(quietBrowser);
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(
    `<!doctype html><style>${canvas.replaceAll(/^@(?:import|source)[^;]*;$/gmu, '')}</style><style>${utilities}</style>` +
      `<style>@layer design-utilities { [data-design-host] .w-20 { width: 80px; } } ${css}</style>` +
      `<div data-design-host data-free-root style="width: 600px"><main data-free-body>${body}</main></div>`,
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

const SOURCE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1000' height='900'%3E%3Crect width='1000' height='900'/%3E%3C/svg%3E";

/** The DOM `<studio-media>` renders for an image. */
const mediaHostOf = ({ id = '', classes = '', aspect = '16 / 9', fit = 'cover' }) =>
  `<studio-media id="${id}" class="${classes}" data-free-el style="--studio-media-ratio: ${aspect}; --studio-media-fit: ${fit}"><img data-image-state="real" alt="" src="${SOURCE}" /></studio-media>`;

test('a picture fills its box at its ratio, a class of the page or a utility sets another width', async (t) => {
  const picture = (id, classes) => `<div style="width: 320px">${mediaHostOf({ id, classes })}</div>`;
  const page = await pageOf(t, picture('plain') + picture('own', 'mini'), '.mini { width: 160px; }');
  const sizeOf = (id) =>
    page
      .locator(`#${id}`)
      .evaluate((host) => [host, host.firstElementChild].map((part) => [part.offsetWidth, part.offsetHeight]));
  const both = (size) => [size, size];

  assert.deepEqual(await sizeOf('plain'), both([320, 180]));
  assert.deepEqual(await sizeOf('own'), both([160, 90]));
  await page.locator('#plain').evaluate((host) => host.classList.add('w-20'));
  assert.deepEqual(await sizeOf('plain'), both([80, 45]));
});

test('a bordered picture in a grid or a row takes no more room than its column', async (t) => {
  const framed = mediaHostOf({ id: 'framed', classes: 'framed' });
  const page = await pageOf(
    t,
    `<div style="display: grid; width: 320px">${framed}<div style="width: 100%"></div></div>` +
      `<div style="display: flex; width: 320px">${mediaHostOf({ id: 'shared' })}<div style="flex: none; width: 100px"></div></div>`,
    '.framed { border: 6px solid; }',
  );
  const widthOf = (id) => page.locator(`#${id}`).evaluate((host) => host.offsetWidth);

  assert.equal(await widthOf('framed'), 332);
  assert.equal(await widthOf('shared'), 220);
});

test('a rounded picture with its own border fills the frame into its corners', async (t) => {
  const page = await pageOf(
    t,
    `<div style="width: 320px">${mediaHostOf({ id: 'framed', classes: 'framed' })}</div>`,
    '.framed { border: 6px solid rgb(255 0 0); border-radius: 32px; }',
  );
  const { x, y } = await page.locator('#framed').boundingBox();
  const colourAt = async (offset) => {
    const shot = await page.screenshot({ clip: { x: x + offset, y: y + offset, width: 1, height: 1 } });

    return [...(await sharp(shot).removeAlpha().raw().toBuffer())];
  };

  assert.deepEqual(await colourAt(15), [0, 0, 0], 'no gap between the border and the picture');
  assert.deepEqual(await colourAt(12), [255, 0, 0], 'the picture is rounded inside the border');
});

test("the attributes of an element style it, Studio's own css stays out and css of the page wins", async (t) => {
  const styled = (id, name = '') =>
    `<svg id="${id}" class="${name}" data-free-el width="80" height="40" viewBox="0 0 80 40"><path data-free-el d="M0 20h80" fill="none" stroke="rgb(255 0 0)" stroke-width="4" stroke-dasharray="8 2" opacity="0.5"/>` +
    `<text data-free-el text-anchor="middle" font-size="9" x="40" y="9">Wort</text></svg>` +
    `<img class="${name}" data-free-el alt="" src="${SOURCE}" width="50" height="30">`;
  const page = await pageOf(
    t,
    `<div id="plain" class="et-studio">${styled('drawn', 'et-studio flex')}</div><div id="own">${styled('ruled')}</div>` +
      `<section id="part-host" class="et-studio" data-free-el data-part-id="reihe"></section>`,
    `@layer base { img, svg { display: block; } img { max-width: 100%; height: auto; } section, path { opacity: 0.1; } }
     @layer components.sdk { main .et-studio.et-studio, main .et-studio * { width: 7px; stroke: rgb(0 0 255); } }
     #own path { stroke: rgb(0 128 0); } #own img { width: 60px; }`,
  );
  const looksOf = (id) =>
    page.locator(`#${id}`).evaluate((root) => {
      const [svg, path, text, img] = ['svg', 'path', 'text', 'img'].map((tag) => {
        const element = root.querySelector(tag);

        return { ...element.getBoundingClientRect().toJSON(), style: getComputedStyle(element) };
      });

      return {
        svg: [svg.width, svg.height, svg.style.display],
        line: [path.width, path.style.fill, path.style.stroke, path.style.strokeWidth, path.style.strokeDasharray],
        opacity: path.style.opacity,
        text: [text.style.textAnchor, text.style.fontSize],
        img: [img.width, img.height, img.style.display],
      };
    });
  const drawn = {
    svg: [80, 40, 'inline'],
    line: [80, 'none', 'rgb(255, 0, 0)', '4px', '8px, 2px'],
    opacity: '0.5',
    text: ['middle', '9px'],
    img: [50, 30, 'inline'],
  };

  assert.deepEqual(await looksOf('plain'), drawn);
  assert.deepEqual(await looksOf('own'), {
    ...drawn,
    line: drawn.line.with(2, 'rgb(0, 128, 0)'),
    img: [60, 30, 'inline'],
  });
  assert.equal(
    await page.locator('#part-host').evaluate((host) => getComputedStyle(host).opacity),
    '1',
    'the root of a part the page wrote itself',
  );
});

const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 50"><rect width="250" height="50"/></svg>';

const taggedPageOf = async (t, body) => {
  const tailwind = await compile('@layer utilities { @tailwind utilities; }');
  const classes = [...body.matchAll(/class="([^"]*)"/gu)].flatMap(([, value]) =>
    value.replaceAll('&amp;', '&').split(' '),
  );

  return pageOf(t, body, designTailwindCssOf(tailwind.build(classes)));
};

const logoOf = (classes = '') =>
  `<studio-logo class="${classes}"><img alt="" src="data:image/svg+xml;utf8,${encodeURIComponent(sizedLogoOf(LOGO))}" /></studio-logo>`;

test('a logo takes the size its classes ask for and keeps its ratio, 40px high without one', async (t) => {
  const cases = {
    none: [logoOf(), 200, 40],
    height: [logoOf('block h-[32px]'), 160, 32],
    width: [logoOf('w-[100px]'), 100, 20],
    wide: [logoOf('w-[300px]'), 300, 60],
    'auto height': [logoOf('block h-auto w-[100px]'), 100, 20],
    'parent height': [`<div class="[&_studio-logo]:h-[24px]">${logoOf()}</div>`, 120, 24],
    'parent width': [`<div class="[&_studio-logo]:w-[150px]">${logoOf('block')}</div>`, 150, 30],
    'inner height': [logoOf('block [&_img]:h-[28px] [&_img]:w-auto'), 140, 28],
    'maximum height': [logoOf('max-h-[32px]'), 160, 32],
    'percentage of an open height': [`<div>${logoOf('h-full')}</div>`, 200, 40],
    'stretching row': [`<div class="flex h-[80px]">${logoOf()}</div>`, 200, 40],
    'stretching column': [`<div class="flex flex-col">${logoOf()}</div>`, 200, 40],
    'crowded grid': [
      `<div class="grid w-[300px] grid-cols-[auto_1fr]">${logoOf('h-[32px]')}<b class="whitespace-nowrap">${'a'.repeat(50)}</b></div>`,
      160,
      32,
    ],
  };
  const page = await taggedPageOf(
    t,
    Object.entries(cases)
      .map(([id, [html]]) => `<div data-case="${id}">${html}</div>`)
      .join(''),
  );

  for (const [id, [, width, height]] of Object.entries(cases)) {
    const sizes = await page
      .locator(`[data-case="${id}"] studio-logo`)
      .evaluate((host) => [host, host.firstElementChild].map((part) => [part.offsetWidth, part.offsetHeight]));
    assert.deepEqual(
      sizes,
      [
        [width, height],
        [width, height],
      ],
      id,
    );
  }
});

test('a brand name in place of the logo is visible and takes the type classes of its tag', async (t) => {
  const page = await taggedPageOf(
    t,
    ['', 'h-[24px]', 'w-[200px]', 'text-[32px]']
      .map((classes) => `<div><studio-logo class="${classes}"><span>Name</span></studio-logo></div>`)
      .join(''),
  );
  const drawn = await page.locator('studio-logo').evaluateAll((hosts) =>
    hosts.map((host) => ({
      height: host.offsetHeight,
      width: host.offsetWidth,
      text: host.firstElementChild.offsetWidth > 0,
      font: getComputedStyle(host.firstElementChild).fontSize,
    })),
  );

  assert.ok(drawn.every(({ text }) => text));
  assert.deepEqual([drawn[0].height, drawn[1].height, drawn[2].width, drawn[3].font], [40, 24, 200, '32px']);
});

test('an icon takes a size class of its tag', async (t) => {
  const page = await taggedPageOf(t, '<studio-icon class="size-[24px]"></studio-icon>');

  assert.equal(await page.locator('studio-icon').evaluate((icon) => icon.offsetWidth), 24);
});

test('a class on a picture or video wins over the fit and ratio Studio gives it', async (t) => {
  const mediaOf = (kind, classes, fit) => {
    const host = mediaHostOf({ classes, aspect: '4 / 3', fit });

    return kind === 'image'
      ? host
      : host.replace(/<img[^>]*>/u, '').replace('<studio-media', '<studio-media data-media="video"');
  };
  const page = await taggedPageOf(
    t,
    [
      mediaOf('image', 'w-[160px]'),
      mediaOf('image', 'w-[160px]', 'contain'),
      mediaOf('image', 'aspect-[16/9] w-[160px] object-contain'),
      mediaOf('image', 'h-[64px] w-[192px] [&_img]:h-full! [&_img]:object-contain! [&>img]:object-left'),
      mediaOf('video', 'w-[160px]'),
      mediaOf('video', 'aspect-square w-[160px]'),
    ]
      .map((html) => `<div>${html}</div>`)
      .join(''),
  );
  const drawn = await page.locator('studio-media[data-media], img').evaluateAll((all) =>
    all.map((media) => {
      const { objectFit, objectPosition } = getComputedStyle(media);

      return [media.offsetWidth, media.offsetHeight, objectFit, objectPosition];
    }),
  );

  assert.deepEqual(
    drawn.map(([width, height]) => [width, height]),
    [
      [160, 120],
      [160, 120],
      [160, 90],
      [192, 64],
      [160, 120],
      [160, 160],
    ],
  );
  assert.deepEqual(
    drawn.slice(0, 4).map(([, , fit]) => fit),
    ['cover', 'contain', 'contain', 'contain'],
  );
  assert.equal(drawn[3][3], '0% 50%');
});
