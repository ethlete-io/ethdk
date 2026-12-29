import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { element, openProduct, squeezed } from './fixtures/split-canvas.mjs';
import { stepButtonsOf, workOf } from './fixtures/step-buttons.mjs';

const WISH = 'Bitte ein anderes Wort.';
const STOPPED = 'Und noch eins.';
const NOTE = 'Bitte größer.';

const PRODUCTS = {
  tischlerei: {
    id: 'arbeiten',
    row: 'Arbeiten',
    template: '<p>Aus Eiche <b>Esstisch</b></p>',
    holds: 'Aus Eiche',
    texts: ['Aus Eiche Esstisch', 'Aus Eiche Werkbank', 'Aus Eiche Regal'],
    files: {
      'pages/start/page.html': `<main style="width: 640px"><section studio-element-arbeiten data-section="arbeiten" data-name="Arbeiten"></section></main>
<section data-section="kontakt" data-name="Kontakt">Kontakt</section>`,
      'pages/start/page.css': '',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...element('arbeiten', {
        name: 'Arbeiten',
        tag: 'section',
        html: '<p>Aus Eiche <b>Esstisch</b></p>',
        css: ':host { display: block; padding: 24px; }',
      }),
    },
  },
  lagerleitstand: {
    id: 'tore',
    row: 'Tore',
    template: '<p>Tor 3 <button et-button type="button">Freigeben</button></p>',
    holds: 'Tor 3',
    texts: ['Tor 3 Freigeben', 'Tor 3 Sperren', 'Tor 3 Melden'],
    files: {
      'pages/start/page.html':
        '<div style="display: grid; grid-template-columns: 500px 1fr"><div studio-element-tore data-section="tore" data-name="Tore"></div><div data-section="lkw" data-name="Lkw">Lkw</div></div>',
      'pages/start/page.css': '',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...element('tore', {
        name: 'Tore',
        tag: 'div',
        html: '<p>Tor 3 <button et-button type="button">Freigeben</button></p>',
        css: ':host { display: block; padding: 12px; }',
      }),
    },
  },
};

const agentOf = async (t, { id, template, texts }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-section-turn-'));
  const agent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
  const gateOf = (name) => join(dir, `gate-${name}`);
  const wordOf = (text) => text.split(' ').at(-1);
  const path = `elements/${id}/${id}.html`;
  const files = (text) => ({ [path]: template.replace(wordOf(texts[0]), wordOf(text)) });
  const script = [
    { when: WISH, say: 'Gut.', steps: [{ files: files(texts[1]) }], gate: gateOf('wish') },
    { when: STOPPED, say: 'Gut.', steps: [{ starts: [path], files: files(texts[2]) }], gate: gateOf('never') },
    { when: NOTE, say: 'Gut.', files: {} },
  ];
  await writeFile(join(dir, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${agent}" "$@"\n`);
  await chmod(join(dir, 'claude'), 0o755);
  await writeFile(join(dir, 'script.json'), JSON.stringify(script));
  const before = { ...process.env };
  Object.assign(process.env, {
    PATH: [dir, before.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: join(dir, 'script.json'),
    FAKE_AGENT_TURN_LOG: join(dir, 'turns.log'),
    STUDIO_V3_RECORD: '',
  });
  const clear = async () => {
    process.env = before;
    await rm(dir, { recursive: true, force: true });
  };

  return {
    finish: () => writeFile(gateOf('wish'), ''),
    turns: () => readFile(join(dir, 'turns.log'), 'utf8').catch(() => ''),
    clear,
  };
};

for (const [name, product] of Object.entries(PRODUCTS)) {
  const { id, row, holds, texts, files } = product;
  test(
    `${name}: a section opened alone stays open through a turn, undo, redo, a stop, a note and the zoom`,
    { timeout: 300_000 },
    async (t) => {
      const agent = await agentOf(t, product);
      const app = await openProduct(t, files).finally(() => t.after(agent.clear));
      const { page, canvas, pick, shot, errors } = app;
      const alone = () => canvas().locator('et-design-component-site[data-frame-id^="drawing-"] [data-studio-alone]');
      const shownText = async () => squeezed((await alone().allTextContents()).join(' | '));
      const shows = (text, at) =>
        waitFor(async () => (await shownText()) === text, at, 30_000).catch(async () => {
          await shot(`${name}-error`);
          assert.equal(await shownText(), text, at);
        });
      const isOpen = async (at) =>
        assert.match(
          squeezed(await page.locator('[data-canvas-header]').textContent()),
          new RegExp(`/ ${row}`, 'u'),
          at,
        );
      const button = (label) => page.getByRole('button', { name: label, exact: true });
      const say = async (text) => {
        const field = page.getByLabel('Nachricht an den Agent');
        await field.fill(text);
        await field.press('Enter');
      };
      const told = (text) => waitFor(async () => (await agent.turns()).includes(text), `the agent is told ${text}`);
      const { undo, redo, undoOnce } = stepButtonsOf(page);

      await waitFor(
        async () => (await app.framesOf()).some(({ id, ready }) => id === 'page:desktop' && ready),
        'the page paints',
      );
      await pick(row);
      await page.waitForTimeout(500);
      await pick(row);
      await shows(texts[0], 'opened alone');
      const rows = page.locator('nav[aria-label="Explorer"] [role="treeitem"]');
      await waitFor(
        async () => (await rows.allInnerTexts()).some((text) => text.startsWith(holds)),
        '"Aufbau" lists what the section holds',
      ).catch(async (error) => {
        await shot(`${name}-error`);
        throw new Error(`${error.message}: ${JSON.stringify(await rows.allInnerTexts())}`);
      });

      await say(WISH);
      await told(WISH);
      assert.ok((await agent.turns()).includes(`Abschnitt ${id}`), await agent.turns());
      const seen = new Set();
      for (let time = 0; time < 20; time++) {
        seen.add(await shownText());
        await page.waitForTimeout(100);
      }
      assert.deepEqual(
        [...seen].filter((text) => text !== texts[0] && text !== texts[1]),
        [],
        'the drawing never goes away while the agent works',
      );
      await isOpen('during the turn');
      await shot(`${name}-turn`);
      await agent.finish();
      await shows(texts[1], 'the change of the turn');
      await waitFor(workOf(page).isFree, 'the turn has ended');
      await waitFor(() => undo.isEnabled(), 'the turn can be undone');
      await undoOnce();
      await shows(texts[0], 'undone');
      await isOpen('after undo');
      await redo.click();
      await shows(texts[1], 'redone');
      await isOpen('after redo');

      await say(STOPPED);
      await told(STOPPED);
      const template = () => readFile(join(app.product, `elements/${id}/${id}.html`), 'utf8');
      const written = texts[2].split(' ').at(-1);
      await waitFor(async () => (await template()).includes(written), 'the agent writes before the stop');
      await button('Stoppen').click();
      await button('Senden').waitFor({ timeout: 30_000 });
      await shows(texts[1], 'the stop drops what the agent wrote for this message');
      assert.ok(!(await template()).includes(written), 'the file is as it was before the message');
      await isOpen('after the stop');
      await page.getByLabel('Nachricht an den Agent').fill('');

      const pin = page.locator(`[data-pin][title="${NOTE}"]`);
      await page.waitForTimeout(1_000);
      const box = await alone().boundingBox();
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      await page.mouse.click(box.x + box.width / 3, box.y + box.height / 2);
      const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
      await field.waitFor().catch(async (error) => {
        await shot(`${name}-error`);
        throw error;
      });
      await field.fill(NOTE);
      await shot(`${name}-note-field`);
      await field.press('Enter');
      await pin.waitFor();
      const notes = join(app.product, 'comments');
      const [file] = await readdir(notes);
      const stored = JSON.parse(await readFile(join(notes, file), 'utf8'));
      assert.deepEqual([stored.sectionId, stored.componentId], [id, undefined]);
      await page.getByRole('button', { name: 'Bewegen (V)' }).click();
      await shot(`${name}-note`);

      const before = await alone().boundingBox();
      await button('Vergrößern').click();
      await waitFor(async () => (await alone().boundingBox()).width > before.width + 5, 'zoomed in');
      const [near, at] = [await alone().boundingBox(), await pin.boundingBox()];
      assert.ok(at.x > near.x - 40 && at.x < near.x + near.width, 'the note keeps to the drawing');
      await shot(`${name}-zoomed`);
      await button('Einpassen').click();
      await isOpen('after the zoom');

      await page.locator('[data-canvas-header]').click();
      await page.keyboard.press('Escape');
      await waitFor(async () => (await alone().count()) === 0, 'the page again');
      await page.waitForTimeout(500);
      assert.equal(await pin.count(), 0, 'the note does not stand on the page');
      await pick(row);
      await page.waitForTimeout(500);
      await pick(row);
      await pin.waitFor();

      await button('1 Kommentar senden').click();
      await told(NOTE);
      const line = (await agent.turns()).split('\n').findLast((one) => one.includes(NOTE));
      assert.ok(line.includes(`Abschnitt ${id}`), line);
      assert.deepEqual(errors, []);
    },
  );
}
