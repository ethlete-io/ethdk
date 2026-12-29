import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { productWritesSettled } from './queue.mjs';

const REPAIR = 'Antworte nicht darauf';
const PRODUCTS = {
  lagerleitstand: { set: 'lieferungen', field: 'rampe', other: 'menge' },
  tischlerei: { set: 'offene-stellen', field: 'beginn', other: 'ort' },
};
const setOf = (fields) =>
  JSON.stringify({
    name: 'Liste',
    fields: Object.fromEntries(fields.map((field) => [field, field])),
    rows: [Object.fromEntries(fields.map((field) => [field, 'eins']))],
  });
const listOfEntries = JSON.stringify({ name: 'Liste', entries: 'posten', rows: [{ id: 'eins' }] });
const entriesOf = (fields) =>
  JSON.stringify({
    fields: Object.fromEntries(fields.map((field) => [field, field])),
    entries: { eins: Object.fromEntries(fields.map((field) => [field, 'eins'])) },
  });
const classOf = (name, body) =>
  `import { Component, computed } from '@angular/core';\nimport { injectStudioRows } from 'studio:design';\n\n@Component({ selector: '${name}', templateUrl: './${name}.html' })\nexport class Teil {\n${body}}\n`;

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
  const files = text.includes('${REPAIR}') ? ${JSON.stringify(repairs)} : text.includes('Kürze die Liste') ? ${JSON.stringify(changes)} : {};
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

for (const [one, hasEntries] of CASES.flatMap((one) => [
  [one, false],
  [one, true],
]))
  test(`${one.id}: a change of ${hasEntries ? 'the entries of a shared data set' : 'a shared data set'} goes back to the agent with every open variant, component and further page it breaks`, async (t) => {
    const { set, field, other } = PRODUCTS[one.id];
    const member = set.replace(/-(.)/gu, (_, letter) => letter.toUpperCase());
    const studio = await studioWith(t, one);
    const { folder, events } = studio;
    const data = join(folder, `data/${set}.json`);
    const changedFile = hasEntries ? join(folder, 'data/entries/posten.json') : data;
    const contentOf = hasEntries ? entriesOf : setOf;
    const round = 'pages/team/layouts-round-1';
    const files = {
      ...(hasEntries ? { [data]: listOfEntries } : {}),
      [changedFile]: contentOf([field, other]),
      [join(folder, `${round}/schleife.html`)]:
        `<main><section data-section="team" data-name="Team">@for (one of ${member}(); track $index) {<p>{{ one.${field} }}</p>}</section></main>`,
      [join(folder, `${round}/klasse.html`)]:
        `<main><section data-section="team" data-name="Team">@for (one of treffer(); track $index) {<p>{{ one.${field} }}</p>}</section></main>`,
      [join(folder, `${round}/klasse.component.ts`)]: classOf(
        'klasse',
        `  protected readonly ${member} = injectStudioRows('${set}');\n  protected readonly treffer = computed(() => this.${member}().filter((zeile) => zeile.${other} !== ''));\n`,
      ),
      [join(folder, 'components/aushang/aushang.html')]: '<p>{{ erste() }}</p>',
      [join(folder, 'components/aushang/aushang.component.ts')]: classOf(
        'aushang',
        `  protected readonly ${member} = injectStudioRows('${set}');\n  protected readonly erste = computed(() => this.${member}().map((zeile) => zeile.${field}).join());\n`,
      ),
    };
    const further = 'pages/kontakt';
    Object.assign(files, {
      [join(folder, `${further}/page.json`)]: JSON.stringify({ free: true, split: true, name: 'Kontakt' }),
      [join(folder, `${further}/content.html`)]:
        `<section data-section="kontakt" data-name="Kontakt"><h1>{{ zuerst() }}</h1>@for (one of gefiltert(); track $index) {<p>{{ one.${field} }}</p>}</section>`,
      [join(folder, `${further}/content.css`)]: 'h1 { margin: 0; }',
      [join(folder, `${further}/content.component.ts`)]: classOf(
        'kontakt',
        `  protected readonly eintraege = injectStudioRows('${set}');\n  protected readonly gefiltert = computed(() => this.eintraege().filter((zeile) => zeile.${other} !== ''));\n  protected readonly zuerst = computed(() => this.eintraege().map((zeile) => zeile.${field}).join());\n`,
      ),
    });
    for (const id of ['schleife', 'klasse']) {
      files[join(folder, `${round}/${id}.css`)] = 'p { margin: 0; }';
      files[join(folder, `${round}/${id}.json`)] = JSON.stringify({
        name: id,
        why: 'Weil.',
        recommended: id === 'klasse',
        page: { name: 'Team' },
      });
    }
    await writeFile(
      join(studio.userData, 'bin/claude'),
      FAKE({
        dir: studio.userData,
        changes: { [changedFile]: contentOf([other]) },
        repairs: { [changedFile]: contentOf([field, other]) },
      }),
      { mode: 0o755 },
    );
    const idle = async () => {
      await until(() => events.findLast(({ type }) => type === 'busy')?.busy === false, 'the end of the work');
      await productWritesSettled();
    };
    await studio.untilShown('start', 1);
    await studio.pick(1);
    await until(studio.isNamed, 'the names');
    await idle();
    for (const [file, text] of Object.entries(files)) {
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, text);
    }
    await until(
      () => events.findLast(({ type }) => type === 'start')?.pages.some(({ id }) => id === 'team'),
      'the page nobody picked',
    );
    await studio.call('page:show', { pageId: 'start' });
    await until(() => events.findLast(({ type }) => type === 'start')?.pageId === 'start', 'the start page');

    await studio.call('chat:send', { text: 'Kürze die Liste.', step: 'startseite' });
    const chats = async () => (await studio.chats()).map(({ text }) => text);
    await until(async () => (await chats()).some((text) => text.includes('Kürze die Liste')), 'the turn');
    await idle();
    const repairs = (await chats()).filter((text) => text.includes(REPAIR));
    assert.equal(repairs.length, 1, 'one repair turn');
    const lines = JSON.parse(repairs[0]).split('\n');
    for (const file of [
      `${round}/schleife.html`,
      `${round}/klasse.html`,
      'components/aushang/aushang.component.ts',
      `${further}/content.html`,
      `${further}/content.component.ts`,
    ])
      assert.ok(
        lines.some((line) => [file, `"${field}"`, `data/${set}.json`].every((part) => line.includes(part))),
        `${file}: ${repairs[0]}`,
      );
    assert.ok(!repairs[0].includes(`${further}/page.`), repairs[0]);
    assert.deepEqual(
      events.filter(({ type }) => type === 'error'),
      [],
    );
  });
