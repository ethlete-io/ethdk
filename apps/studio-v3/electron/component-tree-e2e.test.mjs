import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { commentOf, messageWithCommentsOf } from './comments.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import { openRowsIn, pageTreesIn } from './fixtures/explorer-rows.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
process.env['STUDIO_V3_SDK_ALIKE_LOG'] = '1';

const part = (dir, id, { name, tag, html, page, css = '', source }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify({ name, tag, page }),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: `:host { display: block; padding: 24px; }${css}`,
  ...(source && { [`${dir}/${id}/${id}.component.ts`]: source }),
});

const ONE_DEVICE_CSS =
  ' .schmal { display: none; } @media (max-width: 600px) { .schmal { display: block; } .breit { display: none; } }';

const DRAWING_PADDING = 24;
const INNER_WORDS = { stand: 'Bereit zur Abholung', ort: 'Gemeindesaal' };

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
        html: '<h1>Annahme</h1><div studio-component-auftrag></div><p class="breit">Bis 18 Uhr</p><p class="schmal">Anruf genügt</p><div class="schmal"><p studio-component-telefon></p></div><button et-button type="button">Termin</button><button et-button class="schmal" type="button" size="sm">Anrufen</button><button et-button type="button" [variant]="druckArt">Drucken</button><button et-button type="button" [variant]="teilArt">Teilen</button>',
        source:
          "export class Annahme { protected readonly druckArt = 'transparent'; protected readonly teilArt = 'transparent'; }",
      }),
      ...part('components', 'auftrag', {
        name: 'Auftrag',
        tag: 'div',
        html: '<h2>Kette gerissen</h2><p studio-component-stand></p><button et-button type="button" size="lg">Rückruf</button>',
      }),
      ...part('components', 'telefon', { name: 'Telefon', tag: 'p', html: '<b>Montag bis Samstag</b>' }),
      ...part('components', 'stand', { name: 'Stand', tag: 'p', html: '<b>Bereit zur Abholung</b>' }),
      'pages/preise/page.json': JSON.stringify({ free: true, name: 'Preise', split: true }),
      'pages/preise/content.html':
        '<section data-section="liste" data-name="Liste"><h1>Preise</h1><div style="height: 2600px"></div><div studio-component-auftrag></div><button et-button type="button" variant="outline">Liste laden</button></section>',
      'pages/preise/content.css': '',
    },
    rows: ['Auftrag 2 Seiten', 'Stand 2 Seiten', 'Telefon Startseite', 'Button 2 Seiten'],
    levels: ['1', '2', '1', '1'],
    used: [
      { label: 'Startseite · Annahme', words: 'Kette gerissen' },
      { label: 'Preise · Liste', words: 'Kette gerissen' },
    ],
    phoneOnly: { name: 'Telefon', words: 'Montag bis Samstag' },
    jump: { component: 'auftrag', name: 'Auftrag' },
    inner: { component: 'stand', name: 'Stand' },
    sdkUsed: {
      labels: ['Startseite · Annahme', 'Preise · Liste'],
      words: 'Liste laden',
      marks: ['Rückruf', 'Liste laden'],
      onPhone: ['Rückruf', 'Termin', 'Anrufen', 'Drucken', 'Teilen'],
      context: 'Preise › Liste › Button (2 Stellen)',
    },
    contexts: { auftrag: 'Auftrag', stand: 'Auftrag › Stand' },
    edited: { file: 'components/auftrag/auftrag.html', text: 'Rückruf' },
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
        html: '<h1>Proben</h1><article studio-component-abend></article><p class="breit">Gäste willkommen</p><p class="schmal">Heute offen</p><div class="schmal"><div style="height: 2400px"></div><p studio-component-heute></p></div><a et-button href="#">Mitsingen</a><div etMenu><button et-button etMenuTrigger type="button" variant="outline">Mehr</button><ng-template etMenuSurface><et-menu><button et-menu-item type="button">Noten</button></et-menu></ng-template></div><button et-button type="button" size="sm" data-only="phone">Anrufen</button>',
      }),
      ...part('components', 'abend', {
        name: 'Probenabend',
        tag: 'article',
        html: '<h2>Dienstag</h2><p studio-component-ort></p>',
      }),
      ...part('components', 'heute', { name: 'Treffpunkt', tag: 'p', html: '<b>Hintereingang</b>' }),
      ...part('components', 'ort', { name: 'Ort', tag: 'p', html: '<b>Gemeindesaal</b>' }),
    },
    rows: ['Probenabend', 'Ort', 'Treffpunkt', 'Button', 'Menu'],
    levels: ['1', '2', '1', '1', '1'],
    used: [{ label: 'Startseite · Proben', words: 'Dienstag' }],
    phoneOnly: { name: 'Treffpunkt', words: 'Hintereingang' },
    jump: { component: 'abend', name: 'Probenabend' },
    inner: { component: 'ort', name: 'Ort' },
    sdkUsed: {
      labels: ['Startseite · Proben'],
      words: 'Mitsingen',
      marks: ['Mitsingen', 'Mehr', 'Anrufen'],
      onPhone: ['Mitsingen', 'Mehr', 'Anrufen'],
      context: 'Startseite › Proben › Button (3 Stellen)',
    },
    contexts: { abend: 'Probenabend', ort: 'Probenabend › Ort' },
    edited: { file: 'elements/proben/proben.html', text: 'Mitsingen' },
    opened: 'Mehr',
    only: { desktop: 'Gäste willkommen', phone: 'Heute offen' },
    section: { id: 'proben', name: 'Proben' },
  },
];

for (const {
  name,
  files,
  rows,
  levels,
  jump,
  inner,
  used: usedOn,
  phoneOnly,
  sdkUsed,
  contexts,
  edited,
  opened,
} of PRODUCTS) {
  test(
    `the ${name}: „Komponenten“ lists each component nested, a component under „Aufbau“ leads to its entry, an SDK part shows its drawings and leads to each of its uses`,
    { timeout: 300_000 },
    async (t) => {
      const { page, product, canvas, errors, output } = await openProduct(t, files);
      const shot = (at) => shotDir && page.screenshot({ path: join(shotDir, `${name.split(' ')[0]}-${at}.png`) });
      const entries = page.locator('et-tree[aria-label="Komponenten"] [role="treeitem"]');
      const shown = async () => (await entries.allInnerTexts()).map((text) => text.replace(/\s+/gu, ' ').trim());
      await waitFor(async () => (await shown()).length === rows.length, 'the entries', 60_000);
      assert.deepEqual(await shown(), rows);
      assert.deepEqual(await entries.evaluateAll((all) => all.map((row) => row.ariaLevel)), levels);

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
      const alone = (id) => page.frameLocator('iframe').locator(`[data-frame-box^="drawing-${id}-"]`).first();
      await used.first().click();
      await alone(jump.component).waitFor({ timeout: 30_000 });
      assert.ok((await marked(tree)).includes(jump.name));
      assert.equal(await marked(outline), '');
      await shot('jump');
      const scrolling = () =>
        page
          .locator('[data-section-body]')
          .evaluateAll((all) =>
            all
              .filter((body) => body.scrollHeight > body.clientHeight)
              .map((body) => body.closest('[data-section-stack]').dataset.sectionStack),
          );
      await outline.locator('[role="treeitem"]').first().waitFor({ timeout: 30_000 });
      await waitFor(async () => !(await scrolling()).length, 'no section scrolls while all fit', 20_000);

      await entries.filter({ hasText: inner.name }).last().locator('.et-tree-node-label').click();
      await alone(inner.component).waitFor({ timeout: 30_000 });
      assert.ok((await marked(tree)).includes(inner.name));

      // Ordering: a drawing that looks like "Default" leaves only a view opened after the comparison.
      await waitFor(() => /sdk-alike \{"part":"button"/u.test(output()), 'the compared drawings', 90_000);
      await page.waitForTimeout(1000);
      await entries.filter({ hasText: 'Button' }).last().locator('.et-tree-node-label').click();
      const boxes = canvas().locator('[data-frame-box^="drawing-sdk-button-"]');
      const drawn = boxes.locator('[data-drawing]:not([inert] *)');
      const names = page.locator('[data-chip^="drawing-sdk-button-"]');
      const drawingsShown = async () => {
        await waitFor(
          async () => {
            const count = await boxes.count();

            return count > 1 && (await drawn.count()) === count && (await names.count()) === count;
          },
          'a name and a drawing in each frame',
          60_000,
        );
        const shownNames = (await names.allInnerTexts()).map((text) => text.trim());
        assert.ok(shownNames.every(Boolean));
        assert.equal(new Set(shownNames).size, shownNames.length, `each name once: ${shownNames}`);

        return shownNames;
      };
      const drawingNames = await drawingsShown();
      const alsoDefault = (await drawn.first().getAttribute('data-use-also')) ?? '';
      const namedAtDefault = alsoDefault.replace('Default = ', '').split(' · ');
      for (const [left, values] of [
        ['Icon alignment', 'Start, End'],
        ['Stretch contents', 'Aus, An'],
      ]) {
        assert.ok(!drawingNames.includes(left), `${left} looks like "Default" and is not drawn`);
        assert.ok(namedAtDefault.includes(`${left}: ${values}`), `"Default" names ${left}: ${alsoDefault}`);
      }
      assert.equal(await canvas().locator('[data-alone-missing]').count(), 0);
      assert.ok((await marked(tree)).includes('Button'));
      await page.getByText('/ Button', { exact: true }).waitFor();
      await page.waitForTimeout(1000);
      await shot('sdk');

      const usedTree = page.locator('et-tree[aria-label="Verwendet"]');
      const markIn = (device, words) =>
        page
          .frameLocator('iframe')
          .locator(`[data-frame-box="page:${device}"]`)
          .filter({ hasText: words })
          .locator('.outline-et-tone-brand-fill');
      const marksAre = (device, words) =>
        waitFor(
          async () => {
            const frame = page.frameLocator('iframe').locator(`[data-frame-box="page:${device}"]`);
            const marks = await markIn(device, '').all();
            const boxes = await Promise.all(marks.map((mark) => mark.boundingBox()));
            const wanted = await Promise.all(
              words.map((text) => frame.getByText(text, { exact: true }).first().boundingBox()),
            );
            const holds = (outer, inner) =>
              outer &&
              inner &&
              outer.x <= inner.x + 1 &&
              outer.y <= inner.y + 1 &&
              outer.x + outer.width >= inner.x + inner.width - 1 &&
              outer.y + outer.height >= inner.y + inner.height - 1;

            return (
              boxes.length === words.length &&
              wanted.every((box, at) => holds(boxes[at], box) && boxes[at].height < box.height * 4)
            );
          },
          `the mark on ${words.join(', ')}`,
          15_000,
        );
      const contextIs = (text) => page.getByText(`Im Kontext: ${text}`, { exact: true }).waitFor({ timeout: 15_000 });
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
      const sdkRows = usedTree.locator('[role="treeitem"]');
      assert.deepEqual(
        (await sdkRows.allInnerTexts()).map((text) => text.trim()),
        sdkUsed.labels,
      );
      await sdkRows.last().locator('.et-tree-node-label').click();
      await waitFor(() => isInView('desktop', sdkUsed.words), 'the place of the SDK part comes into view', 30_000);
      await contextIs(sdkUsed.context);
      await marksAre('desktop', sdkUsed.marks);
      const view = await page.locator('iframe').first().boundingBox();
      const lastMark = await markIn('desktop', '').last().boundingBox();
      const firstMark = await markIn('desktop', '').first().boundingBox();
      assert.ok(firstMark.y >= view.y && lastMark.y + lastMark.height <= view.y + view.height, 'all marks are in view');
      const pageBox = await canvas().locator('[data-frame-box="page:desktop"]').boundingBox();
      const pageEnd = pageBox.y + pageBox.height;
      assert.ok(
        pageEnd > view.y + view.height / 2,
        `the view moves only as far as needed, the page ends at ${pageEnd}`,
      );
      await shot('sdk-place');
      await open({ name: 'Button' });
      await sdkRows.first().locator('.et-tree-node-label').click();
      await marksAre('phone', sdkUsed.onPhone);
      await shot('sdk-place-phone');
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
          await contextIs(`${label.replace(' · ', ' › ')} › ${contexts[one.component]}`);
          if (one === inner) await marksAre('desktop', [INNER_WORDS[one.component]]);
          await shot(`place-${one.component}-${usedOn.findIndex((use) => use.label === label)}`);
          assert.equal(await usedTree.count(), 0);
        }
      }
      assert.deepEqual(await page.evaluate(() => window.emptySeen), [], '„Aufbau“ says nothing while it loads');
      await open(phoneOnly);
      await outline.locator('[role="treeitem"]').first().waitFor({ timeout: 30_000 });
      const deviceSwitch = (label) => page.getByRole('radio', { name: label, exact: true });
      assert.equal(await deviceSwitch('Mobil').getAttribute('aria-checked'), 'true', 'it is drawn on the phone');
      assert.ok(await deviceSwitch('Desktop').isDisabled(), 'there is no drawing on desktop');
      await shot('used-phone-list');
      await usedTree.locator('.et-tree-node-label').first().click();
      await waitFor(async () => (await marked(outline)).includes(phoneOnly.name), 'the phone place is marked', 30_000);
      assert.equal(await page.getByRole('radio', { name: 'Mobil', exact: true }).getAttribute('aria-checked'), 'true');
      await waitFor(() => isInView('phone', phoneOnly.words), 'the phone place comes into view', 10_000);
      await page.evaluate(async () => {
        for (let frame = 0; frame < 10; frame++) await new Promise(requestAnimationFrame);
      });
      assert.ok(await isInView('phone', phoneOnly.words), 'the mark leaves the phone place in view');
      await shot('used-phone');

      await entries.filter({ hasText: 'Button' }).last().locator('.et-tree-node-label').click();
      assert.deepEqual(await drawingsShown(), drawingNames);
      assert.equal(await outline.count(), 0);
      assert.equal(await page.getByLabel('Gerät', { exact: true }).count(), 0);
      const at = await drawn.first().boundingBox();
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
      await page.getByRole('textbox', { name: 'Kommentar', exact: true }).fill('Größer');
      await shot('sdk-comment');
      await page.keyboard.press('Enter');
      const stored = await waitFor(async () => {
        const [file] = await readdir(join(product, 'comments')).catch(() => []);

        return file && JSON.parse(await readFile(join(product, 'comments', file), 'utf8'));
      }, 'the comment');
      assert.equal(stored.optionName, drawingNames[0], 'the comment names its drawing');
      assert.equal(stored.section, 'Button', 'the comment names the component');
      await page.waitForTimeout(500);
      await shot('sdk-pin');
      assert.deepEqual(await drawingsShown(), drawingNames);

      if (opened) {
        await entries.filter({ hasText: 'Menu' }).locator('.et-tree-node-label').click();
        const menu = canvas().locator('[data-frame-box^="drawing-sdk-menu-"]');
        const trigger = menu.locator('[data-drawing] button').filter({ hasText: opened }).first();
        await trigger.waitFor({ timeout: 60_000 });
        assert.equal(await menu.count(), 1);
        const widthOf = async (locator) => (await locator.boundingBox()).width;
        const drawnWidth = async () =>
          Math.max(await widthOf(trigger), await widthOf(menu.locator('.et-overlay-runtime-pane').first()));
        await waitFor(
          async () => {
            const scale = (await widthOf(menu)) / (await menu.evaluate((frame) => frame.offsetWidth));

            return (await widthOf(menu)) - (await drawnWidth()) < 2 * DRAWING_PADDING * scale + 4;
          },
          'the frame is as wide as what it draws',
          10_000,
        );
        await page.waitForTimeout(500);
        await shot('sdk-menu');
        await entries.filter({ hasText: 'Button' }).last().locator('.et-tree-node-label').click();
        assert.deepEqual(await drawingsShown(), drawingNames);
      }

      const inCanvas = await (await canvas().locator('body').elementHandle()).ownerFrame();
      await inCanvas.evaluate(() => {
        window.wasMissing = false;
        const look = () => {
          window.wasMissing ||= !!document.querySelector('[data-alone-missing]');
          requestAnimationFrame(look);
        };
        look();
      });
      // The canvas draws the page anew before Studio tells it the new places.
      await page.evaluate(() => {
        const send = MessagePort.prototype.postMessage;
        MessagePort.prototype.postMessage = function (...message) {
          setTimeout(() => send.apply(this, message), 1000);
        };
      });
      const template = join(product, edited.file);
      const before = await readFile(template, 'utf8');
      await writeFile(template, `<p>Neu</p>${before.replace(edited.text, `${edited.text} neu`)}`);
      const areEdited = async () => (await drawn.allInnerTexts()).every((text) => text.includes(`${edited.text} neu`));
      await waitFor(areEdited, 'the drawings follow the edit', 30_000);
      await page.waitForTimeout(4000);
      assert.ok(await areEdited());
      assert.deepEqual(await drawingsShown(), drawingNames);
      assert.equal(await inCanvas.evaluate(() => window.wasMissing), false);
      await shot('sdk-edited');
      assert.deepEqual(errors, []);
    },
  );
}

for (const { name, files, jump } of PRODUCTS) {
  test(
    `the ${name}: a comment on a drawing of an SDK component names that component, its variant and its state`,
    { timeout: 180_000 },
    async (t) => {
      const { page, product, canvas, pick } = await openProduct(t, files);
      await pick('Button');
      const boxes = canvas().locator('[data-frame-box^="drawing-sdk-button-"]');
      const drawing = boxes.locator('[data-drawing]').first();
      await drawing.waitFor({ timeout: 60_000 });
      await page.waitForTimeout(1000);
      const variant = (await page.locator('[data-chip^="drawing-sdk-button-"]').first().innerText()).trim();
      const row = drawing.locator('tr').last();
      const headings = await row.evaluate((element) => {
        const { rows } = element.closest('table');

        return [element.querySelector('th'), rows[0].cells[2]].map(({ textContent }) => textContent.trim());
      });
      assert.ok(headings.every(Boolean));
      const at = await row.locator('td').nth(1).boundingBox();
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
      await page.getByRole('textbox', { name: 'Kommentar', exact: true }).fill('Größer');
      await page.keyboard.press('Enter');
      const stored = await waitFor(async () => {
        const [file] = await readdir(join(product, 'comments')).catch(() => []);

        return file && JSON.parse(await readFile(join(product, 'comments', file), 'utf8'));
      }, 'the comment');
      assert.deepEqual([stored.sdk?.part, stored.componentId], ['button', undefined]);
      assert.deepEqual(stored.sdk.drawn, headings);
      const told = messageWithCommentsOf('', [commentOf(stored)]);
      t.diagnostic(told);
      assert.ok(
        told.includes(
          `Stand „${variant}“, SDK-Komponente button (${headings.join(' · ')}), Breite 1280, Bereich Button,`,
        ),
        told,
      );
      const pin = page.locator('[data-pin]');
      const isOnItsCell = async () => {
        const [box, cell] = [await pin.boundingBox(), await row.locator('td').nth(1).boundingBox()];

        return !!box && !!cell && box.x < cell.x + cell.width && box.x + box.width > cell.x;
      };
      await waitFor(isOnItsCell, 'the comment on its drawing', 20_000);
      if (shotDir) await page.screenshot({ path: join(shotDir, `${name.split(' ')[0]}-sdk-comment.png`) });
      await pick(jump.name);
      await waitFor(async () => (await pin.count()) === 0, 'the other component without the comment', 30_000);
      await pick('Button');
      await waitFor(isOnItsCell, 'the comment on its drawing again', 30_000);
    },
  );
}

const DEEP = [
  {
    name: 'workshop form',
    files: {
      'pages/start/page.html': '<main studio-element-anfrage data-section="anfrage" data-name="Anfrage"></main>',
      ...part('elements', 'anfrage', {
        name: 'Anfrage',
        tag: 'main',
        page: 'start',
        html: '<h1>Anfrage</h1><div studio-component-termin></div><et-form-field><et-label>Name</et-label><et-input placeholder="Ihr Name" /></et-form-field>',
      }),
      ...part('components', 'termin', {
        name: 'Termin',
        tag: 'div',
        html: '<h2>Wann passt es?</h2><et-form-field><et-label>Ort</et-label><et-input placeholder="Ihr Ort" /></et-form-field>',
      }),
    },
    rows: ['1 Termin', '1 Form field', '2 Input'],
    deep: {
      at: 2,
      name: 'Input',
      part: 'forms/input',
      shows: 'input[placeholder^="Ihr "]',
      used: ['Startseite · Anfrage'],
    },
    changed: {
      file: 'components/termin/termin.html',
      html: '<h2>Wann passt es?</h2><button et-button type="button">Wählen</button>',
      rows: ['1 Termin', '2 Button', '1 Form field', '2 Input'],
      marked: 3,
    },
  },
  {
    name: 'fixture list',
    files: {
      'pages/start/page.html': '<main studio-element-spiele data-section="spiele" data-name="Spiele"></main>',
      ...part('elements', 'spiele', {
        name: 'Spiele',
        tag: 'main',
        page: 'start',
        html: '<h1>Spiele</h1><et-scrollable><article studio-component-spiel></article></et-scrollable><a et-button href="#">Alle Spiele</a>',
      }),
      ...part('components', 'spiel', {
        name: 'Spiel',
        tag: 'article',
        html: '<h2>Heim gegen Gast</h2><a et-button href="#">Anfahrt</a>',
      }),
    },
    rows: ['1 Spiel', '1 Button', '1 Scrollable'],
    deep: {
      at: 1,
      name: 'Button',
      part: 'button',
      shows: 'td a:has-text("Alle Spiele")',
      used: ['Startseite · Spiele'],
    },
    component: { at: 0, id: 'spiel', renamed: 'Begegnung' },
    changed: {
      file: 'elements/spiele/spiele.html',
      html: '<h1>Spiele</h1><et-scrollable><article studio-component-spiel></article></et-scrollable>',
      rows: ['1 Spiel', '2 Button', '1 Scrollable'],
      marked: 1,
    },
  },
];

for (const { name, files, rows, deep, component, changed } of DEEP) {
  test(
    `the ${name}: each part has one row, it opens like any other and stays marked when the part moves`,
    { timeout: 300_000 },
    async (t) => {
      const { page, product, canvas, errors } = await openProduct(t, files);
      const shot = (at) => shotDir && page.screenshot({ path: join(shotDir, `${name.split(' ')[0]}-${at}.png`) });
      const entries = page.locator('et-tree[aria-label="Komponenten"] [role="treeitem"]');
      const shown = () =>
        entries.evaluateAll((all) =>
          all.map((row) => `${row.ariaLevel} ${row.querySelector('.et-tree-node-label').textContent.trim()}`),
        );
      const marked = () =>
        entries.evaluateAll((all) => all.flatMap((row, at) => (row.ariaSelected === 'true' ? [at] : [])));
      const rowsAre = (wanted) =>
        waitFor(async () => JSON.stringify(await shown()) === JSON.stringify(wanted), `the rows ${wanted}`, 60_000);
      await entries.first().waitFor({ timeout: 60_000 });
      await page.waitForTimeout(1000);
      await shot('list');
      await rowsAre(rows);

      if (component) {
        await entries.nth(component.at).locator('.et-tree-node-label').click();
        await canvas().locator(`[data-frame-box^="drawing-${component.id}-"]`).first().waitFor({ timeout: 30_000 });
        assert.deepEqual(await marked(), [component.at]);

        const nameFile = join(product, `components/${component.id}/${component.id}.json`);
        const written = await readFile(nameFile, 'utf8');
        await writeFile(nameFile, JSON.stringify({ ...JSON.parse(written), name: component.renamed }));
        await rowsAre(rows.map((row, at) => (at === component.at ? `${row.split(' ')[0]} ${component.renamed}` : row)));
        assert.deepEqual(await marked(), [component.at]);
        await shot('renamed');
        await writeFile(nameFile, written);
        await rowsAre(rows);
      }

      await entries.nth(deep.at).locator('.et-tree-node-label').click();
      const boxes = canvas().locator(`[data-frame-box^="drawing-sdk-${deep.part}-"]`);
      const drawn = boxes.locator('[data-drawing]:not([inert] *)').filter({ has: canvas().locator(deep.shows) });
      await waitFor(
        async () => {
          const count = await boxes.count();

          return count > 0 && (await drawn.count()) === count;
        },
        'the part as its page uses it in each of its drawings',
        60_000,
      );
      await page.getByText(`/ ${deep.name}`, { exact: true }).waitFor();
      assert.deepEqual(await marked(), [deep.at]);
      assert.deepEqual(await shown(), rows);
      const used = page.locator('et-tree[aria-label="Verwendet"] [role="treeitem"]');
      assert.deepEqual(
        (await used.allInnerTexts()).map((text) => text.trim()),
        deep.used,
      );
      await page.waitForTimeout(500);
      await shot('deep');

      const at = await drawn.first().boundingBox();
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
      await page.getByRole('textbox', { name: 'Kommentar', exact: true }).fill('Größer');
      await page.keyboard.press('Enter');
      const stored = await waitFor(async () => {
        const [file] = await readdir(join(product, 'comments')).catch(() => []);

        return file && JSON.parse(await readFile(join(product, 'comments', file), 'utf8'));
      }, 'the comment');
      assert.equal(stored.section, deep.name, 'the comment names the component');

      await writeFile(join(product, changed.file), changed.html);
      await rowsAre(changed.rows);
      await waitFor(
        async () => JSON.stringify(await marked()) === JSON.stringify([changed.marked]),
        'the open part stays marked where it stands now',
        30_000,
      );
      await shot('changed');
      assert.deepEqual(errors, []);
    },
  );
}

const FED = {
  repeats:
    '<ul>@for (one of stuecke(); track one.titel) {<li>{{ one.titel }}</li>}</ul><div>@for (one of saal(); track one.titel) {<p studio-component-reihe></p>}</div><div>@for (one of fotos(); track one.titel) {<studio-media kind="image" [asset]="one.bild" purpose="Foto" aspect="1:1"></studio-media>}</div>',
  files: {
    ...Object.fromEntries(
      Object.entries({ stuecke: 'Stücke', saal: 'Saal', fotos: 'Fotos' }).map(([id, name]) => [
        `data/${id}.json`,
        JSON.stringify({
          name,
          fields: { titel: 'Titel', bild: 'Bild' },
          rows: ['Abendlied', 'Kanon'].map((titel) => ({ titel, bild: '' })),
        }),
      ]),
    ),
    ...part('components', 'reihe', { name: 'Reihe', tag: 'p', html: '<b>Platz</b>' }),
  },
};

for (const { name, files, only, section } of PRODUCTS.slice(1)) {
  test(
    `the ${name}: „Aufbau“ lists one device, the switch and a click on a frame change it, a row marks on it`,
    { timeout: 300_000 },
    async (t) => {
      const template = `elements/${section.id}/${section.id}.html`;
      const { page, canvas } = await openProduct(t, {
        ...files,
        ...FED.files,
        [template]: `${files[template]}${FED.repeats}`,
      });
      const shot = (at) => shotDir && page.screenshot({ path: join(shotDir, `${name.split(' ')[0]}-${at}.png`) });
      const tree = pageTreesIn(page);
      const row = (label) => tree.locator(`.et-tree-node-label [title="${label}"]`);
      const device = (label) => page.getByRole('radio', { name: label, exact: true });
      const markedRow = async () =>
        (await tree.locator('[role="treeitem"][aria-selected="true"] .et-tree-node-label span[title]').allInnerTexts())
          .join()
          .trim();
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
      await canvas()
        .locator('[data-frame-box="page:phone"] .outline-et-tone-brand-fill:not([data-set-outline])')
        .waitFor({ timeout: 20_000 });
      await shot('mobil');

      await clickFrame('desktop');
      await lists(only.desktop, only.phone);
      assert.equal(await device('Desktop').getAttribute('aria-checked'), 'true');
      await clickFrame('phone');
      await lists(only.phone, only.desktop);
      assert.equal(await device('Mobil').getAttribute('aria-checked'), 'true');
      assert.equal(await markedRow(), section.name);

      const setName = tree.locator('[data-row-set="stuecke"]');
      assert.equal(await setName.count(), 1);
      assert.deepEqual(
        (await tree.locator('[data-row-set]').allInnerTexts()).map((text) => text.trim()),
        ['Stücke', 'Saal', 'Fotos'],
      );
      const fold = page.locator('[data-section-stack="daten"] button[aria-expanded]').first();
      await fold.click();
      await waitFor(async () => (await fold.getAttribute('aria-expanded')) === 'false', '„Daten“ is folded', 5_000);
      await shot('set-row');
      for (let step = 0; step < 4; step++) await page.keyboard.press('+');
      await setName.click();
      await page.locator('[data-data-entry="stuecke"][aria-current="true"]').waitFor({ timeout: 20_000 });
      const chosen = page.locator('et-tree[aria-label="Daten"] [aria-selected="true"]');
      assert.equal((await chosen.innerText()).trim(), 'Stücke');
      const places = page.locator('et-tree[aria-label="Verwendet"] .et-tree-node-label');
      assert.deepEqual(
        (await places.allInnerTexts()).map((text) => text.trim()),
        [`Startseite · ${section.name}`],
      );
      await shot('set-open');
      await places.first().click();
      await waitFor(async () => (await markedRow()).startsWith(section.name), 'the place is marked', 20_000);
      assert.equal(await page.locator('[data-data-entry]').count(), 0);
      await waitFor(
        async () => {
          const frame = canvas().locator('[data-frame-box="page:phone"]');
          const [box, around, view] = [
            await frame.locator('[data-set="stuecke"]').first().boundingBox(),
            await frame.boundingBox(),
            await page.locator('iframe').first().boundingBox(),
          ];

          return [around, view].every(
            (outer) => box && box.y >= outer.y - 1 && box.y + box.height <= outer.y + outer.height + 1,
          );
        },
        'the entries of the set come into view',
        10_000,
      );
      await shot('set-place');
    },
  );
}
