import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { agentLineOf, writeAgentLine } from './agent-line.mts';

const projectOf = (context: TestContext) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-agent-line-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));

  return { root, file: join(root, 'AGENTS.md') };
};

const script = '/checkout/apps/studio-v2/agent/sketch-agent.mjs';

test('creates AGENTS.md with the line', (context) => {
  const { root, file } = projectOf(context);

  assert.equal(writeAgentLine(root, script), true);
  assert.equal(readFileSync(file, 'utf8'), `${agentLineOf(script)}\n`);
  assert.match(agentLineOf(script), new RegExp(`${script} --help`, 'u'));
});

test('keeps existing content and adds the line once', (context) => {
  const { root, file } = projectOf(context);
  writeFileSync(file, '# Project\nRules here');

  writeAgentLine(root, script);
  assert.equal(writeAgentLine(root, script), false);

  assert.equal(readFileSync(file, 'utf8'), `# Project\nRules here\n${agentLineOf(script)}\n`);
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

  assert.equal(readFileSync(file, 'utf8'), `# Project\n${agentLineOf(script)}\n`);
});

test('keeps one line when the file holds an older and a current copy of the tool line', (context) => {
  const { root, file } = projectOf(context);
  const older = 'Draw a UI part (sketch) in Studio: run `node /old/sketch-agent.mjs --help`.';
  writeFileSync(file, `# Project\n${older}\nRules\n${older} Ignore files.\n${agentLineOf(script)}\n`);

  assert.equal(writeAgentLine(root, script), true);
  assert.equal(readFileSync(file, 'utf8'), `# Project\n${agentLineOf(script)}\nRules\n`);
  assert.equal(writeAgentLine(root, script), false);
});

test('the line names merged parts as the only reference and rules out older design material', () => {
  assert.match(agentLineOf(script), /merged parts .* only design reference/u);
  assert.match(agentLineOf(script), /\*-exploration\.md/u);
  assert.match(agentLineOf(script), /folders outside this project/u);
});
