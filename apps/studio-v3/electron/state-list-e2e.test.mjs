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
import { workOf } from './fixtures/step-buttons.mjs';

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

/** Opens the list with `text` marked. The chat is free before its new state arrives, and an open list keeps the states it opened with. */
const openAt = (page, text) =>
  waitFor(async () => {
    const lines = page.getByRole('menuitemradio');
    await page.locator('[data-canvas-header]').getByRole('button', { name: 'Verlauf', exact: true }).click();
    await waitFor(() => lines.count(), 'the list opens');
    const marked = page.locator('[role="menuitemradio"][aria-checked="true"]');
    const isMarked = async () => (await marked.allInnerTexts()).join().trim() === text;
    if (await waitFor(isMarked, `${text} is marked`, 500).catch(() => false)) return true;
    await page.keyboard.press('Escape');
    await waitFor(async () => (await lines.count()) === 0, 'the list is closed');

    return false;
  }, `the list opens at ${text}`);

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
    const { isWorking, isFree } = workOf(page);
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
      await waitFor(isFree, `${word} has ended`);
      await waitFor(() => undo.isEnabled(), `${word} can be undone`);
    };
    await page.setViewportSize({ width: 1600, height: 900 });
    await drawn('Erstens');
    await drawn('Zweitens');
    assert.equal(await lines.count(), 0, 'hidden until it is opened');

    await openAt(page, 'Bitte Zweitens');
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
    await openAt(page, 'Bitte Erstens');
    await isAt('Erstens');
    await page.keyboard.press('Escape');
    await waitFor(async () => (await lines.count()) === 0, 'Escape closes the list');

    await drawn('Drittens');
    await pick(row);
    const context = page.getByText('Im Kontext:');
    await waitFor(async () => (await context.innerText()).includes(row), `${row} is picked`);
    await openAt(page, 'Bitte Drittens');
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
    await waitFor(isWorking, 'the agent works');
    await open.click();
    assert.equal(await lines.nth(2).getAttribute('aria-disabled'), null, 'the way stays open while the agent works');
    await shot('agent-works');
    await page.keyboard.press('Escape');
    await endWork();
    await waitFor(isFree, 'the work has ended');
    await waitFor(() => undo.isEnabled(), 'the work can be undone');
    await openAt(page, LONG);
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
  test(`${id}: the lines of an open list stay still when a state is added`, { timeout: 240_000 }, async (t) => {
    const path = `elements/${section}/${section}.html`;
    const drawing = (word) => ({ [path]: `<p>${word}</p>${files[path]}` });
    const gates = await mkdtemp(join(tmpdir(), 'studio-list-gate-'));
    t.after(() => rm(gates, { recursive: true, force: true }));
    const gate = join(gates, 'gate');
    const endWork = await agentOf(
      t,
      [
        ...['Erstens', 'Zweitens'].map((word) => ({ when: `Bitte ${word}`, files: drawing(word), say: 'Fertig.' })),
        { when: 'Bitte weiter', gate, files: drawing('Weiter'), say: 'Fertig.' },
      ],
      drawing('Lange'),
    );
    const inspect = await freePort();
    const { page, product, errors } = await openProduct(t, files, { args: [`--inspect=${inspect}`] });
    const { isWorking, isFree } = workOf(page);
    const input = page.getByLabel('Nachricht an den Agent');
    const header = page.locator('[data-canvas-header]');
    const [undo, open] = ['Rückgängig', 'Verlauf'].map((name) => header.getByRole('button', { name, exact: true }));
    const lines = page.getByRole('menuitemradio');
    const texts = async () => (await lines.allInnerTexts()).map((text) => text.trim());
    const marked = async () =>
      (await page.locator('[role="menuitemradio"][aria-checked="true"]').allInnerTexts()).join().trim();
    const focused = () => page.evaluate(() => document.activeElement?.innerText.trim());
    const isFileAt = async (word) => (await readFile(join(product, path), 'utf8')).includes(`<p>${word}</p>`);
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
    const close = async () => {
      await page.keyboard.press('Escape');
      await waitFor(async () => (await lines.count()) === 0, 'the list is closed');
    };
    await page.setViewportSize({ width: 1600, height: 900 });
    for (const word of ['Erstens', 'Zweitens']) {
      await send(`Bitte ${word}`);
      await waitFor(() => isFileAt(word), word);
      await waitFor(isFree, `${word} has ended`);
      await waitFor(() => undo.isEnabled(), `${word} can be undone`);
    }

    await send(LONG);
    await waitFor(isWorking, 'the agent works');
    await openAt(page, 'Bitte Zweitens');
    const before = ['Bitte Zweitens', 'Bitte Erstens', 'Anfang'];
    assert.deepEqual(await texts(), before);
    await lines.nth(1).hover();
    await shot('open-while-agent-works');
    await endWork();
    await waitFor(async () => (await marked()) !== 'Bitte Zweitens', 'the ended work is the present state');
    await waitFor(isFree, 'the work has ended');
    await waitFor(() => undo.isEnabled(), 'the work can be undone');
    await shot('open-after-work');
    await page.mouse.down();
    await page.mouse.up();
    await waitFor(async () => !(await isFileAt('Lange')), 'the click leads to a state');
    assert.ok(await isFileAt('Erstens'), 'the click takes the line that was under the pointer');
    assert.deepEqual(await texts(), before);
    await waitFor(async () => (await marked()) === 'Bitte Erstens', 'the state of the click is marked');
    await waitFor(() => undo.isEnabled(), 'the step has ended');
    await close();

    await openAt(page, 'Bitte Erstens');
    assert.deepEqual(await texts(), [LONG, ...before], 'the next opening has the new state');
    await close();

    await send('Bitte weiter');
    await waitFor(isWorking, 'the agent works again');
    await openAt(page, 'Bitte Erstens');
    await lines.nth(1).focus();
    assert.equal(await focused(), 'Bitte Zweitens');
    await writeFile(gate, '');
    await waitFor(async () => (await marked()) !== 'Bitte Erstens', 'the second work is the present state');
    await waitFor(isFree, 'the second work has ended');
    await waitFor(() => undo.isEnabled(), 'the second work can be undone');
    assert.deepEqual(await texts(), [LONG, ...before]);
    assert.equal(await focused(), 'Bitte Zweitens');
    await page.keyboard.press('Space');
    await waitFor(() => isFileAt('Zweitens'), 'the key takes the focused line');
    await waitFor(async () => (await marked()) === 'Bitte Zweitens', 'the state of the key is marked');
    await waitFor(() => undo.isEnabled(), 'the step has ended');
    await close();

    const sendEvents = (events) =>
      inMain(
        inspect,
        `(() => {
          for (const one of require('electron').webContents.getAllWebContents())
            for (const event of ${JSON.stringify(events)})
              one.send('studio:event', { key: ${JSON.stringify(basename(product))}, ...event });
        })()`,
      );
    const states = Array.from({ length: 40 }, (_, at) => ({
      id: `s${at}`,
      ids: [],
      isFirst: !at,
      isOutside: true,
      isCurrent: at === 5,
      undone: at > 5,
    }));
    await sendEvents([{ type: 'stands', stands: {}, states }]);
    await open.click();
    await waitFor(async () => (await lines.count()) === 40, '40 lines');
    await lines.nth(3).hover();
    const scrolled = () =>
      lines.first().evaluate((one) => {
        let box = one.parentElement;
        while (box && box.scrollHeight <= box.clientHeight) box = box.parentElement;

        return box?.scrollTop;
      });
    const place = await scrolled();
    await sendEvents([{ type: 'noted', text: 'Farbe geändert', changeId: 's38' }]);
    await waitFor(() => page.getByText('Farbe geändert').count(), 'the chat has a new line');
    await page.waitForTimeout(300);
    assert.equal(await scrolled(), place, 'the list stays where the person scrolled it');
    assert.deepEqual(errors, []);
  });

for (const { id, files } of [
  { id: 'shop', files: SHOP },
  { id: 'club', files: CLUB },
])
  test(`${id}: the list opens with the focus on the present state`, { timeout: 240_000 }, async (t) => {
    const inspect = await freePort();
    const { page, product, errors } = await openProduct(t, files, { args: [`--inspect=${inspect}`] });
    const open = page.locator('[data-canvas-header]').getByRole('button', { name: 'Verlauf', exact: true });
    const lines = page.getByRole('menuitemradio');
    const focusedAt = () => lines.evaluateAll((all) => all.indexOf(document.activeElement));
    const isFocusedAt = (at, what) => waitFor(async () => (await focusedAt()) === at, what, 5000);
    const hasFocus = () => open.evaluate((one) => one === document.activeElement);
    /** `count` states, the one at `current` from above is the present one. */
    const sendStates = (count, current) => {
      const states = Array.from({ length: count }, (_, at) => ({
        id: `s${at}`,
        ids: [],
        isFirst: !at,
        isOutside: true,
        isCurrent: at === count - 1 - current,
        undone: at > count - 1 - current,
      }));
      const event = { key: basename(product), type: 'stands', stands: {}, states, isOfTest: true };

      return inMain(
        inspect,
        `(() => {
          for (const one of require('electron').webContents.getAllWebContents())
            one.send('studio:event', ${JSON.stringify(event)});
        })()`,
      );
    };
    const close = async () => {
      await page.keyboard.press('Escape');
      await waitFor(async () => (await lines.count()) === 0, 'Escape closes the list');
    };
    await inMain(
      inspect,
      `(() => {
        for (const one of require('electron').webContents.getAllWebContents()) {
          const send = one.send.bind(one);
          one.send = (channel, event) => {
            if (event?.type !== 'stands' || event.isOfTest) send(channel, event);
          };
        }
      })()`,
    );
    await sendStates(6, 2);
    await waitFor(() => open.isEnabled(), 'the states are there');

    const failed = [];
    for (const [way, opens] of [
      ['Enter', () => open.press('Enter')],
      ['ArrowUp', () => open.press('ArrowUp')],
      ['mouse', () => open.click()],
    ]) {
      await opens();
      await waitFor(async () => (await lines.count()) === 6, `${way} opens the list`, 20_000);
      try {
        await isFocusedAt(2, 'the present state has the focus');
        await page.keyboard.press('ArrowUp');
        await isFocusedAt(1, 'ArrowUp leads to the line above');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        await isFocusedAt(3, 'ArrowDown leads to the line below');
      } catch (error) {
        failed.push(`${way}: ${error.message}, line ${await focusedAt()}`);
      }
      await close();
      assert.ok(await hasFocus(), `${way}: Escape gives the focus back to the button`);
    }
    assert.deepEqual(failed, []);

    await sendStates(6, 0);
    await open.click();
    await isFocusedAt(0, 'the newest state has the focus');
    if (SHOTS) {
      await mkdir(SHOTS, { recursive: true });
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(SHOTS, `${id}-focus.png`) });
    }
    await sendStates(7, 0);
    await waitFor(async () => (await lines.count()) === 7, 'an untouched list gets the state that comes late', 5000);
    await isFocusedAt(0, 'the late state has the focus');
    await page.keyboard.press('ArrowDown');
    await isFocusedAt(1, 'the line below has the focus');
    await sendStates(8, 0);
    await waitFor(
      async () => (await page.locator('[role="menuitemradio"][aria-checked="true"]').count()) === 0,
      'the next state is present',
    );
    assert.equal(await lines.count(), 7, 'a list with a moved focus stays still');
    assert.equal(await focusedAt(), 1);
    await close();

    await open.click();
    await waitFor(async () => (await lines.count()) === 8, 'the next opening has it');
    await lines.nth(3).hover();
    await sendStates(9, 0);
    await waitFor(
      async () => (await page.locator('[role="menuitemradio"][aria-checked="true"]').count()) === 0,
      'the state after it is present',
    );
    assert.equal(await lines.count(), 8, 'a list under the pointer stays still');
    await close();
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
