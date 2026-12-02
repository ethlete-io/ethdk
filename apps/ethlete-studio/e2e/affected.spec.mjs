import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { planStudioE2e, readStudioChanges } from './affected.mjs';

const diffs = JSON.parse(readFileSync(new URL('./fixtures/affected-push-diffs.json', import.meta.url), 'utf8'));
const diff = (prefix) => {
  const revision = Object.keys(diffs).find((revision) => revision.startsWith(prefix));
  assert.ok(revision, `missing captured diff for ${prefix}`);
  return diffs[revision];
};
const agentConnect = 'the Agent verbinden command shows the plugin install and MCP setup lines for the open checkout';
const full = { cases: null, count: 15, shards: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] };

test('a leaf component change selects its canvas case and one shard', () => {
  assert.deepEqual(planStudioE2e(diff('d097e8db7a')), { cases: [agentConnect], count: 1, shards: [1] });
});

test('changes to registered standalone entries select their own jobs', () => {
  for (const [revision, name] of [
    ['addf6c2a37', 'server-restart.e2e.mjs'],
    ['508f2ba047', 'sketch-inbox-edit-heads.e2e.mjs'],
  ]) {
    assert.deepEqual(planStudioE2e(diff(revision)), { cases: [name], count: 1, shards: [1] });
  }
});

test('shared code, unknown paths, and workflow changes each force ten shards', () => {
  for (const revision of ['87f1d8298b', '7de8e436fc', '67eaedf092']) {
    assert.deepEqual(planStudioE2e(diff(revision)), full, revision);
  }
});

test('a node spec and changeset produce no shards', () => {
  assert.deepEqual(planStudioE2e(diff('0c5f532871')), { cases: [], count: 0, shards: [] });
});

test('missing and unreadable bases force the full suite', () => {
  assert.deepEqual(planStudioE2e(readStudioChanges('', 'HEAD')), full);
  assert.deepEqual(planStudioE2e(readStudioChanges('refs/heads/missing-studio-e2e-base', 'HEAD')), full);
  assert.deepEqual(readStudioChanges('HEAD', 'HEAD'), []);
});

test('the canvas runner filters before sharding and assigns each selected job once', () => {
  const plan = planStudioE2e([...diff('d097e8db7a'), ...diff('addf6c2a37')]);
  assert.deepEqual(plan.shards, [1, 2]);

  const listing = plan.shards.flatMap((index) => {
    const output = execFileSync(process.execPath, [join(import.meta.dirname, 'canvas.e2e.mjs'), '--list'], {
      encoding: 'utf8',
      env: { ...process.env, STUDIO_E2E_CASES: JSON.stringify(plan.cases), STUDIO_E2E_SHARD: `${index}/${plan.count}` },
    });
    const [header, ...rows] = output.trimEnd().split('\n');
    assert.match(header, new RegExp(`^1 of 2 cases \\(shard ${index}/2\\)`));
    return rows.map((row) => row.replace(/^\s*[\d.]+s\s+\S+\s+/, ''));
  });

  assert.deepEqual(listing.sort(), ['server-restart.e2e.mjs', agentConnect]);
});
