import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { pickedKnownOf, splitComponentsOf } from './split-components.mjs';
import { knownOf } from './split-known.mjs';
import { standingSplitOf } from './split-names-write.mjs';
import { renamedSplitOf } from './split-rename.mjs';
import { finishedSplitOf, splitOf } from './split-start-page.mjs';
import { flaggedOf, packedPlacesOf, packedSlotsOf, packedTemplateOf, statesOf } from './named-states.mjs';

const html = '<b [class.late]="classlate()" [class.busy]="classbusy()">{{ text() }}</b>';
const slots = [
  { name: 'classlate', type: 'value' },
  { name: 'classbusy', type: 'value' },
  { name: 'text', type: 'text' },
];
const one = { id: 'row', html, slots };
const at = (late, busy) => `<p studio-component-row [classlate]="${late}" [classbusy]="${busy}" text="a"></p>`;

test('looks that exclude each other at every place are one named state, and come back as flags', () => {
  const page = at("a.is === 'x'", "a.is === 'y'") + at('false', 'true') + at('false', 'false');
  const states = statesOf(one, [page]);
  assert.deepEqual(
    states.map(({ name, flags }) => [name, flags.map(({ word }) => word)]),
    [['zustand', ['late', 'busy']]],
  );
  const template = packedTemplateOf(html, states);
  assert.equal(template, `<b [class.late]="zustand() === 'late'" [class.busy]="zustand() === 'busy'">{{ text() }}</b>`);
  assert.equal(
    packedPlacesOf(page, 'row', states),
    `<p studio-component-row [zustand]="a.is === 'x' ? 'late' : a.is === 'y' ? 'busy' : undefined" text="a"></p><p studio-component-row zustand="busy" text="a"></p><p studio-component-row text="a"></p>`,
  );
  const [back] = flaggedOf([{ ...one, html: template, slots: packedSlotsOf(slots, states) }]);
  assert.equal(back.html, html);
  assert.deepEqual(back.slots, slots);
});

test('two looks that can both be on stay two inputs', () => {
  assert.deepEqual(statesOf(one, [at('true', 'true')]), []);
  assert.deepEqual(statesOf(one, [at("a.is === 'x'", "b.is === 'y'")]), []);
  assert.deepEqual(statesOf(one, [at('late()', 'busy()')]), []);
});

const pickedFixture = async (t, name) => {
  const product = await mkdtemp(join(tmpdir(), 'states-'));
  t.after(() => rm(product, { recursive: true, force: true }));
  await cp(fileURLToPath(new URL(`./fixtures/split-pages/${name}`, import.meta.url)), product, { recursive: true });
  const round = await readdir(join(product, 'pages/start/layouts-round-1'));
  const id = round.find((file) => file.endsWith('.html')).slice(0, -'.html'.length);
  await adoptOption(product, { step: 'startseite', round: 1, id });

  return product;
};

test('lagerleitstand: the looks of a row that exclude each other are one input after the pick', async (t) => {
  const product = await pickedFixture(t, 'lagerleitstand');
  const [source, html, section] = await Promise.all(
    ['components/tbody/tbody.component.ts', 'components/tbody/tbody.html', 'elements/auftraege/auftraege.html'].map(
      (path) => readFile(join(product, path), 'utf8'),
    ),
  );
  assert.match(source, / zustand = input<'spaet' \| 'arbeit'>\(\);/u);
  assert.doesNotMatch(source + html + section, /classspaet|classarbeit/iu);
  assert.match(html, /\[class\.spaet\]="zustand\(\) === 'spaet'"\s+\[class\.arbeit\]="zustand\(\) === 'arbeit'"/u);
  assert.match(
    section,
    /\[zustand\]="auftrag\.status === 'spaet' \? 'spaet' : auftrag\.status === 'arbeit' \? 'arbeit' : undefined"/u,
  );
});

const pageOf = (name, ...rows) => ({
  html: `<section data-section="${name}"><ul>${rows.join('')}</ul></section>`,
  css: '.row { color: red; } .late { color: blue; } .busy { color: green; }',
});
const bound = (one) => ` [class.late]="${one}.is === 'x'" [class.busy]="${one}.is === 'y'"`;
const boundRow = (text, one) => `<li class="row"><h3${bound(one)}>${text}</h3><p>${text} it</p></li>`;

test('a component that stands keeps a renamed state, and a place with two of its looks does not take it', () => {
  const first = splitOf(pageOf('one', boundRow('A', 'a'), boundRow('B', 'b')));
  const [{ id, slots }] = first.plain.components;
  assert.deepEqual(
    slots.filter(({ type }) => type === 'state').map(({ name, options }) => [name, options]),
    [['zustand', ['late', 'busy']]],
  );
  assert.match(first.prompt, /^- zustand: one of "late", "busy"$/mu);
  const key = `components/${id}.zustand`;
  const { files, renamed } = finishedSplitOf(first, {
    names: { [key]: 'Lage', [`${key}.late`]: 'Überfällig', [`${key}.busy`]: "a 'b'" },
  });
  assert.equal(renamed[`${key}.late`], 'Überfällig');
  assert.equal(renamed[`${key}.busy`], undefined, 'a quote is no word');
  const known = knownOf(files);
  assert.equal(known.length, 1);

  const reused = splitComponentsOf(pageOf('two', boundRow('C', 'c')), { known });
  assert.deepEqual(reused.reused, [{ id: known[0].id, uses: 1 }]);
  assert.match(
    reused.elements[0].html,
    /\[lage\]="c\.is === 'x' \? 'Überfällig' : c\.is === 'y' \? 'busy' : undefined"/u,
  );

  const both = boundRow('D', 'd').replace("d.is === 'y'", 'd.busy');
  const apart = splitComponentsOf(pageOf('three', both), { known });
  assert.deepEqual([apart.reused, apart.widened], [[], []]);
  assert.match(apart.elements[0].html + apart.html, /\[class\.busy\]="d\.busy"/u);
});

test('a component that stands is known again after the pick of another look only with the states it had', () => {
  const { files } = splitOf(pageOf('one', boundRow('A', 'a'), boundRow('B', 'b')));
  const [old] = knownOf(files);
  const pick = (html) => pickedKnownOf(old, { ...old, html, names: old.elementClasses }, []);
  assert.deepEqual(pick(old.html).slots, old.slots);
  assert.equal(pick(old.html.replace("'busy'", "'done'")), null);
});

test('the words of a state get names wherever one is written, words that come from the data stay', () => {
  const looks = `[class.late]="lage() === 'late'" [class.busy]="lage() === 'busy'"`;
  const filesOf = (place, text = '') => ({
    'components/row/row.json': JSON.stringify({ name: 'Row', tag: 'p' }),
    'components/row/row.component.ts': `export class DesignRow {\n  lage = input<'late' | 'busy'>();\n}`,
    'components/row/row.html': `<b ${looks}>${text}</b>`,
    'elements/list/list.html': `<p studio-component-row lage="busy"></p><p studio-component-row ${place}></p>`,
  });
  const names = { 'components/row.lage.late': 'busy', 'components/row.lage.busy': 'in Arbeit' };
  const { files, skipped } = renamedSplitOf(filesOf(`[lage]="a.is === 'late' ? 'late' : undefined"`), { names });
  assert.deepEqual(skipped, []);
  assert.match(files['components/row/row.component.ts'], /input<'busy' \| 'in Arbeit'>/u);
  assert.equal(
    files['components/row/row.html'],
    `<b [class.late]="lage() === 'busy'" [class.busy]="lage() === 'in Arbeit'"></b>`,
  );
  assert.equal(
    files['elements/list/list.html'],
    `<p studio-component-row lage="in Arbeit"></p><p studio-component-row [lage]="a.is === 'late' ? 'busy' : undefined"></p>`,
  );
  for (const content of [filesOf('[lage]="a.is"'), filesOf('lage="late"', '{{ lage() }}')])
    assert.deepEqual(renamedSplitOf(content, { names }).files, content);
});

test('a named component asked again for one input keeps the words of its state', async (t) => {
  const product = await pickedFixture(t, 'lagerleitstand');
  const rewrite = async (path, change) => {
    const file = join(product, path);
    await writeFile(file, change(await readFile(file, 'utf8')));
  };
  const base = 'components/tbody/tbody';
  for (const end of ['html', 'component.ts', 'split.json'])
    await rewrite(`${base}.${end}`, (text) => text.replaceAll(/\bstatus\b/gu, 'text2'));
  await rewrite('elements/auftraege/auftraege.html', (text) => text.replaceAll('[status]=', '[text2]='));
  await rewrite(`${base}.json`, (text) => JSON.stringify({ ...JSON.parse(text), name: 'Zeile' }));

  const split = await standingSplitOf(product, { written: [], open: new Map() });
  assert.equal(split.asked.get('components/tbody'), false);
  const word = 'components/tbody.zustand.spaet';
  const { renamed, skipped } = finishedSplitOf(split, {
    names: { [word]: 'Anders', 'components/tbody.text2': 'Lage' },
  });
  assert.equal(renamed['components/tbody.text2'], 'lage');
  assert.equal(renamed[word], undefined);
  assert.ok(skipped.some(({ key }) => key === word));
});

const partsOf = ({ plain, files }) => ({
  source: plain.components[0].source,
  html: plain.components[0].html,
  page: files['elements/one/one.html'],
});
const wordsOf = ({ name, flags = [] }) => [name, flags.map(({ word }) => word)];

test('flags that choose between whole class texts are one input of a few words, and a later page takes it', () => {
  const css = '.sign { color: red; } .sign.a { color: blue; } .sign.b { color: green; } .sign.c { margin: 0; }';
  const sign = (look, text) =>
    `<li data-component="Schild"><h3 class="sign ${look}">${text}</h3><p>${text} it</p></li>`;
  const first = splitOf({
    html: `<section data-section="one"><ul>${sign('a', 'A')}${sign('b', 'B')}${sign('c', 'C')}${sign('a', 'D')}</ul></section>`,
    css,
  });
  const { source, html, page } = partsOf(first);
  assert.match(source, / aussehen = input<'aussehen-1' \| 'aussehen-2'>\(\);/u);
  assert.doesNotMatch(source, /input\(false\)/u);
  assert.match(html, /aussehen\(\) === 'aussehen-1' \? [^:]+ : aussehen\(\) === 'aussehen-2' \?/u);
  assert.equal(page.match(/ aussehen="aussehen-\d"/gu).length, 2);

  const key = `components/${first.plain.components[0].id}.aussehen`;
  const { files, skipped } = finishedSplitOf(first, { names: { [key]: 'Rang', [`${key}.aussehen-1`]: 'Gold' } });
  assert.deepEqual(skipped, []);
  assert.match(
    files[`components/${first.plain.components[0].id}/${first.plain.components[0].id}.component.ts`],
    / rang = input<'Gold' \| 'aussehen-2'>\(\);/u,
  );

  const known = knownOf(first.files);
  const again = splitComponentsOf(
    { html: `<section data-section="two"><ul>${sign('c', 'E')}</ul></section>`, css },
    { known },
  );
  assert.deepEqual(again.reused, [{ id: known[0].id, uses: 1 }]);
  assert.match(again.elements[0].html, / aussehen="aussehen-2"/u);
});

test('flags that compare a value the component already takes give way to that input', () => {
  const row = (text, one) => boundRow(text, one).replace(' it</p>', ` it</p><i>{{ ${one}.is }}</i>`);
  const first = splitOf(pageOf('one', row('A', 'a'), row('B', 'b')));
  const { source, html, page } = partsOf(first);
  assert.doesNotMatch(source + page, /zustand|late|busy/u);
  const [, input] = /\[class\.late\]="(\w+)\(\) === 'x'" \[class\.busy\]="\1\(\) === 'y'"/u.exec(html);
  assert.match(page, new RegExp(`\\[${input}\\]="a\\.is"`, 'u'));

  const known = knownOf(first.files);
  assert.deepEqual(known[0].slots.filter(({ flags }) => flags).map(wordsOf), [[input, ['x', 'y']]]);
  const again = splitComponentsOf(pageOf('two', row('C', 'c')), { known });
  assert.deepEqual(again.reused, [{ id: known[0].id, uses: 1 }]);
  const other = splitComponentsOf(pageOf('three', row('D', 'd').replace('{{ d.is }}', '{{ d.at }}')), { known });
  assert.deepEqual([other.reused, other.widened], [[], []]);
});
