import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { AGENT_LAUNCHER, agentLineOf, agentScriptOf, writeAgentLauncher, writeAgentLine } from './agent-line.mts';

const projectOf = (context: TestContext) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-agent-line-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));

  return { root, file: join(root, 'AGENTS.md') };
};

const script = '/checkout/apps/studio-v2/agent/sketch-agent.mjs';

test('creates AGENTS.md with the line', (context) => {
  const { root, file } = projectOf(context);

  assert.equal(writeAgentLine(root, script), true);
  assert.equal(readFileSync(file, 'utf8'), `${agentLineOf()}\n`);
  assert.doesNotMatch(agentLineOf(), /checkout/u);
});

test('keeps existing content and adds the line once', (context) => {
  const { root, file } = projectOf(context);
  writeFileSync(file, '# Project\nRules here');

  writeAgentLine(root, script);
  assert.equal(writeAgentLine(root, script), false);

  assert.equal(readFileSync(file, 'utf8'), `# Project\nRules here\n${agentLineOf()}\n`);
});

test('never writes into the checkout that holds the tool', (context) => {
  const { root, file } = projectOf(context);

  assert.equal(writeAgentLine(root, join(root, 'apps', 'studio-v2', 'agent', 'sketch-agent.mjs')), false);
  assert.throws(() => readFileSync(file, 'utf8'), { code: 'ENOENT' });
});

test('replaces an older line of the tool instead of adding a second one', (context) => {
  const { root, file } = projectOf(context);
  writeFileSync(file, `# Project\nDraw a UI part (sketch) in Studio: run \`node /old/sketch-agent.mjs --help\`.\n`);

  assert.equal(writeAgentLine(root, script), true);

  assert.equal(readFileSync(file, 'utf8'), `# Project\n${agentLineOf()}\n`);
});

test('keeps one line when the file holds an older and a current copy of the tool line', (context) => {
  const { root, file } = projectOf(context);
  const older = 'Draw a UI part (sketch) in Studio: run `node /old/sketch-agent.mjs --help`.';
  writeFileSync(file, `# Project\n${older}\nRules\n${older} Ignore files.\n${agentLineOf()}\n`);

  assert.equal(writeAgentLine(root, script), true);
  assert.equal(readFileSync(file, 'utf8'), `# Project\n${agentLineOf()}\nRules\n`);
  assert.equal(writeAgentLine(root, script), false);
});

test('runs the tool through the launcher of a project that holds no path of the tool checkout', (context) => {
  const { root } = projectOf(context);

  assert.equal(writeAgentLauncher(root, agentScriptOf()), true);
  assert.equal(writeAgentLauncher(root, agentScriptOf()), false);

  const { status, stdout, stderr } = spawnSync(process.execPath, [AGENT_LAUNCHER, '--help'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, STUDIO_V2_AGENT: undefined },
  });

  assert.equal(status, 0, stderr);
  assert.ok(stdout.includes(`Usage: node ${AGENT_LAUNCHER} <command>`), stdout);
  assert.ok(stdout.includes(`Example: node ${AGENT_LAUNCHER} create `), stdout);
  assert.ok(stdout.includes(`node ${AGENT_LAUNCHER} wait --product <p>`), stdout);
  assert.ok(!stdout.includes(agentScriptOf()), stdout);
});

test('suggests a runnable launcher path from a nested project directory', (context) => {
  const { root } = projectOf(context);
  writeAgentLauncher(root);
  const cwd = join(root, 'nested');
  mkdirSync(cwd);
  const launcher = `../${AGENT_LAUNCHER}`;

  const { status, stdout, stderr } = spawnSync(process.execPath, [launcher, '--help'], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, STUDIO_V2_AGENT: undefined },
  });

  assert.equal(status, 0, stderr);
  assert.ok(stdout.includes(`node ${launcher} wait --product <p>`), stdout);
});
