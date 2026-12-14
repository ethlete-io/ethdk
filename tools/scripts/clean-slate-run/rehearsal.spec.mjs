import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { format, resolveConfig } from 'prettier';
import {
  bashAllowed,
  designerPermissions,
  designerSettings,
  nextRunOf,
  promptsOfSpec,
  formattedReportOf,
  reportOf,
  stallsOf,
  throughOf,
  tokensOf,
} from './rehearsal.mjs';

const spec = readFileSync(new URL('../../../plans/studio-v2/rehearsal.md', import.meta.url), 'utf8');
const templateOf = (product) =>
  JSON.parse(readFileSync(new URL(`./templates/${product}/rehearsal.json`, import.meta.url), 'utf8'));

test('each template holds the three start prompts of rehearsal.md verbatim', () => {
  const prompts = promptsOfSpec(spec);
  assert.deepEqual(templateOf('hoerbar').prompts, prompts.A);
  assert.deepEqual(templateOf('radwerk').prompts, prompts.B);
});

test('runs of a product take its prompts in turn', () => {
  const names = ['2026-12-14-hoerbar-1.md', '2026-12-14-radwerk-1.md', '2026-12-15-hoerbar-2.md', 'README.md'];
  assert.deepEqual(nextRunOf(names, 'hoerbar'), { n: 3, prompt: 3 });
  assert.deepEqual(nextRunOf(names, 'radwerk'), { n: 2, prompt: 2 });
  assert.deepEqual(nextRunOf([...names, '2026-12-15-hoerbar-3.md'], 'hoerbar'), { n: 4, prompt: 1 });
});

test('a run is through with colours, font, spacing, radius, logo and two pages merged', () => {
  const merged = Object.fromEntries(
    [
      'foundations/colors',
      'foundations/typography',
      'foundations/spacing',
      'foundations/radius',
      'foundations/logo',
      'pages/start',
    ].map((part) => [part, { variant: 'a' }]),
  );
  assert.deepEqual(throughOf(merged).missing, ['1 of 2 pages']);
  assert.equal(throughOf({ ...merged, 'pages/episode': { variant: 'b' } }).through, true);
  assert.deepEqual(throughOf({}).missing, ['colours', 'font', 'spacing', 'radius', 'logo', '2 of 2 pages']);
});

const check = async (text, options) => (await format(text, options)) === text;

const turn = (who, index, endedAt, extra = {}) => ({
  who,
  index,
  startedAt: endedAt,
  endedAt,
  text: '',
  fingerprint: 'x',
  ...extra,
});

test('a refused tool and a failed turn are stalls', () => {
  const stalls = stallsOf({
    turns: [
      turn('designer', 1, '2026-12-14T10:00:00Z', {
        denials: [{ tool_name: 'Bash', tool_input: { command: 'npx vite' } }],
      }),
      turn('designer', 2, '2026-12-14T10:05:00Z', { isError: true, text: 'API Error' }),
    ],
  });
  assert.deepEqual(
    stalls.map(({ kind }) => kind),
    ['refused-tool', 'turn-failed'],
  );
  assert.match(stalls[0].command, /npx vite/u);
});

test('three designer turns without a design change and without a stand-in action are one no-progress stall', () => {
  const turns = [1, 2, 3, 4].map((index) => turn('designer', index, `2026-12-14T10:0${index}:00Z`));
  assert.deepEqual(
    stallsOf({ turns }).map(({ kind }) => kind),
    ['no-progress'],
  );
  const acted = [{ ok: true, command: 'pick', args: ['pages-start', 'a'], at: '2026-12-14T10:02:30Z' }];
  assert.deepEqual(stallsOf({ turns, actions: acted }), []);
});

test('the logo colour note of tomflix-1214 that came back after the merge is a stall', () => {
  const actions = [
    {
      ok: true,
      command: 'merge',
      args: ['foundations-logo'],
      target: 'foundations/logo',
      at: '2026-12-13T23:41:29.613Z',
    },
  ];
  const comments = [
    {
      id: '20261213T233931Z-1190',
      part: 'foundations/logo',
      createdAt: '2026-12-13T23:39:31.541Z',
      text: 'Ersetze die eigenen Logo-Farben …',
    },
    {
      id: '20261213T234226Z-a9b5',
      part: 'foundations/logo',
      createdAt: '2026-12-13T23:42:26.583Z',
      text: 'Ersetze die eigenen Logo-Farben durch die Farbrollen des Produkts (--logo-background var(--et-surface-background-solid)).',
    },
  ];
  const stalls = stallsOf({ actions, comments });
  assert.deepEqual(
    stalls.map(({ kind, output }) => [kind, output.includes('20261213T234226Z-a9b5')]),
    [['note-after-merge', true]],
  );
});

test('a note the stand-in wrote itself after a merge is no stall', () => {
  const actions = [
    { ok: true, command: 'merge', args: ['foundations-logo'], target: 'foundations/logo', at: '2026-12-14T10:00:00Z' },
    { ok: true, command: 'part-note', args: ['foundations/logo', 'Etwas größer.'], at: '2026-12-14T10:01:00Z' },
  ];
  const comments = [{ id: 'c1', part: 'foundations/logo', createdAt: '2026-12-14T10:01:00Z', text: 'Etwas größer.' }];
  assert.deepEqual(stallsOf({ actions, comments }), []);
});

test('the report holds the prompt, each exchange verbatim, the stalls and the tokens', () => {
  const turns = [
    turn('designer', 1, '2026-12-14T10:00:00Z', {
      text: 'Welche Schrift?',
      usage: { input_tokens: 10, output_tokens: 5 },
      costUsd: 0.5,
    }),
    turn('stand-in', 1, '2026-12-14T10:01:00Z', { text: 'Eine runde.', usage: { input_tokens: 3 }, costUsd: 0.25 }),
  ];
  const report = reportOf({
    label: 'Hörbar',
    n: 1,
    date: '2026-12-14',
    commit: 'abc',
    product: 'hoerbar',
    prompt: 1,
    promptText: 'Bau mir eine Podcast-App.',
    runDir: '/runs/x',
    standInModel: 'sonnet',
    budgetMinutes: 60,
    minutes: 61,
    endedBy: 'budget',
    merged: {},
    turns,
    actions: [],
    comments: [],
  });
  for (const part of [
    '> Bau mir eine Podcast-App.',
    '> Welche Schrift?',
    '> Eine runde.',
    'budget',
    '| total | 2 | 13 | 5 |',
    'designer CLI default, stand-in sonnet',
  ])
    assert.ok(report.includes(part), part);
  assert.equal(tokensOf(turns).total.cost_usd, 0.75);
});

test('the designer may run read-only shell commands, as in radwerk-5 S1', () => {
  const permissions = designerPermissions('node node_modules/.ethlete-studio/sketch-agent.mjs');
  const file = '.ethlete/design/radwerk/sketches/pages-termin-buchen/b/direction.component.ts';
  for (const command of [
    `sed -n '/class="card/p;/class="eyebrow/p' ${file}`,
    `grep -rn eyebrow ${file}`,
    'git grep --no-index card .ethlete',
    `head -40 ${file}`,
    'ls .ethlete/design',
    'find .ethlete -name "*.ts"',
    `cat ${file} | wc -l`,
    "sed -n '252,$p' types/ethlete-components.d.ts",
    "sed -n '/new w/p;/s\\/w/p' review.ts",
    "sed -n -e '1,5p' -e '/wrap/p' window.ts",
  ]) {
    assert.equal(bashAllowed(command, permissions), true, command);
  }
});

test('the designer may list the pictures Studio writes outside the project, as in hoerbar-10', () => {
  const permissions = designerPermissions('node node_modules/.ethlete-studio/sketch-agent.mjs');
  assert.deepEqual(permissions.additionalDirectories, [join(tmpdir(), 'studio-v2-pictures')]);
  assert.equal(bashAllowed('ls -t /tmp/studio-v2-pictures/c2f3326bb416ce35/', permissions), true);
  assert.equal(bashAllowed('node -e "console.log(1)"', permissions), false);
});

test('the designer still may not write through the shell', () => {
  const permissions = designerPermissions('node node_modules/.ethlete-studio/sketch-agent.mjs');
  const file = '.ethlete/design/radwerk/sketches/pages-termin-buchen/b/direction.component.ts';
  for (const command of [
    `sed -i 's/a/b/' ${file}`,
    `sed -n -i p ${file}`,
    `sed -n p ${file} > out.ts`,
    'find . -delete',
    'find . -name x -exec rm {} ;',
    `rm ${file}`,
    `cat ${file} && rm ${file}`,
    `sed -n '1,5w out.ts' ${file}`,
    `sed -n '/card/W out.ts' ${file}`,
    `sed -n '$e touch x' ${file}`,
    `sed -n '1r secret' ${file}`,
    `sed -n 's/a/b/w out.ts' ${file}`,
    `sed -n 's/a/b/e' ${file}`,
    `sed -n -e p -e '1w out.ts' ${file}`,
    `sed -n -f script.sed ${file}`,
  ]) {
    assert.equal(bashAllowed(command, permissions), false, command);
  }
});

test('the sed guard hook refuses a writing sed script and lets a read through', () => {
  const settings = designerSettings('node node_modules/.ethlete-studio/sketch-agent.mjs', '/run/sed-guard.mjs');
  assert.deepEqual(settings.hooks.PreToolUse[0], {
    matcher: 'Bash',
    hooks: [{ type: 'command', command: 'node /run/sed-guard.mjs' }],
  });
  const guard = (command) =>
    spawnSync(process.execPath, [join(import.meta.dirname, 'sed-guard.mjs')], {
      input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }),
    }).status;
  assert.equal(guard("sed -n '1,5w out.ts' a.ts"), 2);
  assert.equal(guard("grep x a.ts && sed -n 's/a/b/w o' a.ts"), 2);
  assert.equal(guard("sed -n '1,5p' a.ts"), 0);
});

test('a report with a quoted list and a lazy continuation line is prettier-clean after one write', async () => {
  const designerText = [
    '**Farben:** Die Farben sind aus dem Logo abgeleitet.',
    '  - Orange auf Beige erreicht als Text nur 2,9:1.',
    '',
    '  Bis die Farben gemergt sind, zeigen die neuen Teile Platzhalterfarben.',
    '',
    '**Was du beachten solltest:**',
    '- **Reihenfolge:** zuerst die Grundlagen.',
  ].join('\n');
  const run = {
    label: 'Radwerk',
    n: 7,
    date: '2026-12-14',
    commit: 'abc',
    product: 'radwerk',
    prompt: 3,
    promptText: 'Bau mir eine Buchungs-App.',
    runDir: '/runs/x',
    standInModel: 'sonnet',
    budgetMinutes: 60,
    minutes: 61,
    endedBy: 'budget',
    merged: {},
    turns: [
      turn('designer', 1, '2026-12-14T10:01:00Z', { text: designerText, usage: { input_tokens: 10 }, costUsd: 0.5 }),
      turn('stand-in', 1, '2026-12-14T10:02:00Z', { text: 'Ok.', usage: { input_tokens: 3 }, costUsd: 0.25 }),
    ],
    actions: [],
    comments: [],
  };
  const file = new URL('../../../plans/rehearsals/x.md', import.meta.url).pathname;
  const options = { ...(await resolveConfig(file)), filepath: file };
  assert.equal(await check(reportOf(run), options), false, 'the raw report is not prettier-clean');
  const written = await formattedReportOf(run);
  assert.equal(await check(written, options), true);
  assert.ok(written.includes('Bis die Farben gemergt sind'));
});
