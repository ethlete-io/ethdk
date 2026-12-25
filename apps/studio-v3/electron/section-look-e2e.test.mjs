import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';
import { chipSettled, copyOf, openProduct } from './fixtures/split-canvas.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const shotDir = process.env['STUDIO_V3_FLOW_SHOTS'];
const AGENT_WORKS_MS = 6000;
const LOOK = 'So sieht deine Variante gerendert aus';
const PLACES = { lagerleitstand: 'auftraege', tischlerei: 'leistungen' };
const BUTTON =
  '<button class="knopf" type="button" aria-label="Suchen"><svg viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="8" r="7" fill="currentColor"/></svg></button>';
const HINT = '<p class="hinweis">Kleingedrucktes</p>';
const HINT_CSS = '\n.hinweis { font-size: 12px; transform: scale(0.5); }';
const knopfOf = (place) =>
  `\n.knopf { display: flex; align-items: ${place}; justify-content: center; width: 48px; height: 48px; padding: 0; border: 1px solid; border-radius: 50%; }`;

const filesOf = async (t, one) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-look-product-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeSectionPick(dir, one, { named: true });
  const paths = (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .filter((path) => /^(?:elements|components|data|assets)\/|^pages\/start\/page\.|^parts\.json$/u.test(path));

  return Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(dir, path), 'utf8')])),
  );
};

const agentOf = async (scriptOf) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-look-agent-'));
  const [bin, scriptPath, log, gate] = ['bin', 'script.json', 'turns.log', 'repair'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(scriptPath, JSON.stringify(scriptOf(gate)));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: scriptPath,
    FAKE_AGENT_TURN_LOG: log,
    STUDIO_V3_RECORD: '',
  });
  const clear = async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  };
  const looks = async () =>
    (await readFile(log, 'utf8').catch(() => ''))
      .split('\n')
      .filter((line) => line.includes(LOOK))
      .map((line) => JSON.parse(line));

  return { looks, open: () => writeFile(gate, ''), clear };
};

const sizeOfPng = async (path) => {
  const head = await readFile(path);

  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
};

const opened = async (t, { files, label, clear }) => {
  const app = await openProduct(t, files).finally(() => t.after(clear));
  const { page, pick, framesOf } = app;
  await pick(label);
  await waitFor(async () => (await framesOf()).some((frame) => frame.ready), 'the page paints');
  const send = async (text) => {
    const input = page.getByLabel('Nachricht an den Agent');
    await input.fill(text);
    await input.press('Enter');
  };
  const undo = page.locator('et-chat-panel').getByRole('button', { name: 'Rückgängig', exact: true });
  const isTaken = async () => (await undo.count()) === 1 && (await undo.isEnabled());

  return { ...app, send, isTaken };
};

const labelOf = (files, id) => JSON.parse(files[`elements/${id}/${id}.json`] ?? '{}').name ?? id;

for (const one of PICKS.filter(({ name }) => PLACES[name])) {
  const id = PLACES[one.name];
  const round = `pages/start/${id}-round-1`;
  const direct = { [`${round}/a.json`]: JSON.stringify({ name: 'Suche dazu', why: 'Weil.', direct: true }) };
  const filesWith = (files, change) => ({
    ...Object.fromEntries(
      Object.entries(copyOf(files, id).files).map(([ending, text]) => [
        `${round}/a.${ending}`,
        change[ending]?.(text) ?? text,
      ]),
    ),
    ...direct,
  });

  test(
    `${one.name}: a direct change of a section is seen by its agent and repaired before it is taken over`,
    { timeout: 270_000 },
    async (t) => {
      const files = await filesOf(t, one);
      const html = (text) => `${text}\n${BUTTON}\n${HINT}`;
      const agent = await agentOf((gate) => [
        {
          when: LOOK,
          say: 'Repariert.',
          gate,
          files: { [`${round}/a.css`]: `${copyOf(files, id).files.css}${knopfOf('center')}` },
        },
        {
          when: 'Bau eine Suche ein',
          say: 'Fertig.',
          files: filesWith(files, { html, css: (text) => `${text}${HINT_CSS}${knopfOf('flex-start')}` }),
        },
      ]);
      const { page, product, send, isTaken, shot } = await opened(t, {
        files,
        label: labelOf(files, id),
        clear: agent.clear,
      });
      const htmlNow = () => readFile(join(product, `elements/${id}/${id}.html`), 'utf8');
      const sentAt = Date.now();
      await send('Bau eine Suche ein');
      await waitFor(async () => (await agent.looks()).length === 1, 'the agent gets the pictures', 60_000);
      t.diagnostic(`${one.name}: wish to look ${Date.now() - sentAt} ms`);
      const [text] = await agent.looks();
      assert.deepEqual(
        [...JSON.stringify(text).matchAll(/- (Mobil, Abschnitt[^\\]+)/gu)].map(([, line]) => line),
        [`Mobil, Abschnitt „${id}“, p.hinweis: Text nur 6 px groß gezeichnet, zu klein zum Lesen – „Kleingedrucktes“`],
      );
      const paths = [...JSON.stringify(text).matchAll(/ px\): ([^\\"]+\.png)/gu)].map(([, path]) => path);
      assert.deepEqual(
        paths.map((path) => basename(path)),
        [`${id}-1-a-desktop.png`, `${id}-1-a-phone.png`],
      );
      for (const path of paths) {
        const { width, height } = await sizeOfPng(path);
        t.diagnostic(`${basename(path)}: ${width}×${height}`);
        assert.ok(width && height < 2401);
        if (shotDir) await copyFile(path, join(shotDir, `${one.name}-${basename(path)}`));
      }
      await shot(`${one.name}-in-work`);
      assert.equal(await isTaken(), false, 'nothing is taken over while the agent looks');
      assert.doesNotMatch(await htmlNow(), /Suchen/u);
      assert.equal(await page.getByText(LOOK).count(), 0, 'the look has no chat line');

      const openAt = Date.now();
      await agent.open();
      await waitFor(isTaken, 'the change is taken over', 60_000);
      t.diagnostic(`${one.name}: repair to taken ${Date.now() - openAt} ms`);
      assert.match(await htmlNow(), /<button[^>]*\bitems-center\b[^>]*aria-label="Suchen"/u);
      assert.equal((await agent.looks()).length, 1, 'one look for one change');
      await shot(`${one.name}-taken`);
    },
  );

  test(
    `${one.name}: a direct change that looks the same on both devices goes without a look`,
    { timeout: 270_000 },
    async (t) => {
      const files = await filesOf(t, one);
      const agent = await agentOf((gate) => [
        {
          when: 'Räum das Markup auf',
          say: 'Fertig.',
          gate,
          files: filesWith(files, { html: (text) => `${text}\n<span class="leer" hidden></span>` }),
        },
      ]);
      const { send, isTaken } = await opened(t, { files, label: labelOf(files, id), clear: agent.clear });
      await send('Räum das Markup auf');
      await delay(AGENT_WORKS_MS);
      const drawnAt = Date.now();
      await agent.open();
      await waitFor(isTaken, 'the change is taken over', 60_000);
      t.diagnostic(`${one.name}: same picture, drawn to taken ${Date.now() - drawnAt} ms`);
      assert.deepEqual(await agent.looks(), []);
    },
  );

  test(
    `${one.name}: the alternatives are on the canvas once their agent has looked at them, not in work, and the person takes one`,
    { timeout: 270_000 },
    async (t) => {
      const files = await filesOf(t, one);
      const drawn = filesWith(files, { html: (text) => `${text}\n${BUTTON}` });
      const alternatives = Object.fromEntries(
        ['a', 'b'].flatMap((id) =>
          Object.entries({
            ...drawn,
            [`${round}/a.json`]: JSON.stringify({ name: `Suche ${id}`, why: 'Weil.', recommended: id === 'a' }),
          }).map(([path, text]) => [path.replace('/a.', `/${id}.`), text]),
        ),
      );
      const agent = await agentOf((gate) => [
        { when: LOOK, say: 'Gut so.', gate },
        { when: 'Zeig mir zwei Suchen', say: 'Fertig.', files: alternatives },
      ]);
      const app = await opened(t, { files, label: labelOf(files, id), clear: agent.clear });
      const { page, product, send, framesOf } = app;
      await send('Zeig mir zwei Suchen');
      await waitFor(async () => (await agent.looks()).length === 1, 'the agent gets the pictures', 60_000);
      const chip = `section:${id}:r1:a:desktop`;
      const isShown = async () => (await page.locator(`[data-chip="${chip}"]`).count()) > 0;
      const standing = (await framesOf()).length;
      await delay(1500);
      assert.equal(await isShown(), false, 'the alternatives are not there while their agent looks');
      assert.equal((await framesOf()).length, standing);
      await agent.open();
      await waitFor(isShown, 'the alternatives');
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await chipSettled(app, chip);
      await page.locator(`[data-chip="${chip}"] [role="button"]`).click();
      assert.equal(await page.getByText('in Arbeit', { exact: true }).count(), 0);
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await waitFor(
        async () => /Suchen/u.test(await readFile(join(product, `elements/${id}/${id}.html`), 'utf8')),
        'the pick is written',
      );
      assert.equal((await agent.looks()).length, 1, 'no further look');
    },
  );
}
