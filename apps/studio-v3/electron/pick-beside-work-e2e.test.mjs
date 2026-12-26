import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import {
  BOTH,
  chipSettled,
  CLUB,
  copyOf,
  openProduct,
  roundShown,
  SHOP,
  writeRound,
} from './fixtures/split-canvas.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const LONG = 'Zeichne lange weiter';
const REFUSAL = 'Der Agent ändert diese Stelle gerade. Warte, bis er fertig ist.';
const REGAL = 'elements/regal/regal.html';

const COLORS = 'foundations/colors/colors.json';
const STANDALONE_COLORS = await readFile(
  new URL(`./fixtures/split-pages/tischlerei/${COLORS}`, import.meta.url),
  'utf8',
);

const PRODUCTS = [
  {
    name: 'shop',
    sdkBase: true,
    files: { ...SHOP, [REGAL]: `${SHOP[REGAL]}\n<button et-button type="button">Alle ansehen</button>` },
    id: 'regal',
    label: 'Regal',
    other: { id: 'fuss', label: 'Fuss' },
    from: '{{ titel() }}',
    to: 'Heute frisch',
    later: 'Morgen frisch',
  },
  {
    name: 'club',
    sdkBase: false,
    files: { ...CLUB, [COLORS]: STANDALONE_COLORS },
    id: 'verein',
    label: 'Verein',
    other: { id: 'spieltag', label: 'Spieltag' },
    from: 'Kommt vorbei',
    to: 'Spielt mit',
    later: 'Feiert mit',
  },
];

/** A `claude` whose long turn runs `steps`, each once `open` names its gate. */
const agentOf = async (t, steps) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-beside-agent-'));
  const gateOf = (name) => join(dir, `gate-${name}`);
  await mkdir(join(dir, 'bin'));
  await writeFile(join(dir, 'bin', 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(dir, 'bin', 'claude'), 0o755);
  await writeFile(
    join(dir, 'script.json'),
    JSON.stringify([
      {
        when: LONG,
        steps: Object.entries(steps).map(([name, files]) => ({ gate: gateOf(name), files })),
        gate: gateOf('end'),
        files: {},
        say: 'Fertig.',
      },
      { when: 'bernommen', files: {}, say: 'Gut.' },
    ]),
  );
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [join(dir, 'bin'), process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: join(dir, 'script.json'),
    STUDIO_V3_RECORD: '',
  });
  t.after(async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });

  return (name) => writeFile(gateOf(name), '');
};

const drawnFiles = (files, id, round, key, { html, ...json }) =>
  Object.fromEntries([
    ...Object.entries({ ...copyOf(files, id).files, ...(html ? { html } : {}) }).map(([ending, text]) => [
      `pages/start/${id}-round-${round}/${key}.${ending}`,
      text,
    ]),
    [`pages/start/${id}-round-${round}/${key}.json`, JSON.stringify({ name: 'Weg', why: 'Weil.', ...json })],
  ]);

/** Studio with a round of two variants of the section `id`, while the agent works on its long turn. */
const besideWork = async (t, { sdkBase, files, id, label, other, from, to }, steps) => {
  const open = await agentOf(t, steps);
  const app = await openProduct(t, files, { sdkBase });
  const { page, product, canvas, pick } = app;
  const copy = copyOf(files, id);
  const htmlOf = (text) => copy.files.html.replace(from, text);
  const input = page.getByLabel('Nachricht an den Agent');
  const status = page.locator('et-chat-panel span.whitespace-pre-line');
  const isWorking = async () => (await status.count()) === 1;
  const isFree = async () => (await status.count()) === 0;
  const button = page.getByRole('button', { name: 'Übernehmen', exact: true });
  const chip = (key, round = 1) => page.locator(`[data-chip="section:${id}:r${round}:${key}:desktop"]`);
  const choose = async (key) => {
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await chipSettled(app, `section:${id}:r1:${key}:desktop`);
    await chip(key).locator('[role="button"]').click();
    await waitFor(async () => (await button.count()) === 1, 'the variant is selected');
  };
  const textOnPage = async () =>
    (await canvas().locator(`[data-frame-box="page:desktop"] [studio-element-${id}]`).allInnerTexts()).join('\n');
  const stands = () => waitFor(async () => (await textOnPage()).includes(to), 'the pick stands on the page', 30_000);
  const read = () => readFile(join(product, `elements/${id}/${id}.html`), 'utf8');
  const lines = () =>
    page
      .locator('et-chat-panel')
      .getByText(/„B“ übernommen\./u)
      .count();

  await pick(other.label);
  await waitFor(async () => (await canvas().locator('[data-ready]').count()) > 0, 'the page paints');
  await writeRound(product, `${id}-round-1`, {
    a: { ...copy, recommended: true },
    b: { files: { ...copy.files, html: htmlOf(to) } },
  });
  await pick(label);
  await roundShown(app, { id, alternatives: ['a', 'b'], devices: BOTH });
  await waitFor(isFree, 'the agent is free');
  await input.fill(LONG);
  await input.press('Enter');
  await waitFor(isWorking, 'the agent works');

  return { ...app, open, isWorking, isFree, button, chip, choose, textOnPage, stands, read, lines };
};

for (const one of PRODUCTS) {
  const { name, files, id, other, from, to, later } = one;
  const htmlOf = (text) => files[`elements/${id}/${id}.html`].replace(from, text);

  test(
    `${name}: a variant picked beside a working agent stands at once and after the turn, the undo after that of the turn takes it back`,
    { timeout: 240_000 },
    async (t) => {
      const app = await besideWork(t, one, {
        other: {
          ...drawnFiles(files, other.id, 1, 'a', { recommended: true }),
          ...drawnFiles(files, other.id, 1, 'b', {}),
        },
      });
      const { page, open, isWorking, isFree, button, choose, textOnPage, stands, read, lines, shot } = app;
      const before = await read();
      await choose('b');
      await shot(`${name}-1-before`);
      await button.click({ timeout: 10_000 });
      await stands();
      assert.ok(await isWorking(), 'the agent is shown as working right after the pick');
      await page.waitForTimeout(1500);
      assert.ok(await isWorking(), 'the agent is still shown as working');
      await shot(`${name}-2-picked-beside-work`);

      await open('other');
      await open('end');
      await waitFor(isFree, 'the turn has ended');
      await page.waitForTimeout(1500);
      await waitFor(isFree, 'the agent has heard of the pick');
      assert.ok((await textOnPage()).includes(to), 'the pick stands after the turn');
      assert.match(await read(), new RegExp(to, 'u'));
      assert.equal(await lines(), 1);
      assert.equal(await page.getByText('nicht übernommen').count(), 0, 'Studio refuses nothing of the turn');
      await shot(`${name}-3-after-turn`);

      const { undoOnce } = stepButtonsOf(page);
      await undoOnce();
      assert.match(await read(), new RegExp(to, 'u'), 'the work of the turn goes first, the pick stands');
      await undoOnce();
      await waitFor(async () => !(await textOnPage()).includes(to), 'the page is back');
      assert.equal(await read(), before);
    },
  );

  test(
    `${name}: a double click beside a working agent picks once, and a later change of the turn there is offered`,
    { timeout: 240_000 },
    async (t) => {
      const app = await besideWork(t, one, {
        change: drawnFiles(files, id, 2, 'a', { html: htmlOf(later), direct: true }),
      });
      const { page, open, isFree, button, chip, choose, textOnPage, stands, read, lines } = app;
      await choose('b');
      await button.dblclick({ timeout: 10_000 });
      await stands();
      await page.waitForTimeout(1500);
      assert.equal(await lines(), 1, 'the double click picks once');
      const picked = await read();

      await open('change');
      await open('end');
      await waitFor(isFree, 'the turn has ended');
      await app.pick(one.label);
      await waitFor(async () => (await chip('a', 2).count()) === 1, 'the change is offered');
      assert.equal(await read(), picked, 'the pick stands');
      assert.ok((await textOnPage()).includes(to), 'the page shows the pick');
      assert.equal(await lines(), 1);
    },
  );

  test(
    `${name}: a pick the agent is just changing is refused beside the button, the chat stays as it is`,
    { timeout: 240_000 },
    async (t) => {
      const app = await besideWork(t, one, {
        rewrite: { [`pages/start/${id}-round-1/b.html`]: htmlOf(later) },
      });
      const { page, product, open, isWorking, button, choose, read, lines, shot } = app;
      const alert = page.locator('et-canvas').getByRole('alert');
      const before = await read();
      await choose('b');
      await open('rewrite');
      await waitFor(
        async () => (await readFile(join(product, `pages/start/${id}-round-1/b.html`), 'utf8')).includes(later),
        'the agent changes the variant',
      );
      await button.click({ timeout: 10_000 });
      await waitFor(async () => (await alert.count()) === 1, 'the refusal is shown', 30_000);
      assert.equal(await alert.innerText(), REFUSAL);
      assert.equal(await page.getByText(REFUSAL).count(), 1, 'the sentence stands once, not in the chat');
      assert.equal(await lines(), 0, 'the chat holds no line of the pick');
      assert.ok(await button.isEnabled(), 'the variant is selected again');
      assert.ok(await isWorking());
      assert.equal(await read(), before);
      await shot(`${name}-4-refused`);
      const [text, canvasBox] = await Promise.all([alert.boundingBox(), page.locator('et-canvas').boundingBox()]);
      assert.ok(
        text.x >= canvasBox.x && text.x + text.width <= canvasBox.x + canvasBox.width && text.y >= canvasBox.y,
        `the sentence lies in the canvas: ${JSON.stringify({ text, canvasBox })}`,
      );
      assert.ok(
        await alert.evaluate((line) => line.scrollWidth <= line.clientWidth && line.scrollHeight <= line.clientHeight),
        'the sentence is not cut',
      );

      await choose('a');
      await waitFor(async () => (await alert.count()) === 0, 'the next mark takes the sentence away', 10_000);
      await open('end');
    },
  );
}
