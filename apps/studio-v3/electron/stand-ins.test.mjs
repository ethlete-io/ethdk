import assert from 'node:assert/strict';
import { test } from 'node:test';
import { standInMarkOf, standInsOf, UNMET } from './stand-ins.mjs';

const key = 'text';
const member = 'wann';
const inOther = 'Mittwoch';

const filled = ({ source = '', rows = [], other } = {}) => {
  const standIns = standInsOf({
    sources: [`export class Seite { ${source} }`],
    markup: '',
    dataLists: () => [rows],
    others: other ? [{ given: { [key]: { value: other } } }] : [],
    fields: [{ key, kind: 'text' }],
  });
  const html = standIns.fill(
    `@let one = ${standInMarkOf('one', true)};\n<p data-drawing [${key}]="one?.${member}"></p>`,
  );

  return { html, given: standIns.given, isUnfilled: standIns.isUnfilled };
};
const source = `alle = [{ ${member}: 'Montag' }];`;
const rows = [{ [member]: 'Dienstag' }];

test('an object in the source comes first, then a row of a data set, then another use', () => {
  const fromSource = filled({ source, rows, other: inOther });
  assert.match(fromSource.html, new RegExp('Montag', 'u'));
  assert.doesNotMatch(fromSource.html, new RegExp(`Dienstag|${inOther}`, 'u'));
  const fromData = filled({ rows, other: inOther });
  assert.match(fromData.html, new RegExp('Dienstag', 'u'));
  assert.doesNotMatch(fromData.html, new RegExp(inOther, 'u'));
  const fromOther = filled({ other: inOther });
  assert.deepEqual(fromOther.given, { [key]: { value: inOther } });
  assert.match(fromOther.html, new RegExp(inOther, 'u'));
  for (const { isUnfilled } of [fromSource, fromData, fromOther]) assert.equal(isUnfilled, false);
});

test('what only the condition of a row reads asks nothing of the row that stands in', () => {
  const standIns = standInsOf({
    sources: [`class Seite { ${source} }`],
    markup: '',
    dataLists: () => [],
    others: [],
    fields: [],
  });
  const html = standIns.fill(
    `@let one = ${standInMarkOf('one', true)};\n@let ${UNMET}1 = !(one?.fremd);\n<p data-drawing [${key}]="one?.${member}"></p>`,
  );
  assert.match(html, new RegExp('Montag', 'u'));
  assert.match(html, /!\(one\?\.fremd\)/u);
});

test('a use with nothing real says so', () => {
  assert.equal(filled().isUnfilled, true);
  assert.equal(filled({ source: `alle = [{ fremd: 'Nein' }];` }).isUnfilled, true);
});
