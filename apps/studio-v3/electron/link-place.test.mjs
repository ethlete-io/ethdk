import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { pageOfferOf, pageWishOf } from '../src/app/missing-page.ts';
import { adoptOption } from './adopt.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf, CASES, productOf } from './fixtures/further-studio.mjs';
import { startStateOf } from './product-state.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const FAKE_CODEX = `import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const { FAKE_AGENT_PROJECT, FAKE_AGENT_SCRIPT, FAKE_AGENT_TURN_LOG } = process.env;
const text = readFileSync(0, 'utf8');
appendFileSync(FAKE_AGENT_TURN_LOG, JSON.stringify(text) + '\\n');
const step = JSON.parse(readFileSync(FAKE_AGENT_SCRIPT, 'utf8')).find(({ when }) => text.includes(when));
for (const [path, content] of Object.entries(step?.files ?? {})) {
  const file = join(FAKE_AGENT_PROJECT, '.ethlete/design/produkt-a', path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}
const line = (event) => console.log(JSON.stringify(event));
line({ type: 'thread.started', thread_id: 'thread-1' });
line({ type: 'item.completed', item: { id: 'i1', type: 'agent_message', text: step?.say ?? 'ok' } });
line({ type: 'turn.completed', usage: {} });
`;
const [lager, tischlerei] = CASES;
const PRODUCTS = [
  { one: lager, name: 'Nach Halle filtern' },
  { one: tischlerei, name: 'Aufmaß anfragen' },
];
const ID = 'spaeter';

for (const cli of ['claude', 'codex'])
  for (const { one, name } of PRODUCTS)
    test(`${cli}, ${one.id}: what opens on the page meets the wish, and a control that still leads nowhere is named`, async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-link-place-'));
      const { project, product } = await productOf(dir, one);
      const control = `<button type="button" data-page="${ID}">${name}</button>`;
      const seite = join(product, 'pages/start/layouts-round-1/seite.html');
      const html = await readFile(seite, 'utf8');
      await writeFile(seite, html.replace('</nav>', `$&${control}`).replace(/<\/h[12]>/u, `$&${control}`));
      await adoptOption(product, { change: { id: 'x', text: 'x' }, step: 'startseite', round: 1, id: 'seite' });

      const { pages, openWishes } = await startStateOf(product);
      const wish = openWishes[0];
      const htmlOf = (id) => readFile(join(product, `elements/${id}/${id}.html`), 'utf8').catch(() => '');
      const holding = [];
      for (const { id } of pages[0].page.sections)
        if ((await htmlOf(id)).includes(`data-page="${ID}"`)) holding.push(id);
      const [other, section] = holding;
      assert.equal(holding.length, 2, 'two sections hold the control');
      const message = pageWishOf(pageOfferOf({ id: ID, name, section }, { pages, on: 'start' }), pages);

      const bin = join(dir, 'bin');
      await mkdir(bin);
      await writeFile(join(dir, 'codex.mjs'), FAKE_CODEX);
      for (const [file, script] of [
        ['claude', fakeAgent],
        ['codex', join(dir, 'codex.mjs')],
      ]) {
        await writeFile(join(bin, file), `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
        await chmod(join(bin, file), 0o755);
      }
      await writeFile(join(dir, 'studio-v3-agent.json'), JSON.stringify({ cli }));
      const opened = (await htmlOf(section)).replace(control, `<details><summary>${name}</summary>Hier</details>`);
      const source = await readFile(join(product, `elements/${section}/${section}.component.ts`), 'utf8').catch(
        () => undefined,
      );
      const draw = (key, meets) =>
        alternativeOf(`pages/start/${section}-round-1`, key, { html: opened, css: '', source, more: { meets } });
      await writeFile(
        join(dir, 'script.json'),
        JSON.stringify([
          { when: message.text, say: 'Zwei Wege.', files: { ...draw('a', [wish]), ...draw('b', [wish]) } },
        ]),
      );
      const log = join(dir, 'turns.log');
      const previous = { ...process.env };
      Object.assign(process.env, {
        PATH: [bin, process.env.PATH].join(delimiter),
        STUDIO_V3_PROJECT: project,
        STUDIO_V3_RECORD: '',
        STUDIO_V3_AGENT_LOG: '',
        CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
        CODEX_HOME: join(dir, 'codex-config'),
        FAKE_AGENT_PROJECT: project,
        FAKE_AGENT_SCRIPT: join(dir, 'script.json'),
        FAKE_AGENT_TURN_LOG: log,
      });
      const handlers = new Map();
      const events = [];
      const stop = registerStudioIpc({
        ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
        dialog: {},
        app: { getPath: () => dir },
        window: {
          isDestroyed: () => false,
          webContents: { on: () => undefined, send: (_name, event) => events.push(event) },
        },
        layoutFanOut: { renderCheck: async () => ({ findings: [], shots: [] }) },
      });
      t.after(async () => {
        await stop();
        process.env = previous;
        await rm(dir, { recursive: true, force: true });
      });
      const call = (channel, more) =>
        handlers.get(channel)({}, { key: 'chat', productId: 'produkt-a', step: 'startseite', ...more });
      const turns = () => readFile(log, 'utf8').catch(() => '');
      const rounds = () => events.findLast(({ type }) => type === 'start')?.sectionRounds ?? [];

      await call('product:watch');
      await call('chat:send', message);
      await waitFor(() => rounds().some(({ section: id }) => id === section), 'the round', 30_000);
      await waitFor(() => events.findLast(({ type }) => type === 'busy')?.busy === false, 'the turn ends', 30_000);
      const asked = await turns();
      assert.ok(asked.includes(message.text) && asked.includes(`data-page=\\"${ID}`), 'the agent reads words and id');

      await call('option:adopt', { round: 1, id: 'a', section, text: 'Weg a übernommen.' });
      await waitFor(async () => (await turns()).includes('Weg a übernommen.'), 'the pick reaches the agent', 30_000);
      const told = (await turns()).split('\n').findLast((line) => line.includes('Weg a übernommen.'));
      assert.ok(told.includes(`Links ohne Seite: elements/${other}/${other}.html.`), told.slice(-600));
      assert.deepEqual((await startStateOf(product)).openWishes, openWishes.slice(1));
      assert.ok(!(await htmlOf(section)).includes('data-page'), 'the control that opens it is no longer open');
    });
