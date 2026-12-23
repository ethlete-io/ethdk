import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];

const part = (dir, id, { name, tag, html, page }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify({ name, tag, page }),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: ':host { display: block; padding: 24px; }',
});

const PRODUCTS = [
  {
    name: 'repair shop with two pages',
    files: {
      'pages/start/page.html': '<main studio-element-annahme data-section="annahme" data-name="Annahme"></main>',
      ...part('elements', 'annahme', {
        name: 'Annahme',
        tag: 'main',
        page: 'start',
        html: '<h1>Annahme</h1><div studio-component-auftrag></div><p>Bis 18 Uhr</p><button et-button type="button">Termin</button>',
      }),
      ...part('components', 'auftrag', {
        name: 'Auftrag',
        tag: 'div',
        html: '<h2>Kette gerissen</h2><p studio-component-stand></p>',
      }),
      ...part('components', 'stand', { name: 'Stand', tag: 'p', html: '<b>Bereit zur Abholung</b>' }),
      'pages/preise/page.json': JSON.stringify({ free: true, name: 'Preise', split: true }),
      'pages/preise/content.html':
        '<section data-section="liste" data-name="Liste"><h1>Preise</h1><div studio-component-auftrag></div></section>',
      'pages/preise/content.css': '',
    },
    rows: ['Auftrag 2 Seiten', 'Stand 2 Seiten', 'Button Startseite'],
    jump: { component: 'auftrag', name: 'Auftrag' },
    inner: { component: 'stand', name: 'Stand' },
  },
  {
    name: 'choir',
    files: {
      'pages/start/page.html': '<main studio-element-proben data-section="proben" data-name="Proben"></main>',
      ...part('elements', 'proben', {
        name: 'Proben',
        tag: 'main',
        page: 'start',
        html: '<h1>Proben</h1><article studio-component-abend></article><p>Gäste willkommen</p><a et-button href="#">Mitsingen</a>',
      }),
      ...part('components', 'abend', {
        name: 'Probenabend',
        tag: 'article',
        html: '<h2>Dienstag</h2><p studio-component-ort></p>',
      }),
      ...part('components', 'ort', { name: 'Ort', tag: 'p', html: '<b>Gemeindesaal</b>' }),
    },
    rows: ['Probenabend', 'Ort', 'Button'],
    jump: { component: 'abend', name: 'Probenabend' },
    inner: { component: 'ort', name: 'Ort' },
  },
];

for (const { name, files, rows, jump, inner } of PRODUCTS) {
  test(
    `the ${name}: „Komponenten“ lists each component nested, a component under „Aufbau“ leads to its entry, an SDK part marks its place`,
    { timeout: 300_000 },
    async (t) => {
      const { page } = await openProduct(t, files);
      const shot = (at) => shotDir && page.screenshot({ path: join(shotDir, `${name.split(' ')[0]}-${at}.png`) });
      const entries = page.locator('et-tree[aria-label="Komponenten"] [role="treeitem"]');
      const shown = async () => (await entries.allInnerTexts()).map((text) => text.replace(/\s+/gu, ' ').trim());
      await waitFor(async () => (await shown()).length === rows.length, 'the entries', 60_000);
      assert.deepEqual(await shown(), rows);
      assert.deepEqual(await entries.evaluateAll((all) => all.map((row) => row.ariaLevel)), ['1', '2', '1']);

      const outline = page.locator('et-tree').filter({ hasText: 'Startseite' }).filter({ hasText: 'Aufbau' });
      const used = outline
        .locator('.et-tree-node-label')
        .filter({ has: page.getByRole('img', { name: 'Komponente' }) })
        .filter({ hasText: jump.name });
      await used.first().waitFor({ timeout: 60_000 });
      await shot('open');
      const marked = async (tree) => (await tree.locator('[aria-selected="true"]').allInnerTexts()).join();
      const tree = page.locator('et-tree[aria-label="Komponenten"]');
      const alone = (id) => page.frameLocator('iframe').locator(`[data-frame-box^="component-${id}:"]`).first();
      await used.first().click();
      await alone(jump.component).waitFor({ timeout: 30_000 });
      assert.ok((await marked(tree)).includes(jump.name));
      assert.equal(await marked(outline), '');
      await shot('jump');

      await entries.filter({ hasText: inner.name }).last().locator('.et-tree-node-label').click();
      await alone(inner.component).waitFor({ timeout: 30_000 });
      assert.ok((await marked(tree)).includes(inner.name));

      await entries.filter({ hasText: 'Button' }).locator('.et-tree-node-label').click();
      await page.frameLocator('iframe').locator('[data-frame-box^="page:"]').first().waitFor({ timeout: 30_000 });
      assert.ok((await marked(tree)).includes('Button'));
      await shot('sdk');
    },
  );
}
