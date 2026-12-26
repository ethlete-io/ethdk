import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { productWritesSettled } from './queue.mjs';

const REPAIR = 'Antworte nicht darauf';
const WISHES = {
  lagerleitstand: ['Eine Lieferung aufspüren', 'Die Schichten planen'],
  tischlerei: ['Das passende Holz finden', 'Einen Termin anfragen'],
};

const FAKE = ({ dir, changes, repairs }) => `#!${process.execPath}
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
  const files = text.includes('${REPAIR}') ? ${JSON.stringify(repairs)} : text.includes('Mach das') ? ${JSON.stringify(changes)} : {};
  for (const [file, content] of Object.entries(files)) {
    const id = 'w' + Date.now() + path.basename(file);
    line({ type: 'assistant', message: { id: 'm' + id, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: file, content } }] } });
    fs.mkdirSync(path.dirname(file), { recursive: true });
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

const roundOf = (pageId, wishes, secondWishes = wishes) => {
  const at = `pages/${pageId}/layouts-round-1`;

  return Object.fromEntries(
    ['eins', 'zwei'].flatMap((id) => [
      [
        `${at}/${id}.html`,
        `<main><section data-section="${pageId}" data-name="Teil"><h1>Teil ${id}</h1></section></main>`,
      ],
      [`${at}/${id}.css`, 'h1 { margin: 0; }'],
      [
        `${at}/${id}.json`,
        JSON.stringify({
          name: id,
          why: 'Weil.',
          recommended: id === 'eins',
          meets: id === 'zwei' ? secondWishes : wishes,
          page: { name: pageId },
        }),
      ],
    ]),
  );
};

/** A Studio with a picked start page whose agent writes `changes` on „Mach das“ and `repairs` when Studio sends it back. */
const studioOf = async (t, one, { files, changes, repairs = {} }) => {
  const studio = await studioWith(t, one);
  const { folder, events } = studio;
  const inside = (all) => Object.fromEntries(Object.entries(all).map(([path, text]) => [join(folder, path), text]));
  await writeFile(
    join(studio.userData, 'bin/claude'),
    FAKE({ dir: studio.userData, changes: inside(changes), repairs: inside(repairs) }),
    { mode: 0o755 },
  );
  const idle = async () => {
    await until(() => events.findLast(({ type }) => type === 'busy')?.busy === false, 'the end of the work');
    await productWritesSettled();
  };
  const shown = () => events.findLast(({ type }) => type === 'start');
  const chats = async () => (await studio.chats()).map(({ text }) => text);
  await studio.untilShown('start', 1);
  await studio.pick(1);
  await until(studio.isNamed, 'the names');
  await idle();
  for (const [file, text] of Object.entries(inside(files))) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  }

  return {
    ...studio,
    shown,
    ask: async () => {
      await studio.call('chat:send', { text: 'Mach das.', step: 'startseite' });
      await until(async () => (await chats()).some((text) => text.includes('Mach das')), 'the turn');
      await idle();
    },
  };
};

for (const one of CASES) {
  const [found, planned] = WISHES[one.id];
  const briefOf = (met) =>
    JSON.stringify({ idea: one.id, wishes: [found, planned].map((text) => ({ text, met: met.includes(text) })) });

  test(`${one.id}: a page nobody picked goes with the turn that meets its wish, and undo brings it back`, async (t) => {
    const studio = await studioOf(t, one, {
      files: { 'start/brief.json': briefOf([]), ...roundOf('fund', [found]), ...roundOf('plan', [planned]) },
      changes: { 'start/brief.json': briefOf([found]) },
    });
    const { folder, shown } = studio;
    const pages = () =>
      shown()
        .pages.map(({ id }) => id)
        .filter((id) => id !== 'start');
    await until(() => shown().pages.length === 3, 'the pages nobody picked');
    await studio.call('page:show', { pageId: 'fund' });
    await until(() => shown().pageId === 'fund', 'the page on the canvas');
    await studio.ask();
    await until(() => shown().pages.length === 2, 'the page is gone');
    assert.deepEqual(pages(), ['plan']);
    assert.equal(shown().pageId, 'start');
    assert.equal(existsSync(join(folder, 'pages/fund')), false);

    await studio.call('state:undo');
    await until(() => shown().pages.length === 3, 'the page is back');
    assert.equal(shown().pageId, 'fund');
    assert.ok(existsSync(join(folder, 'pages/fund/layouts-round-1/zwei.html')));
    assert.equal(await readFile(join(folder, 'start/brief.json'), 'utf8'), briefOf([]));
  });

  test(`${one.id}: a page stays while one of its variants names no wish or cannot be read`, async (t) => {
    const studio = await studioOf(t, one, {
      files: {
        'start/brief.json': briefOf([]),
        ...roundOf('fund', [found]),
        ...roundOf('offen', [found], []),
        ...roundOf('kaputt', [found]),
        'pages/kaputt/layouts-round-1/zwei.json': '{ "name": ',
      },
      changes: { 'start/brief.json': briefOf([found]) },
    });
    await until(() => studio.shown().pages.length === 4, 'the pages nobody picked');
    await studio.ask();
    await until(() => !existsSync(join(studio.folder, 'pages/fund')), 'the met page is gone');
    for (const id of ['offen', 'kaputt'])
      assert.ok(existsSync(join(studio.folder, `pages/${id}/layouts-round-1/zwei.html`)), id);
  });

  test(`${one.id}: a page round drawn in the turn that meets its wish stays`, async (t) => {
    const studio = await studioOf(t, one, {
      files: { 'start/brief.json': briefOf([]) },
      changes: { ...roundOf('fund', [found]), 'start/brief.json': briefOf([found]) },
    });
    await studio.ask();
    assert.ok(existsSync(join(studio.folder, 'pages/fund/layouts-round-1/eins.html')));
  });

  test(`${one.id}: a data set the agent does not repair stands, and the chat says so`, async (t) => {
    const setOf = (field) => JSON.stringify({ name: 'Liste', fields: { [field]: field }, rows: [{ [field]: 'eins' }] });
    const studio = await studioOf(t, one, {
      files: {
        'data/liste.json': setOf('ort'),
        'components/aushang/aushang.html': '@for (one of liste(); track $index) {<p>{{ one.ort }}</p>}',
      },
      changes: { 'data/liste.json': setOf('platz') },
    });
    await studio.ask();
    const errors = () => studio.events.filter(({ type }) => type === 'error').map(({ text }) => text);
    await until(() => errors().length > 0, 'the line');
    assert.deepEqual(errors(), ['Die Daten sind geändert, aber noch nicht jede Stelle, die sie zeigt, passt dazu.']);
    assert.equal(await readFile(join(studio.folder, 'data/liste.json'), 'utf8'), setOf('platz'));
  });
}
