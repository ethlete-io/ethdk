import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import { openRowsIn, pageTreesIn } from './fixtures/explorer-rows.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];

const part = (dir, id, { name, tag, html, page, css = '' }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify({ name, tag, page }),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: `:host { display: block; padding: 24px; }${css}`,
});

const ONE_DEVICE_CSS =
  ' .schmal { display: none; } @media (max-width: 600px) { .schmal { display: block; } .breit { display: none; } }';

const PRODUCTS = [
  {
    name: 'repair shop with two pages',
    files: {
      'pages/start/page.html': '<main studio-element-annahme data-section="annahme" data-name="Annahme"></main>',
      ...part('elements', 'annahme', {
        name: 'Annahme',
        tag: 'main',
        page: 'start',
        css: ONE_DEVICE_CSS,
        html: '<h1>Annahme</h1><div studio-component-auftrag></div><p class="breit">Bis 18 Uhr</p><p class="schmal">Anruf genügt</p><div class="schmal"><p studio-component-telefon></p></div><button et-button type="button">Termin</button>',
      }),
      ...part('components', 'auftrag', {
        name: 'Auftrag',
        tag: 'div',
        html: '<h2>Kette gerissen</h2><p studio-component-stand></p>',
      }),
      ...part('components', 'telefon', { name: 'Telefon', tag: 'p', html: '<b>Montag bis Samstag</b>' }),
      ...part('components', 'stand', { name: 'Stand', tag: 'p', html: '<b>Bereit zur Abholung</b>' }),
      'pages/preise/page.json': JSON.stringify({ free: true, name: 'Preise', split: true }),
      'pages/preise/content.html':
        '<section data-section="liste" data-name="Liste"><h1>Preise</h1><div style="height: 2600px"></div><div studio-component-auftrag></div></section>',
      'pages/preise/content.css': '',
    },
    rows: ['Auftrag 2 Seiten', 'Stand 2 Seiten', 'Telefon Startseite', 'Button Startseite'],
    used: [
      { label: 'Startseite · Annahme', words: 'Kette gerissen' },
      { label: 'Preise · Liste', words: 'Kette gerissen' },
    ],
    phoneOnly: { name: 'Telefon', words: 'Montag bis Samstag' },
    jump: { component: 'auftrag', name: 'Auftrag' },
    inner: { component: 'stand', name: 'Stand' },
    only: { desktop: 'Bis 18 Uhr', phone: 'Anruf genügt' },
    section: { id: 'annahme', name: 'Annahme' },
  },
  {
    name: 'choir',
    files: {
      'pages/start/page.html': '<main studio-element-proben data-section="proben" data-name="Proben"></main>',
      ...part('elements', 'proben', {
        name: 'Proben',
        tag: 'main',
        page: 'start',
        css: ONE_DEVICE_CSS,
        html: '<h1>Proben</h1><article studio-component-abend></article><p class="breit">Gäste willkommen</p><p class="schmal">Heute offen</p><div class="schmal"><div style="height: 2400px"></div><p studio-component-heute></p></div><a et-button href="#">Mitsingen</a>',
      }),
      ...part('components', 'abend', {
        name: 'Probenabend',
        tag: 'article',
        html: '<h2>Dienstag</h2><p studio-component-ort></p>',
      }),
      ...part('components', 'heute', { name: 'Treffpunkt', tag: 'p', html: '<b>Hintereingang</b>' }),
      ...part('components', 'ort', { name: 'Ort', tag: 'p', html: '<b>Gemeindesaal</b>' }),
    },
    rows: ['Probenabend', 'Ort', 'Treffpunkt', 'Button'],
    used: [{ label: 'Startseite · Proben', words: 'Dienstag' }],
    phoneOnly: { name: 'Treffpunkt', words: 'Hintereingang' },
    jump: { component: 'abend', name: 'Probenabend' },
    inner: { component: 'ort', name: 'Ort' },
    only: { desktop: 'Gäste willkommen', phone: 'Heute offen' },
    section: { id: 'proben', name: 'Proben' },
  },
];

for (const { name, files, rows, jump, inner, used: usedOn, phoneOnly } of PRODUCTS) {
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
      assert.deepEqual(await entries.evaluateAll((all) => all.map((row) => row.ariaLevel)), ['1', '2', '1', '1']);

      const outline = page.locator('et-tree[aria-label="Aufbau"]');
      const used = outline
        .locator('.et-tree-node-label')
        .filter({ has: page.getByRole('img', { name: 'Komponente' }) })
        .filter({ hasText: jump.name });
      await openRowsIn(page, jump.name);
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

      const usedTree = page.locator('et-tree[aria-label="Verwendet"]');
      const markIn = (device, words) =>
        page
          .frameLocator('iframe')
          .locator(`[data-frame-box="page:${device}"]`)
          .filter({ hasText: words })
          .locator('.outline-et-tone-brand-fill');
      const open = async ({ name }) => {
        await entries.filter({ hasText: name }).last().locator('.et-tree-node-label').click();
        await usedTree.waitFor({ timeout: 30_000 });
        assert.equal(await entries.count(), rows.length, `opening ${name} folds no row`);
      };
      const isInView = async (device, words) => {
        const frame = page.frameLocator('iframe').locator(`[data-frame-box="page:${device}"]`);
        const [box, around, view] = [
          await frame.getByText(words, { exact: true }).first().boundingBox(),
          await frame.boundingBox(),
          await page.locator('iframe').first().boundingBox(),
        ];

        return [around, view].every(
          (outer) => box && box.y >= outer.y - 1 && box.y + box.height <= outer.y + outer.height + 1,
        );
      };
      await page.evaluate(() => {
        const seen = (window.emptySeen = []);
        new MutationObserver(() => {
          const text = document.querySelector('et-tree[aria-label="Aufbau"]')?.textContent.trim();
          if (text?.startsWith('Nichts anzuzeigen')) seen.push(text);
        }).observe(document.body, { subtree: true, childList: true, characterData: true });
      });
      assert.equal(await usedTree.count(), 0);
      for (const one of [jump, inner]) {
        for (const { label, words } of usedOn) {
          await open(one);
          await outline.locator('[role="treeitem"]').first().waitFor({ timeout: 30_000 });
          const labels = (await usedTree.locator('[role="treeitem"]').allInnerTexts()).map((text) => text.trim());
          assert.deepEqual(
            labels,
            usedOn.map((use) => use.label),
          );
          await shot(`used-${one.component}`);
          await usedTree.locator('.et-tree-node-label').filter({ hasText: label }).click();
          await markIn('desktop', words).first().waitFor({ timeout: 30_000 });
          await waitFor(async () => (await marked(outline)).includes(jump.name), `${label} marks its place`, 20_000);
          await waitFor(() => isInView('desktop', words), `${label} brings its place into view`, 10_000);
          await shot(`place-${one.component}-${usedOn.findIndex((use) => use.label === label)}`);
          assert.equal(await usedTree.count(), 0);
        }
      }
      assert.deepEqual(await page.evaluate(() => window.emptySeen), [], '„Aufbau“ says nothing while it loads');
      await open(phoneOnly);
      await outline.getByText('Nichts anzuzeigen', { exact: true }).waitFor({ timeout: 30_000 });
      await shot('used-phone-list');
      await usedTree.locator('.et-tree-node-label').first().click();
      await waitFor(async () => (await marked(outline)).includes(phoneOnly.name), 'the phone place is marked', 30_000);
      assert.equal(await page.getByRole('radio', { name: 'Mobil', exact: true }).getAttribute('aria-checked'), 'true');
      await waitFor(() => isInView('phone', phoneOnly.words), 'the phone place comes into view', 10_000);
      await shot('used-phone');
    },
  );
}

for (const { name, files, only, section } of PRODUCTS) {
  test(
    `the ${name}: „Aufbau“ lists one device, the switch and a click on a frame change it, a row marks on it`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas } = await openProduct(t, files);
      const shot = (at) => shotDir && page.screenshot({ path: join(shotDir, `${name.split(' ')[0]}-${at}.png`) });
      const tree = pageTreesIn(page);
      const row = (label) => tree.locator(`.et-tree-node-label [title="${label}"]`);
      const device = (label) => page.getByRole('radio', { name: label, exact: true });
      const markedRow = async () =>
        (await tree.locator('[role="treeitem"][aria-selected="true"]').allInnerTexts()).join().trim();
      const lists = async (shown, hidden) => {
        await row(shown).waitFor({ timeout: 60_000 });
        await waitFor(async () => (await row(hidden).count()) === 0, `"${hidden}" is not listed`, 20_000);
      };
      const clickFrame = async (at) => {
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await page.waitForTimeout(800);
        const box = await canvas()
          .locator(`[data-frame-box="page:${at}"] [data-section="${section.id}"] h1`)
          .boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      };

      await openRowsIn(page, only.desktop);
      await lists(only.desktop, only.phone);
      assert.equal(await device('Desktop').getAttribute('aria-checked'), 'true');
      await shot('desktop');

      await row(only.desktop).click();
      await waitFor(async () => (await markedRow()) === only.desktop, 'the desktop row is marked', 20_000);
      await device('Mobil').click();
      await lists(only.phone, only.desktop);
      assert.equal(await markedRow(), section.name);

      await row(only.phone).click();
      await waitFor(async () => (await markedRow()) === only.phone, 'the phone row is marked', 20_000);
      await canvas().locator('[data-frame-box="page:phone"] .outline-et-tone-brand-fill').waitFor({ timeout: 20_000 });
      await shot('mobil');

      await clickFrame('desktop');
      await lists(only.desktop, only.phone);
      assert.equal(await device('Desktop').getAttribute('aria-checked'), 'true');
      await clickFrame('phone');
      await lists(only.phone, only.desktop);
      assert.equal(await device('Mobil').getAttribute('aria-checked'), 'true');
      assert.equal(await markedRow(), section.name);
    },
  );
}
