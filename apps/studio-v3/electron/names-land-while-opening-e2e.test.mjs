import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const DELETE_MS = 1_000;

test('names that land while the canvas loads the page show no error', { timeout: 200_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-names-open-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bin = join(dir, 'bin');
  const answerNow = join(dir, 'answer-now');
  await mkdir(bin);
  await writeFile(
    join(bin, 'claude'),
    `#!/bin/sh\nwhile [ ! -e "${answerNow}" ] && [ -d "${dir}" ]; do sleep 0.05; done\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(join(dir, 'script.json'), '[]');
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: join(dir, 'script.json'),
    STUDIO_V3_RECORD: '',
  });

  const split = join(dir, 'split');
  await mkdir(split);
  await writeSectionPick(split, PICKS[0]);
  const files = {};
  for (const entry of await readdir(split, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);
    const own = path.slice(split.length + 1);
    if (entry.isFile() && /^(?:elements|components|data|assets)\/|^pages\/start\/page\./u.test(own))
      files[own] = await readFile(path, 'utf8');
  }
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete/design/produkt-a');
  await writeSplitPage(product, { ...files, 'pages/start/changes.json': '{}' });
  for (const unused of ['elements/liste', 'components/karte']) await rm(join(product, unused), { recursive: true });
  const componentsNow = () => readdir(join(product, 'components'));
  const before = await componentsNow();

  const { page } = await launchCanvasApp(t, { dir, project });
  const errors = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const asked = Promise.withResolvers();
  const goesOn = Promise.withResolvers();
  await page.route(/produkt-a\/components\/[^/]+\/[^/]+\.component\.ts/u, async (route) => {
    asked.resolve();
    await goesOn.promise;
    await route.continue();
  });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();
  await asked.promise;
  await writeFile(answerNow, '');
  await waitFor(async () => (await componentsNow()).some((id) => !before.includes(id)), 'the named components', 60_000);
  await delay(DELETE_MS);
  goesOn.resolve();

  const isWritten = async () =>
    !existsSync(join(product, 'start/replacing.json')) && (await componentsNow()).some((id) => !before.includes(id));
  await waitFor(isWritten, 'the end of the write', 30_000);
  const gone = before.filter((id) => !existsSync(join(product, 'components', id)));
  assert.ok(gone.length > 0, 'the old components are deleted');
  const shown = () =>
    page
      .frames()
      .find((frame) => frame.url().includes('canvas.html'))
      .locator('[data-frame-box]')
      .evaluateAll((boxes) =>
        boxes.map((box) => ({
          isReady: !!box.querySelector('[data-ready]'),
          error: box.querySelector('[data-design-error], [data-section-error]')?.textContent ?? null,
        })),
      );
  for (const end = Date.now() + 3_000; Date.now() < end; await delay(50))
    assert.deepEqual(
      (await shown()).flatMap(({ error }) => error ?? []),
      [],
    );
  assert.ok((await shown()).every(({ isReady }) => isReady));
  assert.deepEqual(errors, []);
});
