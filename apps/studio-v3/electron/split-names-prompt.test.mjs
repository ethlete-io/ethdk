import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { instructionsOf } from './agent-process.mjs';
import { splitComponentFilesOf } from './split-components.mjs';
import { namesPromptOf } from './split-names-prompt.mjs';
import { bausteineOf } from './split-rename.mjs';

const PAGES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'split-pages');
const filesOf = (html, inputs = ['text', 'hit'], label = 'Flex') => ({
  'pages/start/page.html': `<main studio-element-top data-name="Top"></main>`,
  'elements/top/top.json': JSON.stringify({ name: 'Top', tag: 'main' }),
  'elements/top/top.html': `<h2 class="big" [class.on]="on" [style.width.px]="4" [title]="hint">Offers</h2><svg><path d="M0 0"/></svg>@for (offer of offers; track offer) {<div studio-component-flex [text]="offer.price" (hit)="order(offer)" class="row"></div>}<div studio-component-flex text="From 3 €"></div>`,
  'elements/top/top.component.ts': `export class DesignShopElementTop {}`,
  'components/flex/flex.json': JSON.stringify({ name: label, tag: 'div' }),
  'components/flex/flex.html': html,
  'components/flex/flex.component.ts': `export class DesignShopComponentFlex {\n${inputs.map((name) => `  ${name} = input();`).join('\n')}\n}`,
});

test('a block says its key, name, use, values and markup without the look', () => {
  const prompt = namesPromptOf({ files: filesOf('<b class="x" style="color: red">{{ text() }}</b>') });
  assert.ok(
    prompt.endsWith(`

## components/flex
Name now: Flex. Tag: div. Used 2 times, repeated in a loop.
- text: offer.price
- hit (action): order(offer)
<b>{{ text() }}</b>

## elements/top
Name now: Top. Tag: main. Used once.
<h2 [title]="hint">Offers</h2><svg>@for (offer of offers; track offer) {<components/flex>}<components/flex>`),
    prompt,
  );
});

test('the prompt asks which components are one thing, in the answer the splitter reads', () => {
  const prompt = namesPromptOf({ files: filesOf('<b></b>') });
  const { names, same } = JSON.parse(/^\{ "names".*\}$/mu.exec(prompt)[0]);
  assert.deepEqual(Object.keys(names), ['<key>', '<key>.<value>', '<key>.<value>.<word>']);
  assert.deepEqual(same, [['<component key>', '<component key>']]);
  assert.match(
    prompt,
    /\n\nTwo or more components are the same when [^\n]+never join two with different tags\.[^\n]+ name only its first key;/u,
  );
});

test('a name follows the rule of the agent prompt', () => {
  const rule = /short noun for its role in the product, chosen against the names the product has/u;
  assert.match(namesPromptOf({ files: filesOf('<b></b>') }), rule);
  assert.match(instructionsOf(true).replace(/\s+/gu, ' '), rule);
});

test('a long page cuts the markup and keeps every key, a very long one leaves out the last blocks', () => {
  const long = namesPromptOf({ files: filesOf(`<p>${'word '.repeat(5000)}</p>`) });
  assert.ok(long.length <= 8000 && long.length > 7500, String(long.length));
  assert.match(long, /## components\/flex\n[\s\S]*word w?o?r?d?…\n\n## elements\/top\n[\s\S]*<components\/flex>$/u);

  const many = Object.fromEntries(
    Array.from({ length: 300 }, (_, index) => [
      [`elements/part-${index}/part-${index}.json`, JSON.stringify({ name: `Part ${index}`, tag: 'section' })],
      [`elements/part-${index}/part-${index}.html`, `<p>${'word '.repeat(50)}</p>`],
    ]).flat(),
  );
  const cut = namesPromptOf({ files: { ...filesOf('<b></b>'), ...many } });
  assert.ok(cut.length <= 8000, String(cut.length));
  assert.match(cut, /## components\/flex\n/u);
  assert.equal(namesPromptOf({ files: { 'pages/start/page.html': '<p></p>' } }), null);
});

test('the names of the product stand once and take no room from the blocks', () => {
  const files = filesOf('<b></b>');
  const takenNames = Array.from({ length: 600 }, (_, index) => `Role ${index}`);
  const plain = namesPromptOf({ files, marked: new Set(['elements/top']) });
  const prompt = namesPromptOf({ files, marked: new Set(['elements/top']), takenNames: [...takenNames, 'Top'] });
  const listOf = (names) => `use none of them: ${names.join(', ')}.\n`;
  assert.equal(prompt.replace(listOf([...takenNames, 'Top']), listOf(['Top'])), plain);
});

test('the prompt of every fixture page holds each block and stays within 8000 characters', (t) => {
  for (const id of readdirSync(PAGES)) {
    const read = (type) => readFileSync(join(PAGES, id, `pages/start/layouts-round-1/seite.${type}`), 'utf8');
    const split = splitComponentFilesOf({ html: read('html'), css: read('css'), source: read('component.ts') });
    const prompt = namesPromptOf(split);
    t.diagnostic(`${id}: ${prompt.length} characters, ${prompt.split('…').length - 1} cuts`);
    assert.ok(prompt.length <= 8000, `${id}: ${prompt.length}`);
    for (const { key } of bausteineOf(split.files)) assert.ok(prompt.includes(`## ${key}\n`), `${id}: ${key}`);
  }
});
