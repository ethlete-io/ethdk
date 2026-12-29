import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { productWritesSettled } from './queue.mjs';
import { startStateOf } from './product-state.mjs';

const PAGE = 'pages/start/page.drawings.html';
const NAMED = 'neuer-name';
const REPAIR = 'Antworte nicht darauf';
const WHOLE = '<page data-drawing="Offen" data-press="offen"></page>';
const PRODUCTS = {
  lagerleitstand: {
    page: '<page data-drawing="Offen" [offen]="andere"></page>',
    pageError: '[offen]="andere" hat keinen festen Wert.',
    component: (tag) => `<div data-drawing="Voll">@for (eins of fehltData(); track $index) {<p ${tag}></p>}</div>`,
    componentError: 'fehlt der Datensatz "fehlt-data"',
  },
  tischlerei: {
    page: '<page data-drawing="Offen"><p studio-element-fehlt [offen]="true"></p></page>',
    pageError: 'Den Teil studio-element-fehlt gibt es nicht.',
    component: (tag) => `<div data-drawing="Voll"><p ${tag}></b></div>`,
    componentError: 'Unexpected closing tag "b"',
  },
};

const FAKE = ({ dir, broken, whole }) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
const end = (text) => {
  line({ type: 'assistant', message: { id: 'a' + Date.now(), content: [{ type: 'text', text }] } });
  line({ type: 'result', is_error: false, duration_ms: 1, result: text });
};
const act = (text) => {
  if (text.includes('Give names to the building blocks')) return end(fs.readFileSync(path.join(${JSON.stringify(dir)}, 'answer.txt'), 'utf8'));
  fs.appendFileSync(path.join(${JSON.stringify(dir)}, 'log.jsonl'), JSON.stringify({ kind: 'chat', text }) + '\\n');
  const isRepair = text.includes('${REPAIR}');
  const files = isRepair ? ${JSON.stringify(whole)} : text.includes('Zeig es offen') ? ${JSON.stringify(broken)} : {};
  for (const [file, content] of Object.entries(files)) {
    const id = 'w' + Date.now() + path.basename(file);
    line({ type: 'assistant', message: { id: 'm' + id, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: file, content } }] } });
    fs.writeFileSync(file, content);
    line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
  }
  end('Gut.');
};
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  for (const one of chunk.split('\\n').filter(Boolean)) act(JSON.stringify(JSON.parse(one).message.content));
});
setInterval(() => undefined, 1000);
`;

for (const one of CASES)
  test(`${one.id}: the error of one drawing goes back to the agent in the same turn, not to the chat`, async (t) => {
    const { page, pageError, component, componentError } = PRODUCTS[one.id];
    const studio = await studioWith(t, one);
    const { folder, userData, events } = studio;
    const tag = `studio-component-${NAMED}`;
    const own = `components/${NAMED}/${NAMED}.drawings.html`;
    const filesOf = (texts) =>
      Object.fromEntries(Object.entries(texts).map(([path, text]) => [join(folder, path), text]));
    const whole = { [PAGE]: WHOLE, [own]: `<div data-drawing="Voll"><p ${tag}></p></div>` };
    await writeFile(
      join(userData, 'bin/claude'),
      FAKE({ dir: userData, broken: filesOf({ [PAGE]: page, [own]: component(tag) }), whole: filesOf(whole) }),
      { mode: 0o755 },
    );

    const idle = async () => {
      await until(() => events.findLast(({ type }) => type === 'busy')?.busy === false, 'the end of the work');
      await productWritesSettled();
    };
    await studio.untilShown('start', 1);
    await studio.pick(1);
    // The new names land once no turn is open; before that the folder the agent writes to can still move.
    await until(studio.isNamed, 'the names');
    await idle();

    const repairsOf = async () =>
      (await studio.chats()).map(({ text }) => text).filter((text) => text.includes(REPAIR));
    await studio.call('chat:send', { text: 'Zeig es offen.', step: 'startseite' });
    await until(async () => (await repairsOf()).length > 0, 'the repair turn');
    await until(async () => (await readFile(join(folder, own), 'utf8')) === whole[own], 'the repaired files');
    await idle();

    const repairs = await repairsOf();
    assert.equal(repairs.length, 1, 'one repair turn');
    const [asked] = repairs.map((text) => JSON.parse(text));
    for (const [file, error] of [
      [PAGE, pageError],
      [own, componentError],
    ])
      assert.ok(asked.includes(`${file} ist ungültig: `) && asked.includes(error), asked);
    for (const [path, text] of Object.entries(whole)) assert.equal(await readFile(join(folder, path), 'utf8'), text);
    const { page: shown, errors } = await startStateOf(folder);
    assert.deepEqual(errors, []);
    const drawn = shown.components.find(({ id }) => id === NAMED).drawings;
    assert.deepEqual(
      [...shown.drawings, ...drawn.filter(({ id, error }) => error || !id.includes('-use-inputs-'))].map(
        ({ name, error }) => [name, error],
      ),
      [
        ['Offen', undefined],
        ['Voll', undefined],
      ],
    );
    assert.deepEqual(
      events.filter(({ type }) => type === 'error'),
      [],
    );
  });
