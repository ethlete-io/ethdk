import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';
import { stepButtonsOf, workOf } from './fixtures/step-buttons.mjs';
import { spacingCssOf } from './spacing.mjs';

const CONTENT = 'pages/zweite/content.html';
const STYLE = 'pages/zweite/content.css';
const SPACING = 'foundations/spacing/spacing';
const scale = JSON.parse(await readFile(join(checkedInCase, `.ethlete/design/tomflix/${SPACING}.json`), 'utf8'));
const spacingWith = (fifth) => {
  const now = { ...scale, steps: scale.steps.with(4, fifth) };

  return { [`${SPACING}.json`]: JSON.stringify(now), [`${SPACING}.css`]: spacingCssOf(now) };
};
/** The own stylesheet of the page changes too: its event can come apart from the one of the markup. */
const edgeOf = (word) => `${EDGE} [data-section] { border-bottom: ${word.length}px solid; }`;
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const drawn = (word) => `<section data-section="dort" data-name="Dort"><h1>${word}</h1></section>`;
/** A foundation every page shows: it tells whether a page is drawn in the content of another state. */
const EDGE = '[data-section] { border-top: var(--space-5) solid; }';
const PRODUCTS = [
  { name: 'shop', files: SHOP, own: 'Frisch geröstet' },
  { name: 'club', files: CLUB, own: 'Kommt vorbei' },
];

/** A `claude` that answers by `entries`. */
const agentOf = async (t, entries) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-step-page-agent-'));
  const [bin, script] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(script, JSON.stringify(entries));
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
};

/** Notes every different look the canvas paints: the page, by its own words, and its edge. */
const record = (words) => {
  const looks = [];
  globalThis.paintedLooks = looks;
  const turn = (globalThis.paintTurn = (globalThis.paintTurn ?? 0) + 1);
  const read = () => {
    if (turn !== globalThis.paintTurn) return;
    const frame = document.querySelector('[data-frame-box="page:desktop"]');
    const section = frame?.querySelector('[data-section]');
    const word = words.find((one) => frame?.textContent.includes(one)) ?? 'nothing';
    const { borderTopWidth = '', borderBottomWidth = '' } = section ? getComputedStyle(section) : {};
    const look = `${word} ${borderTopWidth} ${borderBottomWidth}`.trim();
    if (look !== looks.at(-1)) looks.push(look);
    requestAnimationFrame(read);
  };
  read();
};

for (const { name, files, own } of PRODUCTS)
  test(`${name}: a step opens the page it changed at once`, { timeout: 300_000 }, async (t) => {
    await agentOf(t, [
      { when: 'Bitte Erstens', files: { [CONTENT]: drawn('Erstens'), [STYLE]: edgeOf('Erstens') }, say: 'Fertig.' },
      {
        when: 'Bitte Zweitens',
        files: { [CONTENT]: drawn('Zweitens'), [STYLE]: edgeOf('Zweitens'), ...spacingWith(5) },
        say: 'Fertig.',
      },
    ]);
    const { page, canvas, product, shot, errors } = await openProduct(t, {
      ...files,
      'pages/start/page.css': `${files['pages/start/page.css']} ${EDGE}`,
      'pages/zweite/page.json': JSON.stringify({ free: true, split: true, name: 'Zweite' }),
      [CONTENT]: drawn('Dort'),
      [STYLE]: edgeOf('Dort'),
      ...spacingWith(6),
    });
    const { undo, redo } = stepButtonsOf(page);
    const { isFree } = workOf(page);
    const way = page
      .locator('et-chat-panel [class~="group/line"]')
      .filter({ hasText: 'Bitte Erstens' })
      .getByRole('button', { name: 'Zurück zu diesem Stand' });
    const words = [own, 'Dort', 'Erstens', 'Zweitens'];
    const looks = () => canvas().evaluate(() => globalThis.paintedLooks);
    const lookOf = (word, edge) => `${word} ${edge} ${word === own ? 0 : word.length}px`;
    const show = async (row, look) => {
      await pageRowIn(page, row).click();
      await canvas().evaluate(record, words);
      await waitFor(async () => (await looks()).at(-1) === look, row, 20_000).catch(async (error) => {
        throw new Error(`${error.message}, painted: ${await looks()}`);
      });
    };
    const send = async (word) => {
      const input = page.getByLabel('Nachricht an den Agent');
      await input.fill(`Bitte ${word}`);
      await input.press('Enter');
      await waitFor(async () => (await readFile(join(product, CONTENT), 'utf8')) === drawn(word), `files of ${word}`);
      await waitFor(isFree, `the end of ${word}`);
      await waitFor(() => undo.isEnabled(), `${word} can be undone`);
    };
    const isStep = (what, button, { from, to, word }) =>
      t.test(what, async () => {
        await show('Startseite', lookOf(own, from));
        await waitFor(() => button.isEnabled(), `${what} is possible`);
        await canvas().evaluate(record, words);
        await shot(`${name}-${what}-1-before`);
        await button.click();
        await waitFor(async () => (await readFile(join(product, CONTENT), 'utf8')) === drawn(word), `files of ${what}`);
        const isThere = waitFor(async () => (await looks()).at(-1) === lookOf(word, to), 'the changed page', 20_000);
        await isThere.catch(() => undefined);
        await shot(`${name}-${what}-2-after`);
        assert.deepEqual(await looks(), [lookOf(own, from), lookOf(word, to)]);
      });

    await send('Erstens');
    await send('Zweitens');
    // Open once before the steps: the window then has the class of the page in the content of this state.
    await show('Zweite', lookOf('Zweitens', '20px'));
    await isStep('undo', undo, { from: '20px', to: '24px', word: 'Erstens' });
    await isStep('redo', redo, { from: '24px', to: '20px', word: 'Zweitens' });
    await isStep('way-back', way, { from: '20px', to: '24px', word: 'Erstens' });
    assert.deepEqual(errors, []);
  });
