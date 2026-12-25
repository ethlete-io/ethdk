import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { freePort } from './fixtures/free-port.mjs';
import { FONTS_DIR, fontFileOf, fontNamed } from './fonts.mjs';
import { startHeadlessElectron } from './headless-electron.mjs';

const fixture = (path) => fileURLToPath(new URL(`./fixtures/${path}`, import.meta.url));

const WORKSHOP = fixture('video-logo-project/.ethlete/design/product-a');

const PAGE = `<section data-section="kopf" class="grid gap-[37px]">
  <h1 class="font-heading">Werkstatt</h1>
  <button et-button type="button">Termin</button>
  <img src="assets/logo.svg" alt="" />
  <ul>@for (one of leistungen(); track one.titel) {<li>{{ one.titel }}</li>}</ul>
</section>
`;

const writeWorkshop = async (product) => {
  await cp(WORKSHOP, product, { recursive: true });
  await rm(join(product, 'pages'), { recursive: true, force: true });
  const round = join(product, 'pages', 'start', 'layouts-round-1');
  for (const folder of [round, join(product, 'data')]) await mkdir(folder, { recursive: true });
  await writeFile(join(round, 'werkbank.html'), PAGE);
  await writeFile(join(round, 'werkbank.css'), '');
  await writeFile(join(round, 'werkbank.json'), JSON.stringify({ name: 'Werkbank', why: 'Klar.', recommended: true }));
  await writeFile(
    join(product, 'data', 'leistungen.json'),
    JSON.stringify({
      name: 'Leistungen',
      source: 'Aushang',
      fields: { titel: 'Titel' },
      rows: [{ titel: 'Reparatur' }, { titel: 'Verleih' }],
    }),
  );
};

const writeControlRoom = async (product) => {
  await cp(fixture('split-pages/lagerleitstand'), product, { recursive: true });
  await cp(join(WORKSHOP, 'start'), join(product, 'start'), { recursive: true });
  const file = fontFileOf(fontNamed('DM Sans'));
  await mkdir(join(product, 'assets', 'fonts'), { recursive: true });
  await cp(fileURLToPath(new URL(file, FONTS_DIR)), join(product, 'assets', 'fonts', file));
};

const textsOf = (looks) => looks.map(({ text }) => text);

const assertSdkButton = ([button]) => {
  assert.match(button.classes, /\bet-button\b/u);
  assert.notEqual(button.borderRadius, '0px');
};

const PRODUCTS = [
  {
    productId: 'product-a',
    optionId: 'werkbank',
    draws: 'SDK part, asset, data set, foundation and Tailwind class',
    write: writeWorkshop,
    parts: {
      section: '[data-section="kopf"]',
      heading: '[data-section="kopf"] h1',
      button: '[data-section="kopf"] button',
      image: '[data-section="kopf"] img',
      rows: '[data-section="kopf"] li',
    },
    check: ({ parts: { section, heading, button, image, rows }, fonts }, shownProduct) => {
      assert.equal(section[0].columnGap, '37px');
      assert.deepEqual(textsOf(rows), ['Reparatur', 'Verleih']);
      assertSdkButton(button);
      assert.ok(image[0].width > 0);
      assert.ok(image[0].src.includes(`${shownProduct}/assets/logo.svg`), image[0].src);
      assert.ok(
        fonts.some((family) => heading[0].fontFamily.includes(family)),
        `${heading[0].fontFamily}: ${fonts}`,
      );
    },
  },
  {
    productId: 'lagerleitstand',
    optionId: 'seite',
    draws: 'SDK parts, icons, class, own css, foundations and Tailwind class',
    write: writeControlRoom,
    parts: {
      heading: 'h1',
      icons: 'aside studio-icon',
      figures: '.kennzahl strong',
      late: '.status.spaet',
      numbers: '.nr',
      actions: '.einzelheit > div:last-child',
      button: '.einzelheit button',
      badge: 'et-badge',
    },
    check: ({ parts: { heading, icons, figures, late, numbers, actions, button, badge }, fonts }) => {
      assert.deepEqual(textsOf(heading), ['Alle · Aufträge']);
      assert.equal(icons.length, 6);
      for (const { maskImage } of icons) assert.match(maskImage, /^url\(/u);
      assert.deepEqual(textsOf(figures), ['2', '2', '2']);
      assert.deepEqual(textsOf(numbers), ['A-4711', 'A-4712', 'A-4713', 'A-4714', 'A-4715', 'A-4716']);
      assert.equal(late[0].color, 'rgb(179, 50, 43)');
      assert.equal(actions[0].columnGap, '12px');
      assertSdkButton(button);
      assert.match(badge[0].classes, /\bet-badge\b/u);
      assert.deepEqual(textsOf(badge), ['Zone A']);
      assert.ok(fonts.includes('DM Sans'), String(fonts));
      assert.match(heading[0].fontFamily, /DM Sans/u);
    },
  },
];

for (const { productId, optionId, draws, write, parts, check } of PRODUCTS) {
  test(
    `a page of the shown copy of ${productId} draws its ${draws} without the project`,
    { timeout: 120_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-shown-copy-'));
      const [project, shown, shotDir] = ['project', 'shown', 'shots'].map((name) => join(dir, name));
      const productOf = (root) => join(root, '.ethlete', 'design', productId);
      await mkdir(shotDir);
      await write(productOf(project));
      const { child, server } = await startHeadlessElectron(
        [fixture('shown-copy-run.mjs'), project, shown, shotDir, JSON.stringify({ productId, optionId, parts })],
        {
          env: {
            STUDIO_V3_PORT: String(await freePort()),
            XDG_CONFIG_HOME: join(dir, 'config'),
            STUDIO_V3_PROJECT: undefined,
          },
        },
      );
      t.after(async () => {
        child.kill('SIGKILL');
        server.kill('SIGTERM');
        await rm(dir, { recursive: true, force: true });
      });
      let output = '';
      child.stdout.on('data', (chunk) => (output += chunk));
      await new Promise((resolve) => child.once('exit', resolve));
      const line = output.split('\n').find((candidate) => candidate.startsWith('RESULT '));
      assert.ok(line, output);
      const { inProduct, inCopy, error } = JSON.parse(line.slice('RESULT '.length));
      assert.equal(error, undefined, error);
      console.log(`${productId}: product ${inProduct.ms} ms, copy ${inCopy.ms} ms ${JSON.stringify(inCopy)}`);

      const inProductPaths = JSON.stringify(inCopy.look).replaceAll(productOf(shown), productOf(project));
      assert.deepEqual(JSON.parse(inProductPaths), inProduct.look);
      check(inCopy.look, productOf(shown));
    },
  );
}
