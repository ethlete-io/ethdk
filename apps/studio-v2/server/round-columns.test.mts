import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALONE_COLUMN, userRoundColumnsOf } from '../src/app/round-columns.mts';

const host = { entry: 'direction.component.ts', query: '' };
const users = [
  { part: 'components/site-header', host },
  { part: 'pages/leistungen', host },
];
const containers = users.map(({ part }) => ({ user: part, width: null }));
const pageWidthsOf = (part: string) =>
  part.startsWith('pages/') ? [{ name: 'Desktop', width: 1440, height: 900 }] : [];

test('a foundation round with users shows the foundation board first, without a width, next to the user previews', () => {
  const columns = userRoundColumnsOf({ mode: null, target: 'foundations/icons', containers }, users, pageWidthsOf);

  assert.deepEqual(columns[0], { key: 'foundations/icons', label: 'foundations/icons', width: null, own: true });
  assert.deepEqual(
    columns.slice(1).map(({ key, host }) => ({ key, host })),
    [
      { key: 'components/site-header', host: 'components/site-header' },
      { key: 'pages/leistungen Desktop', host: 'pages/leistungen' },
    ],
  );
});

test('a foundation work-out round shows its board, never the part alone at a user width', () => {
  const keys = userRoundColumnsOf(
    { mode: 'work-out', target: 'foundations/radius', containers },
    users,
    pageWidthsOf,
  ).map(({ key }) => key);

  assert.equal(keys[0], 'foundations/radius');
  assert.ok(!keys.includes(ALONE_COLUMN.key));
});

test('a component round with users keeps the user previews and the part alone in a work-out', () => {
  const columns = userRoundColumnsOf({ mode: 'work-out', target: 'components/hero', containers }, users, pageWidthsOf);

  assert.deepEqual(
    columns.map(({ key }) => key),
    ['components/site-header', 'pages/leistungen Desktop', ALONE_COLUMN.key],
  );
  assert.ok(columns.every((column) => !column.own));
});

test('a foundation round gives each user its own cell at its stored width, rendered inside that user', () => {
  const saitenatelierUsers = [
    'components/site-header',
    'components/hero',
    'components/mod-list',
    'pages/leistungen',
  ].map((part) => ({ part, host }));
  const stored = [
    ...saitenatelierUsers.map(({ part }) => ({ user: part, width: 390 })),
    { user: 'pages/leistungen', width: 1440 },
  ];

  const columns = userRoundColumnsOf(
    { mode: null, target: 'foundations/icons', containers: stored },
    saitenatelierUsers,
    pageWidthsOf,
  ).slice(1);

  assert.deepEqual(
    columns.map(({ host, width }) => ({ host, width })),
    [
      { host: 'components/site-header', width: 390 },
      { host: 'components/hero', width: 390 },
      { host: 'components/mod-list', width: 390 },
      { host: 'pages/leistungen', width: 390 },
      { host: 'pages/leistungen', width: 1440 },
    ],
  );
  assert.equal(new Set(columns.map(({ key }) => key)).size, columns.length);
  assert.equal(columns.find(({ width }) => width === 1440)?.height, 900);
});

test('a foundation user of a foundation change is a board column, not an unknown width', () => {
  const columns = userRoundColumnsOf(
    { mode: null, target: 'foundations/logo', containers: [{ user: 'foundations/colors', width: null }] },
    [{ part: 'foundations/colors', host }],
    pageWidthsOf,
  );

  assert.deepEqual(
    columns.map(({ label, width }) => ({ label, width })),
    [
      { label: 'foundations/logo', width: null },
      { label: 'foundations/colors', width: null },
    ],
  );
});
