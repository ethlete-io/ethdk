import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readJson, sketchDirOf } from '../../server/sketch-actions.mts';
import { markAdaptationSeen } from '../../server/sketch-checking.mts';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-wait-adapted-config-'));

const fixture = fileURLToPath(new URL('../../e2e/fixture-hoerbar-8-folge/', import.meta.url));
const script = fileURLToPath(new URL('../sketch-agent.mjs', import.meta.url));

const waitOnce = (project) => {
  const result = spawnSync(process.execPath, [script, 'wait', '--once', '--project', project, '--product', 'hoerbar'], {
    cwd: project,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
};

test('wait asks no second ready of a checking page the agent adapted, and the user sees it ready (hoerbar-8)', (t) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-wait-adapted-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = join(project, '.ethlete', 'design');

  const waited = waitOnce(project);
  assert.doesNotMatch(waited, /ready --product hoerbar --sketch pages-folge/u, waited);
  assert.doesNotMatch(waited, /Still open, Studio waits: hoerbar\/pages-folge/u, waited);
  assert.doesNotMatch(waited, /Parent hoerbar\/pages-folge mode work-out/u, waited);

  assert.deepEqual(markAdaptationSeen(designRoot, 'hoerbar', 'pages-folge'), { ok: true });
  const json = readJson(join(sketchDirOf(designRoot, 'hoerbar', 'pages-folge'), 'sketch.json'));
  assert.equal(json.status, 'ready');
  assert.doesNotMatch(waitOnce(project), /--sketch pages-folge/u);
});
