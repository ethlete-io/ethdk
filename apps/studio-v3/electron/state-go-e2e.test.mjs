import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { inMain } from './fixtures/in-main.mjs';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const SHOTS = process.env.STEP_SHOTS;
const WAY = 'Zurück zu diesem Stand';
const LONG = 'Bitte lange';
const EXTRA = 'assets/images/dazu.svg';
const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg"/>\n';
const WORDS = ['Erstens', 'Zweitens', 'Drittens'];
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

const sourceOf = async (t, one) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-go-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeSectionPick(dir, one, { replaces: true, named: true });
  const paths = (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .filter((path) => /^(?:elements|components|data)\/|^pages\/start\/page\.|^parts\.json$/u.test(path));

  return Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(dir, path), 'utf8')])),
  );
};

/** A `claude` that answers by `entries` and works on `LONG` until the returned function is called. */
const agentOf = async (t, entries) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-go-agent-'));
  const [bin, script, gate] = ['bin', 'script.json', 'gate'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(script, JSON.stringify([...entries, { when: LONG, gate, files: {}, say: 'Fertig.' }]));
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

/** The contrast of the text of `locator` on the first filled background behind it. */
const contrastOf = (locator) =>
  locator.evaluate((element) => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = (color) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);

      return [...context.getImageData(0, 0, 1, 1).data].map((one) => one / 255);
    };
    const lightOf = (color) => {
      const [r, g, b] = rgba(color).map((one) => (one <= 0.04045 ? one / 12.92 : ((one + 0.055) / 1.055) ** 2.4));

      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let behind = element;
    while (behind.parentElement && rgba(getComputedStyle(behind).backgroundColor)[3] < 1) behind = behind.parentElement;
    const [low, high] = [getComputedStyle(element).color, getComputedStyle(behind).backgroundColor]
      .map(lightOf)
      .sort((a, b) => a - b);

    return (high + 0.05) / (low + 0.05);
  });

for (const one of PICKS)
  test(
    `${one.name}: each message leads back to its state, also to one on the way left`,
    { timeout: 240_000 },
    async (t) => {
      const files = await sourceOf(t, one);
      const path = `elements/${one.section}/${one.section}.html`;
      const drawn = (word) => `<p>${word}</p>${files[path]}`;
      const endWork = await agentOf(
        t,
        WORDS.map((word) => ({
          when: `Bitte ${word}`,
          files: { [path]: drawn(word), ...(word === 'Zweitens' ? { [EXTRA]: PICTURE } : {}) },
          say: `${word} ist da.`,
        })),
      );
      const { page, product, canvas, errors } = await openProduct(t, files);
      const panel = page.locator('et-chat-panel');
      const input = page.getByLabel('Nachricht an den Agent');
      const lineOf = (word) => panel.locator('[class~="group/line"]').filter({ hasText: `Bitte ${word}` });
      const wayOf = (word) => lineOf(word).getByRole('button', { name: WAY });
      const isUndone = async (word) => (await lineOf(word).locator('[data-undone]').count()) === 1;
      const opacityOf = (button) => button.evaluate((element) => Number(getComputedStyle(element).opacity));
      const isShown = (button, what) => waitFor(async () => (await opacityOf(button)) === 1, what);
      const rows = () =>
        lineOf(WORDS[0]).evaluate((line) =>
          [...line.parentElement.children].map((row) => {
            const { x, y, width, height } = row.getBoundingClientRect();

            return [x, y, width, height].map(Math.round);
          }),
        );
      const hasExtra = () => readFile(join(product, EXTRA)).then(Boolean, () => false);
      const isAt = async (word) => {
        await waitFor(async () => (await readFile(join(product, path), 'utf8')) === drawn(word), `files of ${word}`);
        await waitFor(async () => (await canvas().locator('body').innerText()).includes(word), `page of ${word}`);
        await waitFor(async () => (await wayOf(word).count()) === 0, `${word} is the current state`);
        assert.equal(await hasExtra(), word === 'Zweitens');
      };
      const send = async (text) => {
        await input.fill(text);
        await input.press('Enter');
      };
      const rest = async () => {
        await page.mouse.move(0, 0);
        await input.focus();
      };
      const shot = async (name) => {
        if (!SHOTS) return;
        await mkdir(SHOTS, { recursive: true });
        await page.screenshot({ path: join(SHOTS, `${one.name}-${name}.png`) });
      };
      await page.setViewportSize({ width: 1600, height: 900 });

      await send('Bitte Erstens');
      await isAt('Erstens');
      await send('Bitte Zweitens');
      await isAt('Zweitens');
      const way = wayOf('Erstens');
      await way.waitFor({ state: 'attached' });
      await waitFor(() => way.isEnabled(), 'the work has ended');
      await rest();
      await waitFor(async () => (await opacityOf(way)) === 0, 'the way is quiet');
      const still = await rows();
      await lineOf('Erstens').hover();
      await isShown(way, 'the way shows on hover');
      assert.deepEqual(await rows(), still, 'nothing moves on hover');
      assert.ok((await contrastOf(way)) >= 4.5, 'the way can be read');
      await shot('1600-hover');

      await rest();
      const isFocused = () => way.evaluate((element) => element === document.activeElement);
      for (let tries = 0; tries < 12 && !(await isFocused()); tries++) await page.keyboard.press('Shift+Tab');
      await isShown(way, 'the way shows on focus');
      assert.deepEqual(await rows(), still, 'nothing moves on focus');
      await page.keyboard.press('Enter');
      await isAt('Erstens');
      await waitFor(() => isUndone('Zweitens'), 'the second message is undone');
      assert.equal(await isUndone('Erstens'), false);
      assert.deepEqual(await rows(), still, 'the lines stay in their place');
      for (const text of [
        lineOf('Zweitens').locator('[data-undone]'),
        panel.getByText('Zweitens ist da.', { exact: true }),
      ]) {
        const contrast = await contrastOf(text);
        t.diagnostic(`contrast of a pale line: ${contrast.toFixed(2)}`);
        assert.ok(contrast >= 4.5, `a pale line can be read: ${contrast}`);
      }

      await send('Bitte Drittens');
      await isAt('Drittens');
      assert.equal(await isUndone('Zweitens'), true);
      await waitFor(() => wayOf('Zweitens').isEnabled(), 'the work has ended');
      await lineOf('Zweitens').hover();
      await isShown(wayOf('Zweitens'), 'an undone message keeps its way');
      await shot('1600-undone');
      await page.setViewportSize({ width: 1024, height: 768 });
      await lineOf('Zweitens').hover();
      await shot('1024-undone');
      await wayOf('Zweitens').click();
      await isAt('Zweitens');
      await waitFor(() => isUndone('Drittens'), 'the third message is undone');
      assert.equal(await isUndone('Zweitens'), false);

      await send(LONG);
      await waitFor(() => wayOf('Erstens').isDisabled(), 'no way back while the agent works');
      await endWork();
      await waitFor(() => wayOf('Erstens').isEnabled(), 'the way is open after the work');
      assert.deepEqual(errors, []);
    },
  );

for (const { id, files, row, section, next } of [
  { id: 'the shop', files: SHOP, row: 'Filter', section: 'filter', next: 'regal' },
  { id: 'the club', files: CLUB, row: 'Spieltag', section: 'spieltag', next: 'verein' },
])
  test(`${id}: an undo after the way back paints no order from before it`, { timeout: 240_000 }, async (t) => {
    const path = `elements/${section}/${section}.html`;
    await agentOf(t, [{ when: 'Bitte Erstens', files: { [path]: `<p>Erstens</p>${files[path]}` }, say: 'Fertig.' }]);
    const inspect = await freePort();
    const { page, canvas, pick, product } = await openProduct(t, files, { args: [`--inspect=${inspect}`] });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const undo = page.locator('[data-canvas-header]').getByRole('button', { name: 'Rückgängig', exact: true });
    const way = page
      .locator('et-chat-panel [class~="group/line"]')
      .filter({ hasText: 'Bitte Erstens' })
      .getByRole('button', { name: WAY });
    const hasWords = async (isWanted) => (await readFile(join(product, path), 'utf8')).includes('Erstens') === isWanted;
    const input = page.getByLabel('Nachricht an den Agent');
    await input.fill('Bitte Erstens');
    await input.press('Enter');
    await waitFor(() => hasWords(true), 'the work of the message');
    await waitFor(() => undo.isEnabled(), 'the work has ended');

    await pick(row);
    await button('Nach unten').click();
    await waitFor(() => button('Nach oben').isEnabled(), 'the section below');
    await button('Nach oben').click();
    await waitFor(() => button('Nach unten').isEnabled(), 'the section in its old place');
    await waitFor(() => way.isEnabled(), 'the way back');
    await way.click();
    await waitFor(async () => (await way.count()) === 0, 'the state of the message');
    await waitFor(() => undo.isEnabled(), 'the step back');

    await inMain(
      inspect,
      `(() => {
          const handlers = require('electron').ipcMain._invokeHandlers;
          const undo = handlers.get('state:undo');
          handlers.set('state:undo', async (...request) => {
            await new Promise((resolve) => (globalThis.letUndo = resolve));
            return undo(...request);
          });
        })()`,
    );
    await canvas().evaluate(
      (ids) => {
        const seen = [];
        globalThis.paintedOrders = seen;
        const look = () => {
          const now = [...document.querySelectorAll('[data-frame-box="page:desktop"] [data-section]')]
            .map((one) => one.dataset.section)
            .filter((one) => ids.includes(one))
            .join();
          if (now && now !== seen.at(-1)) seen.push(now);
          requestAnimationFrame(look);
        };
        look();
      },
      [section, next],
    );
    await undo.click();
    await page.waitForTimeout(1000);
    await inMain(inspect, 'globalThis.letUndo()');
    await waitFor(() => hasWords(false), 'the state before the message');
    await waitFor(async () => !(await canvas().locator('body').innerText()).includes('Erstens'), 'its page');
    assert.deepEqual(await canvas().evaluate(() => globalThis.paintedOrders), [`${section},${next}`]);
  });

const textsBesideWaysOf = (panel) =>
  panel.evaluate((element, way) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) =>
        node.parentElement.closest('button')?.textContent.trim() === way || !node.textContent.trim()
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT,
    });
    const boxes = [];
    while (walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      for (const { left, top, right, bottom } of range.getClientRects()) boxes.push({ left, top, right, bottom });
    }

    return boxes;
  }, WAY);

const boxOf = (locator) => locator.evaluate((element) => element.getBoundingClientRect().toJSON());

const covers = (one, other) =>
  one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom;

for (const { id, files, row, section } of [
  { id: 'shop', files: SHOP, row: 'Filter', section: 'filter' },
  { id: 'club', files: CLUB, row: 'Spieltag', section: 'spieltag' },
])
  test(`${id}: the way back covers no text and moves nothing`, { timeout: 240_000 }, async (t) => {
    const path = `elements/${section}/${section}.html`;
    const drawn = (word) => ({ [path]: `<p>${word}</p>${files[path]}` });
    const long = `Bitte ${'noch mehr Text über mehrere Zeilen '.repeat(5)}`.trim();
    const question = {
      id: 'ton',
      text: 'Welcher Ton passt zu dem, was hier entstehen soll?',
      choice: 'single',
      options: ['Ruhig und klar', 'Laut und schnell'].map((label, at) => ({ id: `o${at}`, label })),
      recommended: ['o0'],
      why: 'Das bestimmt alles Weitere.',
    };
    const asked = { 'start/questions.json': JSON.stringify({ step: 'fragen', questions: [question] }) };
    await agentOf(t, [
      { when: 'Ja', files: drawn('Kurzes'), say: 'Kurzes ist da.' },
      { when: 'mehrere Zeilen', files: { ...drawn('Langes'), ...asked }, say: 'Langes ist da.' },
      { when: 'Ruhig und klar', files: drawn('Antwort'), say: 'Antwort ist da.' },
      { when: 'Schluss', files: drawn('Ende'), say: 'Ende ist da.' },
    ]);
    const { page, product, pick } = await openProduct(t, files);
    const panel = page.locator('et-chat-panel');
    const input = page.getByLabel('Nachricht an den Agent');
    const undo = page.locator('[data-canvas-header]').getByRole('button', { name: 'Rückgängig', exact: true });
    const isDrawn = (word) =>
      waitFor(async () => (await readFile(join(product, path), 'utf8')).includes(`<p>${word}</p>`), word);
    const send = async (text, word) => {
      await waitFor(() => input.isEnabled(), 'the chat is free');
      await input.fill(text);
      await input.press('Enter');
      await isDrawn(word);
      await waitFor(() => undo.isEnabled(), `${word} has ended`);
    };
    const shot = async (name) => {
      if (!SHOTS) return;
      await mkdir(SHOTS, { recursive: true });
      await page.screenshot({ path: join(SHOTS, `${id}-${name}.png`) });
    };
    await page.setViewportSize({ width: 1024, height: 900 });
    await send('Ja', 'Kurzes');
    await send(long, 'Langes');
    await panel.getByRole('radio', { name: 'Ruhig und klar' }).first().click();
    await panel.getByRole('button', { name: 'Antworten', exact: true }).click();
    await isDrawn('Antwort');
    await waitFor(() => undo.isEnabled(), 'the answer has ended');
    await pick(row);
    await page.getByRole('button', { name: 'Nach unten', exact: true }).click();
    const lineOf = (text) => panel.locator('[class~="group/line"]').filter({ hasText: text });
    await lineOf(`„${row}“ nach unten verschoben.`).waitFor();
    await send('Schluss', 'Ende');

    const lines = {
      short: panel.locator('[class~="group/line"]').filter({ has: page.getByText('Ja', { exact: true }) }),
      long: lineOf('mehrere Zeilen'),
      answers: lineOf(question.text),
      change: lineOf(`„${row}“ nach unten verschoben.`),
    };
    const wayOf = (line) => line.getByRole('button', { name: WAY, exact: true });
    for (const line of Object.values(lines)) await wayOf(line).waitFor({ state: 'attached' });
    const rest = async () => {
      await page.mouse.move(0, 0);
      await input.focus();
    };
    const isClear = async (way, what) => {
      const [box, room] = await Promise.all([boxOf(way), boxOf(panel)]);
      const covered = (await textsBesideWaysOf(panel)).filter((text) => covers(box, text));
      assert.deepEqual(covered, [], `${what}: text under the way`);
      assert.ok(box.left >= room.left && box.right <= room.right, `${what}: the way stands in the chat`);
    };
    for (const width of [null, '260px']) {
      await panel.evaluate((element, value) => (element.parentElement.style.width = value ?? ''), width);
      for (const [name, line] of Object.entries(lines)) {
        const what = `${name} at ${width ?? 'the usual width'}`;
        await line.scrollIntoViewIfNeeded();
        await rest();
        const still = await textsBesideWaysOf(panel);
        const way = wayOf(line);
        await line.hover();
        await waitFor(async () => (await way.evaluate((one) => getComputedStyle(one).opacity)) === '1', what);
        await isClear(way, what);
        assert.deepEqual(await textsBesideWaysOf(panel), still, `${what}: nothing moves`);
        await shot(`${width ?? 'usual'}-${name}`);
      }
      await rest();
      await shot(`${width ?? 'usual'}-rest`);
    }
    await panel.evaluate((element) => (element.parentElement.style.width = ''));

    for (let tries = 0; tries < 12; tries++) {
      if (await wayOf(lines.change).evaluate((one) => one === document.activeElement)) break;
      await page.keyboard.press('Shift+Tab');
    }
    const tooltip = page.getByRole('tooltip').filter({ hasText: WAY });
    await tooltip.waitFor();
    await page.waitForTimeout(300);
    await shot('focus');
    await rest();

    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    for (const [name, line] of Object.entries(lines)) {
      const way = wayOf(line);
      await waitFor(async () => (await way.innerText()).trim() === WAY, `${name}: the way has its words without hover`);
      assert.equal(await way.evaluate((one) => getComputedStyle(one).opacity), '1');
      await isClear(way, `${name} without hover`);
    }
    await shot('touch');
  });
