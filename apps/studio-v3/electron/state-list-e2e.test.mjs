import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { inMain } from './fixtures/in-main.mjs';
import { openPrototype } from './fixtures/prototype.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const SHOTS = process.env.STEP_SHOTS;
const LONG = 'Bitte lange';
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

/** A `claude` that answers by `entries` and works on `LONG`, which writes `files`, until the returned function is called. */
const agentOf = async (t, entries, files = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-go-agent-'));
  const [bin, script, gate] = ['bin', 'script.json', 'gate'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(script, JSON.stringify([...entries, { when: LONG, gate, files, say: 'Fertig.' }]));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });
  t.after(async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });

  return () => writeFile(gate, '');
};

for (const { id, files, section, row } of [
  { id: 'shop', files: SHOP, section: 'filter', row: 'Filter' },
  { id: 'club', files: CLUB, section: 'spieltag', row: 'Spieltag' },
])
  test(`${id}: the list shows the states and leads to each`, { timeout: 240_000 }, async (t) => {
    const path = `elements/${section}/${section}.html`;
    const words = ['Erstens', 'Zweitens', 'Drittens'];
    const endWork = await agentOf(
      t,
      words.map((word) => ({
        when: `Bitte ${word}`,
        files: { [path]: `<p>${word}</p>${files[path]}` },
        say: `${word} ist da.`,
      })),
      { [path]: `<p>Lange</p>${files[path]}` },
    );
    const inspect = await freePort();
    const { page, product, errors, pick } = await openProduct(t, files, { args: [`--inspect=${inspect}`] });
    const input = page.getByLabel('Nachricht an den Agent');
    const header = page.locator('[data-canvas-header]');
    const [undo, open] = ['Rückgängig', 'Verlauf'].map((name) => header.getByRole('button', { name, exact: true }));
    const lines = page.getByRole('menuitemradio');
    const marked = page.locator('[role="menuitemradio"][aria-checked="true"]');
    const texts = async () => (await lines.allInnerTexts()).map((text) => text.trim());
    const isAt = async (word) => {
      await waitFor(async () => (await readFile(join(product, path), 'utf8')).includes(`<p>${word}</p>`), word);
      await waitFor(async () => (await marked.allInnerTexts()).join().trim() === `Bitte ${word}`, `${word} is marked`);
      await waitFor(() => undo.isEnabled(), 'the step has ended');
    };
    const send = async (text) => {
      await input.fill(text);
      await input.press('Enter');
    };
    const shot = async (name) => {
      if (!SHOTS) return;
      await mkdir(SHOTS, { recursive: true });
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(SHOTS, `${id}-${name}.png`) });
    };
    const drawn = async (word) => {
      await send(`Bitte ${word}`);
      await waitFor(async () => (await readFile(join(product, path), 'utf8')).includes(`<p>${word}</p>`), word);
      await waitFor(() => undo.isEnabled(), `${word} has ended`);
    };
    await page.setViewportSize({ width: 1600, height: 900 });
    await drawn('Erstens');
    await drawn('Zweitens');
    assert.equal(await lines.count(), 0, 'hidden until it is opened');

    await open.click();
    await isAt('Zweitens');
    assert.deepEqual(await texts(), ['Bitte Zweitens', 'Bitte Erstens', 'Anfang']);
    await shot('open');
    await page.evaluate(() => {
      const list = document.querySelector('[role="menu"]');
      const seen = (window.listChanges = []);
      new MutationObserver((records) =>
        seen.push(...records.map(({ target, attributeName }) => `${attributeName} ${target.innerText.trim()}`)),
      ).observe(list, { subtree: true, attributeFilter: ['aria-disabled', 'aria-checked'] });
    });
    await lines.nth(1).hover();
    await page.evaluate(() => {
      const [last, , first] = document.querySelectorAll('[role="menuitemradio"]');
      last.nextElementSibling.click();
      first.click();
    });
    await isAt('Erstens');
    assert.deepEqual(
      (await page.evaluate(() => window.listChanges)).filter((change) => change.startsWith('aria-disabled')),
      [],
      'the lines keep their look during a step',
    );
    assert.deepEqual(
      await texts(),
      ['Bitte Zweitens', 'Bitte Erstens', 'Anfang'],
      'a click during a step does nothing',
    );
    assert.deepEqual(await lines.evaluateAll((all) => all.map((one) => one.dataset.undone ?? null)), [
      'true',
      null,
      null,
    ]);
    await shot('back');
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await isAt('Zweitens');
    await page.keyboard.press('ControlOrMeta+z');
    await isAt('Erstens');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Space');
    await isAt('Zweitens');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await waitFor(async () => (await lines.count()) === 0, 'Enter closes the list');
    await open.click();
    await isAt('Erstens');
    await page.keyboard.press('Escape');
    await waitFor(async () => (await lines.count()) === 0, 'Escape closes the list');

    await drawn('Drittens');
    await pick(row);
    const context = page.getByText('Im Kontext:');
    await waitFor(async () => (await context.innerText()).includes(row), `${row} is picked`);
    await open.click();
    await isAt('Drittens');
    assert.deepEqual(await texts(), ['Bitte Drittens', 'Bitte Zweitens', 'Bitte Erstens', 'Anfang']);
    await shot('step-after-going-back');
    await lines.nth(1).click();
    await isAt('Zweitens');
    await page.keyboard.press('Escape');
    await waitFor(async () => (await lines.count()) === 0, 'the list is closed');
    assert.ok((await context.innerText()).includes(row), 'Escape closes the list only');
    await page.keyboard.press('Escape');
    await waitFor(async () => !(await context.innerText()).includes(row), 'the next Escape takes the pick back');

    await send(LONG);
    await waitFor(() => undo.isDisabled(), 'the agent works');
    await open.click();
    assert.equal(await lines.nth(2).getAttribute('aria-disabled'), 'true', 'no way while the agent works');
    await shot('agent-works');
    await page.keyboard.press('Escape');
    await endWork();
    await waitFor(() => undo.isEnabled(), 'the work has ended');
    await open.click();
    await waitFor(async () => (await marked.allInnerTexts()).join().trim() === LONG, 'the ended work is marked');
    assert.deepEqual(await texts(), [LONG, 'Bitte Drittens', 'Bitte Zweitens', 'Bitte Erstens', 'Anfang']);
    await page.keyboard.press('Escape');
    await waitFor(async () => (await lines.count()) === 0, 'the list is closed');

    for (const [count, width] of [
      [40, 1600],
      [200, 1024],
    ]) {
      await inMain(
        inspect,
        `(() => {
          const { webContents } = require('electron');
          const states = Array.from({ length: ${count} }, (_, at) => ({
            id: 's' + at, ids: ['w' + at], isFirst: !at, isOutside: true, isCurrent: at === 5, undone: at > 5,
          }));
          const words = ['Mehr Platz', 'Die Überschrift soll größer sein und direkt über der Liste stehen', 'Farbe geändert'];
          for (const one of webContents.getAllWebContents())
            for (const [at] of states.entries())
              one.send('studio:event', { key: ${JSON.stringify(basename(product))}, type: 'noted', text: words[at % 3], changeId: 'w' + at });
          for (const one of webContents.getAllWebContents())
            one.send('studio:event', { key: ${JSON.stringify(basename(product))}, type: 'stands', stands: {}, states });
        })()`,
      );
      await page.setViewportSize({ width, height: 768 });
      const from = Date.now();
      await open.click();
      await waitFor(async () => (await lines.count()) === count, `${count} lines`);
      t.diagnostic(`${count} states open in ${Date.now() - from} ms`);
      const isInView = () =>
        marked.evaluate((one) => {
          const [row, box] = [one, one.closest('.et-menu-body')].map((element) => element.getBoundingClientRect());
          return row.top >= box.top && row.bottom <= box.bottom;
        });
      await waitFor(isInView, 'the current state is in view');
      await shot(`${count}-${width}`);
      await lines.nth(count - 5).hover();
      const tooltip = page.getByRole('tooltip');
      await waitFor(async () => (await tooltip.innerText()).includes('direkt über der Liste stehen'), 'the whole text');
      await shot(`${count}-${width}-cut-line`);
      await lines.nth(count - 4).hover();
      await waitFor(async () => (await tooltip.count()) === 0, 'no tooltip for a line that fits');
      await page.keyboard.press('Escape');
      await waitFor(async () => (await lines.count()) === 0, 'the list is closed');
    }
    assert.deepEqual(errors, []);
  });

for (const { id, files, section } of [
  { id: 'shop', files: SHOP, section: 'filter' },
  { id: 'club', files: CLUB, section: 'spieltag' },
])
  test(
    `${id}: Escape closes the list, then what is open in the prototype, then the prototype`,
    { timeout: 240_000 },
    async (t) => {
      const path = `elements/${section}/${section}.html`;
      await agentOf(t, [{ when: 'Bitte Erstens', files: { [path]: `<p>Erstens</p>${files[path]}` }, say: 'Fertig.' }]);
      const opener = `<div style="padding: 90px 16px 16px"><button et-button type="button" class="blatt" [etSheetTrigger]="blatt">Blatt</button></div>
<ng-template #blatt><p class="inhalt">Blatt</p></ng-template>`;
      const page = 'pages/start/page.html';
      const opened = await openProduct(t, { ...files, [page]: opener + files[page] });
      const button = (name) => opened.page.locator('[data-canvas-header]').getByRole('button', { name, exact: true });
      const input = opened.page.getByLabel('Nachricht an den Agent');
      await input.fill('Bitte Erstens');
      await input.press('Enter');
      await waitFor(() => button('Rückgängig').isEnabled(), 'the first state', 60_000);
      await opened.page.waitForTimeout(2000);

      const screen = await openPrototype({ page: opened.page, canvas: opened.canvas() });
      const lines = opened.page.getByRole('menuitemradio');
      const sheet = screen.locator('.inhalt').filter({ visible: true });
      await screen.locator('.blatt').click();
      await waitFor(() => sheet.count(), 'the sheet opens', 10_000);
      await opened.page.waitForTimeout(700);
      await button('Verlauf').click();
      await waitFor(() => lines.count(), 'the list opens', 10_000);
      await opened.page.waitForTimeout(500);

      const seen = [];
      for (let press = 0; press < 3; press++) {
        await opened.page.keyboard.press('Escape');
        await opened.page.waitForTimeout(1000);
        seen.push([(await lines.count()) > 0, await sheet.count(), await screen.count()]);
      }
      assert.deepEqual(seen, [
        [false, 1, 1],
        [false, 0, 1],
        [false, 0, 0],
      ]);
      assert.deepEqual(opened.errors, []);
    },
  );
