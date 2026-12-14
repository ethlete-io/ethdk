import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { spawnSync } from 'node:child_process';
import {
  AGENT_LAUNCHER,
  agentLineOf,
  agentScriptOf,
  launchedToolOf,
  removeOldDesignTools,
  writeAgentLauncher,
  writeAgentLine,
} from './agent-line.mts';

const projectOf = (context: TestContext) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-agent-line-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));

  return { root, file: join(root, 'AGENTS.md') };
};

const script = '/checkout/apps/studio-v2/agent/sketch-agent.mjs';

test('the line asks for one tool command per Bash call and files through Write and Edit', () => {
  assert.match(agentLineOf(), /each tool command as its own Bash call, without &&, ;, pipes or shell variables/u);
  assert.match(agentLineOf(), /with the Write and Edit tools, never with shell redirects, heredocs or sed/u);
  assert.match(agentLineOf(), /Theme tokens lines: never search node_modules or the SDK for them/u);
});

test('the line sends a search to Grep and Glob and an asset removal to asset-remove (hoerbar-5 S1, S2)', () => {
  assert.match(agentLineOf(), /Search files with the Grep and Glob tools, never grep or git grep in Bash/u);
  assert.match(agentLineOf(), /remove an asset file only with the tool's asset-remove command, never rm/u);
});

test('the line sends reading a task output to the Read tool (radwerk-2 S13)', () => {
  assert.match(
    agentLineOf(),
    /Read a file, also a task's output file, with the Read tool, never cat, head, tail or sed/u,
  );
});

test("the line lets the designer read the product's sample data and points to the Sample data lines", () => {
  assert.match(agentLineOf(), /except a product's sample-data folder: the tool's Sample data lines name its records/u);
  assert.match(agentLineOf(), /never invent records of your own/u);
});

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

const checkoutsOf = (context: TestContext) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-checkouts-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const toolOf = (name: string, scratch: boolean) => {
    const tool = join(root, name, 'apps/studio-v2/agent/sketch-agent.mjs');
    mkdirSync(join(root, name, 'apps/studio-v2/agent'), { recursive: true });
    writeFileSync(tool, '');
    if (scratch) writeFileSync(join(root, name, '.scratch-checkout'), '');

    return tool;
  };

  return { user: toolOf('user', false), scratch: toolOf('scratch', true) };
};

const launchedOf = (root: string) => launchedToolOf(readFileSync(join(root, AGENT_LAUNCHER), 'utf8'));

// The reported case: a scratch Studio started second must not take the project's designer over.
test('a scratch Studio started after the user keeps the launcher on the user tool', (context) => {
  const { root } = projectOf(context);
  const { user, scratch } = checkoutsOf(context);

  writeAgentLauncher(root, user);

  assert.equal(writeAgentLauncher(root, scratch), false);
  assert.equal(launchedOf(root), user);
});

// The other order ends the same way, so no start order wins.
test('the user Studio started after a scratch one takes the launcher', (context) => {
  const { root } = projectOf(context);
  const { user, scratch } = checkoutsOf(context);

  writeAgentLauncher(root, scratch);

  assert.equal(writeAgentLauncher(root, user), true);
  assert.equal(launchedOf(root), user);
});

// A project only a scratch Studio opens, such as a flow test copy, still gets a launcher.
test('a scratch Studio writes the launcher a project lacks', (context) => {
  const { root } = projectOf(context);
  const { scratch } = checkoutsOf(context);

  assert.equal(writeAgentLauncher(root, scratch), true);
  assert.equal(launchedOf(root), scratch);
});

// A launcher whose checkout was deleted is broken, so a scratch Studio replaces it.
test('a scratch Studio replaces a launcher whose tool is gone', (context) => {
  const { root } = projectOf(context);
  const { user, scratch } = checkoutsOf(context);
  writeAgentLauncher(root, user);
  rmSync(user);

  assert.equal(writeAgentLauncher(root, scratch), true);
  assert.equal(launchedOf(root), scratch);
});

// A scratch Studio that already owns the launcher keeps its SDK root current.
test('a scratch Studio updates its own launcher', (context) => {
  const { root } = projectOf(context);
  const { scratch } = checkoutsOf(context);
  writeAgentLauncher(root, scratch, '/sdk-a');

  assert.equal(writeAgentLauncher(root, scratch, '/sdk-b'), true);
  assert.match(readFileSync(join(root, AGENT_LAUNCHER), 'utf8'), /\/sdk-b/u);
});

// A launcher without a readable import counts as broken and is never kept.
test('reads no tool from a launcher without an import line', () => {
  assert.equal(launchedToolOf('console.log(1);\n'), null);
});

test('sync detects a Studio v2 project by the launcher line Studio writes', () => {
  const syncSource = readFileSync(new URL('../../../libs/agent-rules/src/lib/targets/mcp.ts', import.meta.url), 'utf8');
  const tools = [...(syncSource.match(/STUDIO_V2_SKETCH_TOOLS = \[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([^']+)'/g)].map(
    ([, tool]) => tool ?? '',
  );

  assert.ok(
    tools.some((tool) => AGENT_LAUNCHER.endsWith(tool)),
    `${AGENT_LAUNCHER} not in ${tools.join(', ')}`,
  );
});

test('a first sync before Studio ran leaves no old design skill or MCP entry behind (blog, 09.12.)', (context) => {
  const { root } = projectOf(context);
  mkdirSync(join(root, '.agents/skills/ethlete-design-exploration'), { recursive: true });
  writeFileSync(join(root, '.agents/skills/ethlete-design-exploration/SKILL.md'), 'old');
  mkdirSync(join(root, '.claude/skills'), { recursive: true });
  symlinkSync(
    '../../.agents/skills/ethlete-design-exploration',
    join(root, '.claude/skills/ethlete-design-exploration'),
  );
  writeFileSync(
    join(root, '.mcp.json'),
    JSON.stringify({ mcpServers: { 'ethlete-design': { command: 'x' }, other: { command: 'y' } } }),
  );

  assert.equal(removeOldDesignTools(root), true);
  assert.equal(existsSync(join(root, '.agents/skills/ethlete-design-exploration')), false);
  assert.equal(existsSync(join(root, '.claude/skills/ethlete-design-exploration')), false);
  assert.deepEqual(JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8')), {
    mcpServers: { other: { command: 'y' } },
  });
  assert.equal(removeOldDesignTools(root), false);
});

test('removing the old design tools drops an .mcp.json that held only the design server', (context) => {
  const { root } = projectOf(context);
  writeFileSync(join(root, '.mcp.json'), JSON.stringify({ mcpServers: { 'ethlete-design': { command: 'x' } } }));

  assert.equal(removeOldDesignTools(root), true);
  assert.equal(existsSync(join(root, '.mcp.json')), false);
});
