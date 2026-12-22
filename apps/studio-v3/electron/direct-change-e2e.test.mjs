import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, copyOf, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

const PRODUCTS = [
  {
    name: 'shop',
    files: SHOP,
    id: 'fuss',
    label: 'Fuss',
    gone: '<p>Versand ab 39 Euro frei</p>',
    to: '<p>Versand</p>',
  },
  { name: 'club', files: CLUB, id: 'verein', label: 'Verein', gone: '<h2>Kommt vorbei</h2>', to: '' },
];

const agentOf = async (t, script) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-direct-agent-'));
  await mkdir(join(dir, 'bin'));
  await writeFile(join(dir, 'bin', 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(dir, 'bin', 'claude'), 0o755);
  await writeFile(join(dir, 'script.json'), JSON.stringify(script));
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
};

const textOf = (markup) => markup.replace(/<[^>]+>/gu, '');

const pageFilesIn = async (product) =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(product, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(product.length + 1))
        .filter((path) => /^(?:elements|components|pages)\//u.test(path) && !/-round-|\.page\./u.test(path))
        .sort()
        .map(async (path) => [path, await readFile(join(product, path), 'utf8')]),
    ),
  );

for (const { name, files, id, label, gone, to } of PRODUCTS) {
  test(
    `${name}: a clear wish changes the page at once and is undone, a broken one leaves it`,
    { timeout: 240_000 },
    async (t) => {
      const drawn = (number, html) => ({
        ...Object.fromEntries(
          Object.entries(copyOf(files, id).files).map(([ending, text]) => [
            `pages/start/${id}-round-${number}/a.${ending}`,
            ending === 'html' ? html : text,
          ]),
        ),
        [`pages/start/${id}-round-${number}/a.json`]: JSON.stringify({
          name: 'Text gekürzt',
          why: 'Weil.',
          direct: true,
        }),
      });
      const html = files[`elements/${id}/${id}.html`];
      await agentOf(t, [
        { when: 'Kürze den Text', files: drawn(1, html.replace(gone, to)), say: 'Fertig.' },
        { when: 'Mach es kaputt', files: drawn(1, '<p>{{ fehlt }}</p>'), say: 'Fertig.' },
      ]);
      const app = await openProduct(t, files);
      const { page, product, pick, shot, framesOf } = app;
      const undo = page.getByRole('button', { name: 'Rückgängig', exact: true });
      const read = async () => (await pageFilesIn(product))[`elements/${id}/${id}.html`];
      const send = async (text) => {
        await page.getByLabel('Nachricht an den Agent').fill(text);
        await page.keyboard.press('Enter');
      };
      const pageText = async () => (await framesOf()).find((frame) => frame.id === 'page:desktop')?.text ?? '';
      const goneText = textOf(gone);
      await pick(label);
      await waitFor(async () => (await framesOf()).some((frame) => frame.ready), 'the page paints');
      const before = await pageFilesIn(product);
      await shot(`direct-${name}-1-before`);

      await send('Kürze den Text');
      await waitFor(
        async () => (await undo.count()) === 1 && (await undo.isEnabled()),
        'the change can be undone',
        60_000,
      );
      await shot(`direct-${name}-2a-line`);
      assert.equal(await page.getByText(`${label}: Text gekürzt.`).count(), 1);
      assert.equal(textOf(await read()), textOf(html.replace(gone, to)));
      assert.equal(await page.locator(`[data-chip^="section:${id}:r"]`).count(), 0, 'no alternatives');
      await pick('Startseite');
      await waitFor(
        async () => (await pageText()) && !(await pageText()).includes(goneText),
        'the page shows the change',
      );
      await shot(`direct-${name}-2-after`);

      await undo.click();
      await page.getByText('Rückgängig gemacht:').waitFor();
      await waitFor(async () => (await pageText()).includes(goneText), 'the page is back');
      const { 'pages/start/changes.json': asked, ...restored } = await pageFilesIn(product);
      const { 'pages/start/changes.json': askedBefore, ...original } = before;
      assert.deepEqual(restored, original);
      assert.deepEqual(JSON.parse(asked).settledAt ?? {}, JSON.parse(askedBefore).settledAt ?? {});
      await waitFor(() => page.getByLabel('Nachricht an den Agent').isEnabled(), 'the agent is done');

      await pick(label);
      await send('Mach es kaputt');
      const failed = page.getByText('Die Änderung „Text gekürzt“ hat nicht geklappt. Die Seite bleibt, wie sie war.');
      await failed.waitFor({ timeout: 60_000 });
      assert.equal(await failed.count(), 1);
      assert.equal(await read(), html);
      assert.equal(await page.getByText('hat noch einen Fehler').count(), 0);
      await shot(`direct-${name}-3-failed`);
    },
  );
}
