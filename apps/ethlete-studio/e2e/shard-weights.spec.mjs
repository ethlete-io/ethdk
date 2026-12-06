import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { caseTimesOf, ciLogs, weightsOf } from './shard-weights.mjs';

const log = readFileSync(new URL('./fixtures/studio-e2e-case-times.log', import.meta.url), 'utf8');
const standalone = readFileSync(new URL('./fixtures/studio-e2e-case-times-standalone.log', import.meta.url), 'utf8');

test('a CI log yields every row of its per-case time table and nothing after it', () => {
  const rows = caseTimesOf(log);

  assert.equal(rows.length, 28);
  assert.deepEqual(rows[0], {
    key: 'System :: focus inside a live frame stays on the frame across its remount',
    seconds: 63.5,
  });
  assert.deepEqual(rows.at(-1), { key: 'Inbox :: Tab focus shows the ring', seconds: 5.2 });
});

test("a standalone file's detail row does not end the table", () => {
  const rows = caseTimesOf(standalone);

  assert.equal(rows.length, 36);
  assert.deepEqual(rows[0], { key: 'Standalone :: server-renewal.e2e.mjs', seconds: 69.6 });
  assert.deepEqual(rows.at(-1), {
    key: 'Large :: zoom chip sits at the canvas bottom right, the toolbar at the same bottom inset (B1008)',
    seconds: 1.8,
  });
});

test('a job log from gh run view --job keeps its rows behind the job and step columns', () => {
  const jobLog = log
    .split('\n')
    .map((line) => `ci / Studio e2e (9/9)\tUNKNOWN STEP\t${line}`)
    .join('\n');

  assert.deepEqual(caseTimesOf(jobLog), caseTimesOf(log));
});

test('the weight of a case is its median time over the logs', () => {
  const slower = log.replace('  63.5s  System', '  80.1s  System');
  const faster = log.replace('  63.5s  System', '  40.0s  System');

  assert.equal(
    weightsOf([log, slower, faster])['System :: focus inside a live frame stays on the frame across its remount'],
    63.5,
  );
});

test('a case missing from the logs keeps its old weight', () => {
  const weights = weightsOf([log], { 'Gone :: not in the logs': 7.5, 'Inbox :: Tab focus shows the ring': 99 });

  assert.equal(weights['Gone :: not in the logs'], 7.5);
  assert.equal(weights['Inbox :: Tab focus shows the ring'], 5.2);
});

test('the CI mode adds a previously unweighted job from a failed run with a timing table', () => {
  const calls = [];
  const run = (args) => {
    calls.push(args.join(' '));
    if (args[1] === 'list') {
      const completed = args[args.indexOf('--status') + 1] === 'completed';

      return JSON.stringify(completed ? [{ databaseId: 1 }, { databaseId: 2 }] : [{ databaseId: 1 }]);
    }
    if (args.includes('--json')) {
      const id = Number(args[2]);

      return JSON.stringify({
        jobs: [
          { name: 'ci / Studio e2e (1/9)', databaseId: id * 10, conclusion: id === 1 ? 'success' : 'failure' },
          { name: 'ci / Studio e2e (2/9)', databaseId: id * 10 + 1, conclusion: 'skipped' },
          { name: 'ci / lint', databaseId: 99, conclusion: 'success' },
        ],
      });
    }

    return args[3] === '20' ? standalone : log;
  };

  const weights = weightsOf(ciLogs(2, run), { 'Gone :: not in the logs': 7.5 });

  assert.equal(weights['Standalone :: server-renewal.e2e.mjs'], 69.6);
  assert.equal(weights['Inbox :: Tab focus shows the ring'], 5.2);
  assert.equal(weights['Gone :: not in the logs'], 7.5);
  assert.deepEqual(
    calls.filter((call) => call.includes('--log')),
    ['run view --job 10 --log', 'run view --job 20 --log'],
  );
});
