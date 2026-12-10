import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  chooseSubSketchMode,
  designRootOf,
  pickDirection,
  sketchDirOf,
  writeFileMaking,
  writeNote,
} from '../server/sketch-actions.mts';
import { DIRECTION_ENTRY } from '../server/sketch-store.mts';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-still-open-config-'));

const fixture = new URL('../e2e/fixture-project/', import.meta.url);
const script = fileURLToPath(new URL('./sketch-agent.mjs', import.meta.url));
const product = 'tomflix';
const parent = 'elements-kopfleiste';
const child = 'elements-watchlist-button';
const readyCommand = `ready --product ${product} --sketch ${child}`;
const stillOpen = `Still open, Studio waits: ${product}/${child}: run ${readyCommand} when done.`;

function workOutChild(t) {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-still-open-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = designRootOf(project);
  const write = writeFileMaking;
  assert.deepEqual(pickDirection({ designRoot, product, sketch: parent, direction: 'b', write }), { ok: true });
  const created = spawnSync(
    process.execPath,
    [script, 'create', '--product', product, '--layer', 'elements', '--name', 'watchlist-button', '--parent', parent],
    { cwd: project, encoding: 'utf8' },
  );
  assert.equal(created.status, 0, created.stderr);
  const parentEntry = join(sketchDirOf(designRoot, product, parent), 'b', DIRECTION_ENTRY);
  writeFileSync(
    parentEntry,
    `import Child from '@design/elements/watchlist-button';\n${readFileSync(parentEntry, 'utf8')}`,
  );
  assert.deepEqual(chooseSubSketchMode({ designRoot, product, sketch: child, mode: 'work-out', write }), { ok: true });
  return { project, designRoot };
}

function waitInBackground(t, project) {
  const waiting = spawn(process.execPath, [
    script,
    'wait',
    '--project',
    project,
    '--product',
    product,
    '--timeout',
    '5',
  ]);
  t.after(() => waiting.kill());
  waiting.stdout.setEncoding('utf8');
  let stdout = '';
  let armed;
  const watching = new Promise((resolve) => (armed = resolve));
  waiting.stdout.on('data', (data) => (stdout += data));
  waiting.stderr.setEncoding('utf8');
  let stderr = '';
  waiting.stderr.on('data', (data) => {
    stderr += data;
    if (stderr.includes('Waiting for new round requests or notes.\n')) armed();
  });
  const closed = new Promise((resolve) => waiting.once('close', (status) => resolve({ status, stdout })));
  return { watching, closed };
}

test('a work-out the agent has not finished stays named with its ready command until ready', async (t) => {
  const { project, designRoot } = workOutChild(t);

  const open = spawnSync(process.execPath, [script, 'open', '--product', product], { cwd: project, encoding: 'utf8' });
  assert.equal(open.status, 0, open.stderr);
  const openLines = open.stdout.split('\n');
  const workOut = openLines.find((line) => line.includes(`${child} mode work-out`));
  assert.ok(workOut?.slice(0, 200).includes(readyCommand), workOut);
  assert.ok(openLines.includes(stillOpen), open.stdout);

  const { watching, closed } = waitInBackground(t, project);
  await watching;
  const write = writeFileMaking;
  assert.deepEqual(
    writeNote({ designRoot, product, sketch: parent, on: { direction: 'a' }, text: 'Mehr Abstand', write }),
    { ok: true },
  );
  const { status, stdout } = await closed;
  assert.equal(status, 0, stdout);
  assert.ok(stdout.split('\n').includes(stillOpen), stdout);
});
