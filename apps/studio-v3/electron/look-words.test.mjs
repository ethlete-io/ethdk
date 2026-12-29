import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hostLookOf } from './split-host-look.mjs';
import { namesPromptOf } from './split-names-prompt.mjs';
import { finishedSplitOf, splitOf } from './split-start-page.mjs';

const noteOf = ({ tag = 'div', look, line, text }) =>
  `<${tag} class="${look}"><p class="m-0">${line}</p><b>${text}</b><i>!</i></${tag}>`;
const pageOf = (sections) =>
  sections
    .map(([id, name, notes]) => `<section data-section="${id}" data-name="${name}"><h2>${name}</h2>${notes}</section>`)
    .join('');

/** test-17 with "Aussehen 3", then two products that share nothing with it. */
const PRODUCTS = {
  'test-17': pageOf([
    ['vorgemerkt', 'Vorgemerkt', noteOf({ look: 'flex gap-4', line: 'Lädt nicht', text: 'Nochmal versuchen' })],
    ['sammlung', 'Ganze Sammlung', noteOf({ look: 'flex gap-3 py-5', line: 'Kein Titel', text: 'Alle Titel zeigen' })],
    [
      'schriftzuege',
      'Schriftzüge',
      noteOf({ look: 'flex gap-3 py-5 text-center', line: 'Lädt nicht', text: 'Nochmal' }),
    ],
  ]),
  workshop: pageOf([
    ['leistung', 'Leistungen', noteOf({ tag: 'article', look: 'flex gap-4', line: 'Dach', text: 'ab 90 €' })],
    [
      'notdienst',
      'Notdienst',
      noteOf({ tag: 'article', look: 'flex gap-3 bg-red-700', line: 'Rohrbruch', text: 'sofort' }),
    ],
  ]),
  tool: pageOf([
    [
      'lager',
      'Lager',
      noteOf({ tag: 'dl', look: 'flex gap-4', line: 'Schrauben', text: '40' }) +
        noteOf({ tag: 'dl', look: 'flex gap-3 border-2', line: 'Muttern', text: 'Nachbestellen' }),
    ],
    ['versand', 'Versand', noteOf({ tag: 'dl', look: 'flex gap-3 border-2', line: 'Pakete', text: '7' })],
  ]),
};

const lookIn = (files) => {
  const path = Object.keys(files).find((one) => hostLookOf(files[one])?.input);

  return { path, look: hostLookOf(files[path]) };
};
const NUMBERED = /aussehen-\d/u;

for (const [product, html] of Object.entries(PRODUCTS)) {
  test(`${product}: the agent is asked for the words of a look, with the place of each`, () => {
    const split = splitOf({ html, css: '' });
    const { look } = lookIn(split.files);
    for (const { word } of look.looks.slice(1))
      assert.match(namesPromptOf({ files: split.plain.files }), new RegExp(`one of .*"${word}" \\(`, 'u'));
  });

  test(`${product}: no look keeps its number when the agent leaves its words out`, () => {
    const split = splitOf({ html, css: '' });
    const { path, look } = lookIn(split.files);
    const key = path.split('/').slice(0, 2).join('/');
    const { files, skipped } = finishedSplitOf(split, { names: { [`${key}.aussehen`]: 'Anlass' } });
    const named = lookIn(files).look;

    assert.deepEqual(skipped, []);
    assert.equal(named.input, 'anlass');
    assert.deepEqual(
      named.looks.map(({ classes }) => classes),
      look.looks.map(({ classes }) => classes),
    );
    assert.doesNotMatch(Object.values(files).join('\n'), NUMBERED);
    for (const { word } of named.looks.slice(1))
      assert.ok(Object.entries(files).some(([one, text]) => one.endsWith('.html') && text.includes(`"${word}"`)));
  });
}

test('test-17: a look is called by the section that has it, and by the word of the agent first', () => {
  const split = splitOf({ html: PRODUCTS['test-17'], css: '' });
  const key = lookIn(split.files).path.split('/').slice(0, 2).join('/');
  const wordsWith = (names) =>
    lookIn(finishedSplitOf(split, { names }).files)
      .look.looks.slice(1)
      .map(({ word }) => word);

  assert.deepEqual(wordsWith({}), ['Ganze Sammlung']);
  assert.deepEqual(wordsWith({ [`${key}.aussehen.aussehen-2`]: 'Mittig' }), ['Mittig']);
});
