import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { waitFor } from './canvas-app.mjs';
import { BOTH, chipSettled, CLUB, copyOf, openProduct, roundShown, SHOP, writeRound } from './split-canvas.mjs';
import { workOf } from './step-buttons.mjs';

const fakeAgent = fileURLToPath(new URL('../../e2e/fake-agent.mjs', import.meta.url));
const LONG = 'Zeichne lange weiter';
const REGAL = 'elements/regal/regal.html';

const COLORS = 'foundations/colors/colors.json';
const STANDALONE_COLORS = await readFile(
  new URL(`./split-pages/tischlerei/${COLORS}`, import.meta.url),
  'utf8',
);

export const PRODUCTS = [
  {
    name: 'shop',
    sdkBase: true,
    files: { ...SHOP, [REGAL]: `${SHOP[REGAL]}\n<button et-button type="button">Alle ansehen</button>` },
    id: 'regal',
    label: 'Regal',
    other: { id: 'fuss', label: 'Fuss' },
    component: { id: 'sorte', label: 'Sorte' },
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
    component: { id: 'spiel', label: 'Spiel' },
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

export const drawnFiles = (files, id, round, key, { html, ...json }) =>
  Object.fromEntries([
    ...Object.entries({ ...copyOf(files, id).files, ...(html ? { html } : {}) }).map(([ending, text]) => [
      `pages/start/${id}-round-${round}/${key}.${ending}`,
      text,
    ]),
    [`pages/start/${id}-round-${round}/${key}.json`, JSON.stringify({ name: 'Weg', why: 'Weil.', ...json })],
  ]);

/** Studio with a round of two variants of the section `id`, while the agent works on its long turn. */
export const besideWork = async (t, { sdkBase, files, id, label, other, from, to }, steps, { args = [] } = {}) => {
  const open = await agentOf(t, steps);
  const app = await openProduct(t, files, { sdkBase, args });
  const { page, product, canvas, pick } = app;
  const copy = copyOf(files, id);
  const htmlOf = (text) => copy.files.html.replace(from, text);
  const input = page.getByLabel('Nachricht an den Agent');
  const { isWorking, isFree } = workOf(page);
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

  return { ...app, open, input, isWorking, isFree, button, chip, choose, textOnPage, stands, read, lines };
};
