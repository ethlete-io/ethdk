import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { cpSync } from 'node:fs';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { recordRootOf, runRecorderFromEnv, runRecorderOf } from './run-recorder.mjs';

mkdirSync(join(homedir(), '.cache'), { recursive: true });
const home = mkdtempSync(join(homedir(), '.cache', 'studio-recorder-test-'));
after(() => rmSync(home, { recursive: true, force: true }));

const linesOf = (dir, file) =>
  readFileSync(join(dir, file), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));

test('a record folder under /tmp is refused with the reason', () => {
  assert.throws(() => recordRootOf('/tmp/runs'), /under \/tmp, which a reboot clears/);
  assert.throws(() => recordRootOf(join(tmpdir(), 'runs')), /reboot clears/);
});

test('a record folder that reaches /tmp through a link is refused', () => {
  const link = join(home, 'to-tmp');
  symlinkSync('/tmp', link);

  assert.throws(() => recordRootOf(join(link, 'runs')), /reboot clears/);
});

test('a record folder inside a git checkout is refused, also one that does not exist yet', () => {
  const inside = fileURLToPath(new URL('./not-yet/runs', import.meta.url));

  assert.throws(() => recordRootOf(inside), /inside the git checkout .*use a folder outside git/);
  const repo = join(home, 'repo');
  mkdirSync(join(repo, '.git'), { recursive: true });
  assert.throws(() => recordRootOf(join(repo, 'a', 'b')), /inside the git checkout/);
});

test('a folder outside /tmp and git is taken as it is', () => {
  assert.equal(recordRootOf(join(home, 'runs')), join(home, 'runs'));
});

test('without STUDIO_V3_RECORD there is no recorder and nothing is created', () => {
  assert.equal(runRecorderFromEnv({}), null);
  assert.equal(runRecorderFromEnv({ STUDIO_V3_RECORD: '' }), null);
});

test('a refusing STUDIO_V3_RECORD throws when the recorder starts', () => {
  assert.throws(() => runRecorderFromEnv({ STUDIO_V3_RECORD: '/tmp/runs' }), /STUDIO_V3_RECORD=\/tmp\/runs/);
});

test('a run folder holds every record kind in event order, one folder per run', () => {
  const root = join(home, 'one-run');
  const folder = join(home, 'product');
  mkdirSync(folder);
  writeFileSync(join(folder, 'a.txt'), 'before');
  const recorder = runRecorderOf({ root, now: () => Date.UTC(2026, 11, 20, 1, 2, 3), id: () => 'abc' });
  assert.equal(recorder.dir, join(root, '2026-12-20T01-02-03Z-abc'));

  recorder.action('chat:send', { text: 'Hallo', bytes: new Uint8Array([1, 2, 3]) });
  recorder.sent({ key: 'k', folder, message: 'Hallo', sent: 'Hallo!', silent: false });
  recorder.chunk('k', '{"type":"sys');
  recorder.chunk('k', 'tem"}\n');
  writeFileSync(join(folder, 'a.txt'), 'after');
  recorder.verdict({ key: 'k', type: 'busy', busy: false });
  recorder.snapshot('after-turn', folder);
  recorder.sent({ key: 'k', folder, message: 'Zwei', sent: 'Zwei' });
  recorder.chunk('k', 'x');

  const actions = linesOf(recorder.dir, 'actions.jsonl');
  const blob = actions[0].payload.bytes;
  assert.equal(blob.length, 3);
  assert.deepEqual([...readFileSync(join(recorder.dir, 'blobs', blob.blob))], [1, 2, 3]);
  const sent = linesOf(recorder.dir, 'sent.jsonl');
  assert.deepEqual(
    sent.map(({ turn, message, sent: text }) => [turn, message, text]),
    [
      [1, 'Hallo', 'Hallo!'],
      [2, 'Zwei', 'Zwei'],
    ],
  );
  assert.deepEqual(
    linesOf(recorder.dir, 'stream.jsonl').map(({ turn, chunk }) => [turn, chunk]),
    [
      [1, '{"type":"sys'],
      [1, 'tem"}\n'],
      [2, 'x'],
    ],
  );
  assert.deepEqual(linesOf(recorder.dir, 'verdicts.jsonl')[0].event, { key: 'k', type: 'busy', busy: false });
  const snapshots = linesOf(recorder.dir, 'snapshots.jsonl');
  assert.deepEqual(
    snapshots.map(({ label }) => label),
    ['start', 'after-turn'],
  );
  const text = (entry) => readFileSync(join(recorder.dir, 'snapshots', entry.dir, 'product', 'a.txt'), 'utf8');
  assert.deepEqual(snapshots.map(text), ['before', 'after']);
  const seqs = ['actions', 'sent', 'stream', 'verdicts', 'snapshots']
    .flatMap((name) => linesOf(recorder.dir, `${name}.jsonl`))
    .map(({ seq }) => seq)
    .sort((a, b) => a - b);
  assert.deepEqual(
    seqs,
    [...seqs.keys()].map((index) => index + 1),
  );
  assert.deepEqual(readdirSync(root), ['2026-12-20T01-02-03Z-abc']);
});

test('a second recorder opens its own folder next to the first', () => {
  const root = join(home, 'two-runs');
  const first = runRecorderOf({ root, id: () => 'a' });
  const second = runRecorderOf({ root, id: () => 'b' });

  assert.notEqual(first.dir, second.dir);
  assert.ok(existsSync(first.dir) && existsSync(second.dir));
});

test('a snapshot is visible to a reader only once its copy is complete', () => {
  const folder = join(home, 'half-copied');
  mkdirSync(folder);
  writeFileSync(join(folder, 'notes.txt'), 'written');
  const midCopy = [];
  const recorder = runRecorderOf({
    root: join(home, 'half-copied-run'),
    copy: (from, to, options) => {
      midCopy.push({
        logged: existsSync(join(recorder.dir, 'snapshots.jsonl')),
        listed: existsSync(join(recorder.dir, 'snapshots')) ? readdirSync(join(recorder.dir, 'snapshots')) : [],
      });
      cpSync(from, to, options);
    },
  });
  recorder.snapshot('after-turn', folder);

  assert.deepEqual(midCopy, [{ logged: false, listed: [] }]);
  const [entry] = linesOf(recorder.dir, 'snapshots.jsonl');
  assert.equal(readFileSync(join(recorder.dir, 'snapshots', entry.dir, 'half-copied', 'notes.txt'), 'utf8'), 'written');
});
