import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { removeOldDesignTools } from './project-cleanup.mts';

const script = '/checkout/apps/studio-v2/agent/sketch-agent.mjs';

const projectOf = (context: TestContext) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-cleanup-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));

  return root;
};

const withOldTools = (root: string, servers: Record<string, unknown>) => {
  writeFileSync(join(root, '.mcp.json'), `${JSON.stringify({ mcpServers: servers }, null, 4)}\n`);
  mkdirSync(join(root, '.agents', 'skills', 'ethlete-design-exploration'), { recursive: true });
  mkdirSync(join(root, '.claude', 'skills'), { recursive: true });
  symlinkSync(
    '../../.agents/skills/ethlete-design-exploration',
    join(root, '.claude', 'skills', 'ethlete-design-exploration'),
  );
};

test('removes the design server and the skill, keeps other servers and the indent', (context) => {
  const root = projectOf(context);
  withOldTools(root, { 'ethlete-design': { command: 'yarn' }, other: { command: 'x' } });

  removeOldDesignTools(root, script);

  assert.equal(
    readFileSync(join(root, '.mcp.json'), 'utf8'),
    `${JSON.stringify({ mcpServers: { other: { command: 'x' } } }, null, 4)}\n`,
  );
  assert.equal(existsSync(join(root, '.agents', 'skills', 'ethlete-design-exploration')), false);
  assert.equal(existsSync(join(root, '.claude', 'skills', 'ethlete-design-exploration')), false);
});

test('deletes .mcp.json when the design server was the only one', (context) => {
  const root = projectOf(context);
  withOldTools(root, { 'ethlete-design': { command: 'yarn' } });

  removeOldDesignTools(root, script);

  assert.equal(existsSync(join(root, '.mcp.json')), false);
});

test('leaves a project without the old tools untouched', (context) => {
  const root = projectOf(context);
  const text = '{"mcpServers":{"other":{"command":"x"}}}';
  writeFileSync(join(root, '.mcp.json'), text);

  removeOldDesignTools(root, script);

  assert.equal(readFileSync(join(root, '.mcp.json'), 'utf8'), text);
});

test('never touches the checkout that holds the tool', (context) => {
  const root = projectOf(context);
  withOldTools(root, { 'ethlete-design': { command: 'yarn' } });

  removeOldDesignTools(root, join(root, 'apps', 'studio-v2', 'agent', 'sketch-agent.mjs'));

  assert.equal(existsSync(join(root, '.mcp.json')), true);
  assert.equal(existsSync(join(root, '.agents', 'skills', 'ethlete-design-exploration')), true);
});

test('keeps the design skill that ethlete-agents sync maintains, still removes the design server', (context) => {
  const root = projectOf(context);
  withOldTools(root, { 'ethlete-design': { command: 'yarn' }, other: { command: 'x' } });
  writeFileSync(join(root, 'ethlete-agents.config.json'), '{"targets":["claude"],"exclude":["story-styling"]}');

  removeOldDesignTools(root, script);

  assert.equal(existsSync(join(root, '.agents', 'skills', 'ethlete-design-exploration')), true);
  assert.equal(existsSync(join(root, '.claude', 'skills', 'ethlete-design-exploration')), true);
  assert.equal(JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8')).mcpServers['ethlete-design'], undefined);
});

test('removes the design skill when the sync config excludes it', (context) => {
  const root = projectOf(context);
  withOldTools(root, {});
  writeFileSync(join(root, 'ethlete-agents.config.json'), '{"exclude":["design-exploration"]}');

  removeOldDesignTools(root, script);

  assert.equal(existsSync(join(root, '.agents', 'skills', 'ethlete-design-exploration')), false);
});

test('removes the design skill in a Studio v2 project even when the sync config would maintain it', (context) => {
  const root = projectOf(context);
  withOldTools(root, {});
  writeFileSync(join(root, 'ethlete-agents.config.json'), '{"targets":["claude"]}');
  writeFileSync(join(root, 'AGENTS.md'), 'Draw: run `node node_modules/.ethlete-studio/sketch-agent.mjs --help`.\n');

  removeOldDesignTools(root, script);

  assert.equal(existsSync(join(root, '.agents', 'skills', 'ethlete-design-exploration')), false);
  assert.equal(existsSync(join(root, '.claude', 'skills', 'ethlete-design-exploration')), false);
});
