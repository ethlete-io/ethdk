import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const PRODUCTS = {
  tischlerei: {
    kind: 'moebel',
    names: ['Eichenbank', 'Esstisch'],
    next: 'Eckbank',
    detail: { label: 'Holz', was: 'Eiche', next: 'Ulme' },
    plain: { key: 'arbeit', rows: ['Hobeln', 'Leimen'], added: 'Sägen', next: 'Verleimen' },
  },
  lagerleitstand: {
    kind: 'lieferungen',
    names: ['Nord 71', 'Ulme 72'],
    next: 'Nord 99',
    detail: { label: 'Rampe', was: '4', next: '6' },
    plain: { key: 'schicht', rows: ['Früh', 'Spät'], added: 'Nacht', next: 'Spät, kurz' },
  },
};
const WISH = 'Ergänze die Liste.';
const loopOf = (list, name, field) =>
  `<section data-section="${list}" data-name="${name}" style="padding: 24px"><h2>${name}</h2>@for (one of ${list}(); track $index) {<p>{{ one.${field} }}</p>}</section>`;

/** Writes `text` into `path` when asked for the wish, and ends its turn once the file `gate` exists. */
const agentOf = ({ path, text, gate }) => `#!${process.execPath}
const fs = require('node:fs');
let count = 0;
const reply = (text) => {
  const message = { id: 'msg-' + process.pid + '-' + ++count, content: [{ type: 'text', text }] };
  console.log(JSON.stringify({ type: 'assistant', message }));
  console.log(JSON.stringify({ type: 'result', is_error: false, duration_ms: 1, result: text }));
};
const end = () => (fs.existsSync(${JSON.stringify(gate)}) ? reply('Die Liste ist ergänzt.') : setTimeout(end, 50));
let buffer = '';
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  buffer += chunk;
  const lines = buffer.split('\\n');
  buffer = lines.pop();
  for (const line of lines.filter(Boolean)) {
    if (!line.includes(${JSON.stringify(WISH)})) reply('Gut.');
    else {
      fs.writeFileSync(${JSON.stringify(path)}, ${JSON.stringify(text)});
      end();
    }
  }
});
setInterval(() => undefined, 1000);
`;

for (const [name, { kind, names, next, detail, plain }] of Object.entries(PRODUCTS))
  test(
    `${name}: an edit in "Daten" leaves what another list or the agent wrote since the list was read`,
    { timeout: 300_000 },
    async (t) => {
      const bin = await mkdtemp(join(tmpdir(), 'studio-v3-stale-entry-'));
      const { PATH } = process.env;
      process.env.PATH = [bin, PATH].join(delimiter);
      t.after(async () => {
        process.env.PATH = PATH;
        await rm(bin, { recursive: true, force: true });
      });
      const rows = names.map((_, index) => ({ id: `eintrag-${index}` }));
      const plainOf = (texts) =>
        JSON.stringify({
          name: 'Dritte Liste',
          fields: { [plain.key]: 'Text' },
          rows: texts.map((text) => ({ [plain.key]: text })),
        });
      const { page, product, pick, shot } = await openProduct(t, {
        [`data/entries/${kind}.json`]: JSON.stringify({
          fields: { name: 'Name', detail: detail.label },
          entries: Object.fromEntries(
            names.map((text, index) => [`eintrag-${index}`, { name: text, detail: detail.was }]),
          ),
        }),
        'data/erste.json': JSON.stringify({ name: 'Erste Liste', entries: kind, rows }),
        'data/zweite.json': JSON.stringify({ name: 'Zweite Liste', entries: kind, rows }),
        'data/dritte.json': plainOf(plain.rows),
        'pages/start/page.html': `${loopOf('erste', 'Oben', 'name')}${loopOf('zweite', 'Mitte', 'detail')}${loopOf('dritte', 'Unten', plain.key)}`,
        'pages/start/page.css': '',
      });
      const json = async (path) => JSON.parse(await readFile(join(product, path), 'utf8'));
      const cell = (list, at) => page.locator(`[data-data-entry="${list}"] [data-data-cell="${at}"] input`);
      const shows = (list, at, text) =>
        waitFor(async () => (await cell(list, at).inputValue()) === text, `${list} ${at} shows ${text}`);
      await pick('Erste Liste');
      await shows('zweite', '0:name', names[0]);

      const readAgainMs = await page.evaluate(
        async ([changedName, changedDetail]) => {
          const inputOf = (list, at) =>
            document.querySelector(`[data-data-entry="${list}"] [data-data-cell="${at}"] input`);
          const edit = (input, text) => {
            input.value = text;
            input.dispatchEvent(new InputEvent('input', { bubbles: true }));
            input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
          };
          const start = performance.now();
          edit(inputOf('erste', '0:name'), changedName);
          edit(inputOf('zweite', '0:detail'), changedDetail);
          while (inputOf('erste', '0:detail').value !== changedDetail && performance.now() - start < 20_000)
            await new Promise((resolve) => setTimeout(resolve, 5));

          return performance.now() - start;
        },
        [next, detail.next],
      );
      t.diagnostic(`both edits are shown after ${Math.round(readAgainMs)} ms`);
      assert.deepEqual((await json(`data/entries/${kind}.json`)).entries['eintrag-0'], {
        name: next,
        detail: detail.next,
      });
      await shows('zweite', '0:name', next);

      const gate = join(bin, 'gate');
      await writeFile(
        join(bin, 'claude'),
        agentOf({ path: join(product, 'data/dritte.json'), text: plainOf([plain.added, ...plain.rows]), gate }),
        { mode: 0o755 },
      );
      await page.locator('et-chat-panel textarea').last().fill(WISH);
      await page.getByRole('button', { name: 'Senden', exact: true }).click();
      await waitFor(async () => (await json('data/dritte.json')).rows.length === 3, 'the agent added a row');
      await page.waitForTimeout(3_000);
      const seen = await page.locator('[data-data-entry="dritte"] [data-data-row]').count();
      t.diagnostic(`3 s after the agent wrote its third row, "Daten" shows ${seen} rows`);
      await cell('dritte', `1:${plain.key}`).fill(plain.next);
      await cell('dritte', `1:${plain.key}`).press('Tab');
      const expected = [plain.added, plain.rows[0], plain.next];
      const textsNow = async () => (await json('data/dritte.json')).rows.map((row) => row[plain.key]);
      await waitFor(async () => (await textsNow()).includes(plain.next), 'the edit is written');
      assert.deepEqual(await textsNow(), expected);
      await shows('dritte', `2:${plain.key}`, plain.next);
      await shot(`${name}-while-the-agent-writes`);
      await writeFile(gate, '');
      await page.locator('et-chat-panel').getByText('Die Liste ist ergänzt.').waitFor({ timeout: 30_000 });
      assert.deepEqual(await textsNow(), expected);
    },
  );
