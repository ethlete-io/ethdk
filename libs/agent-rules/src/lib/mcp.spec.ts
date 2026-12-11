import { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { check as prettierCheck, resolveConfig } from 'prettier';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONFIG_FILE_NAME } from './config';
import { isStudioV2Project } from './targets/mcp';
import { check, sync } from './sync';

const repo = (options: {
  cli: boolean;
  targets?: string[];
  packageManager?: string;
  vars?: Record<string, string>;
}) => {
  const root = mkdtempSync(join(tmpdir(), 'agent-rules-mcp-'));

  writeFileSync(
    join(root, CONFIG_FILE_NAME),
    JSON.stringify({ targets: options.targets ?? ['claude', 'codex'], vars: options.vars }),
    'utf8',
  );
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({
      packageManager: options.packageManager,
    }),
    'utf8',
  );

  if (options.cli) {
    mkdirSync(join(root, 'node_modules', '.bin'), { recursive: true });
    writeFileSync(join(root, 'node_modules', '.bin', 'et'), '', 'utf8');
  }

  return root;
};

const run = (root: string) => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  sync({ root });
};

afterEach(() => vi.restoreAllMocks());

describe('et design mcp registration', () => {
  it('writes nothing without the et binary', () => {
    const root = repo({ cli: false });

    run(root);

    expect(existsSync(join(root, '.mcp.json'))).toBe(false);
    expect(existsSync(join(root, '.codex/config.toml'))).toBe(false);
  });

  it('preserves existing Claude Code and Codex entries without the et binary', () => {
    const root = repo({ cli: false, vars: { designMcpCommand: 'node new-server.mjs' } });
    const claudeFile = join(root, '.mcp.json');
    const codexFile = join(root, '.codex/config.toml');
    const claudeContents =
      '{ "mcpServers": { "ethlete-design": { "command": "yarn", "args": ["et", "design", "mcp"] } } }\n';
    const codexContents = '[mcp_servers.ethlete-design]\ncommand = "yarn"\nargs = ["et", "design", "mcp"]\n';

    mkdirSync(join(root, '.codex'));
    writeFileSync(claudeFile, claudeContents, 'utf8');
    writeFileSync(codexFile, codexContents, 'utf8');

    run(root);

    expect(readFileSync(claudeFile, 'utf8')).toBe(claudeContents);
    expect(readFileSync(codexFile, 'utf8')).toBe(codexContents);
  });

  it('writes .mcp.json in the format of the checkout Prettier config', async () => {
    const root = repo({ cli: true });
    const file = join(root, '.mcp.json');

    writeFileSync(join(root, '.prettierrc'), JSON.stringify({ printWidth: 120 }), 'utf8');
    run(root);

    const config = await resolveConfig(file);

    expect(await prettierCheck(readFileSync(file, 'utf8'), { ...config, filepath: file })).toBe(true);
    expect(check({ root })).toBe(0);
  });

  it('registers the server for Claude Code and Codex', () => {
    const root = repo({ cli: true });

    run(root);

    expect(JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8'))).toEqual({
      mcpServers: { 'ethlete-design': { command: 'npx', args: ['et', 'design', 'mcp'] } },
    });
    expect(readFileSync(join(root, '.codex/config.toml'), 'utf8')).toBe(
      '[mcp_servers.ethlete-design]\ncommand = "npx"\nargs = ["et", "design", "mcp"]\n',
    );
  });

  it('starts the server with the package runner of the repo', () => {
    const root = repo({ cli: true, packageManager: 'pnpm@9.0.0' });

    run(root);

    expect(JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8')).mcpServers['ethlete-design']).toEqual({
      command: 'pnpm',
      args: ['exec', 'et', 'design', 'mcp'],
    });
    expect(readFileSync(join(root, '.codex/config.toml'), 'utf8')).toContain(
      'command = "pnpm"\nargs = ["exec", "et", "design", "mcp"]',
    );
  });

  it('starts the server with the designMcpCommand var when the repo sets one', () => {
    const root = repo({ cli: true, vars: { designMcpCommand: 'node tools/scripts/et-design.mjs mcp' } });

    run(root);

    expect(JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8')).mcpServers['ethlete-design']).toEqual({
      command: 'node',
      args: ['tools/scripts/et-design.mjs', 'mcp'],
    });
    expect(readFileSync(join(root, '.codex/config.toml'), 'utf8')).toContain(
      'command = "node"\nargs = ["tools/scripts/et-design.mjs", "mcp"]',
    );
  });

  describe('with the Studio plugin enabled', () => {
    const enable = (root: string, file: string) => {
      mkdirSync(join(root, '.claude'), { recursive: true });
      writeFileSync(
        join(root, '.claude', file),
        '{\n  "enabledPlugins": {\n    "ethlete-studio@ethlete-studio": true\n  }\n}\n',
        'utf8',
      );
    };

    it.each(['settings.local.json', 'settings.json'])('writes no Claude entry when %s enables it', (file) => {
      const root = repo({ cli: true });

      enable(root, file);
      run(root);

      expect(existsSync(join(root, '.mcp.json'))).toBe(false);
      expect(readFileSync(join(root, '.codex/config.toml'), 'utf8')).toContain('[mcp_servers.ethlete-design]');
    });

    it('removes an entry written before and keeps the other servers', () => {
      const root = repo({ cli: true });

      run(root);
      writeFileSync(
        join(root, '.mcp.json'),
        JSON.stringify({
          mcpServers: { other: { command: 'x' }, 'ethlete-design': { command: 'npx', args: ['et', 'design', 'mcp'] } },
        }),
      );
      enable(root, 'settings.local.json');
      run(root);

      expect(JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8'))).toEqual({
        mcpServers: { other: { command: 'x' } },
      });
    });

    it('keeps writing the entry when the plugin is disabled', () => {
      const root = repo({ cli: true });

      mkdirSync(join(root, '.claude'));
      writeFileSync(
        join(root, '.claude/settings.local.json'),
        JSON.stringify({ enabledPlugins: { 'ethlete-studio@ethlete-studio': false } }),
      );
      run(root);

      expect(JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8')).mcpServers['ethlete-design']).toBeDefined();
    });
  });

  it('skips a target that is not enabled', () => {
    const root = repo({ cli: true, targets: ['claude'] });

    run(root);

    expect(existsSync(join(root, '.mcp.json'))).toBe(true);
    expect(existsSync(join(root, '.codex/config.toml'))).toBe(false);
  });

  it('keeps other servers and tables, and is idempotent', () => {
    const root = repo({ cli: true });

    mkdirSync(join(root, '.codex'));
    writeFileSync(join(root, '.mcp.json'), JSON.stringify({ mcpServers: { other: { command: 'x' } }, extra: 1 }));
    writeFileSync(
      join(root, '.codex/config.toml'),
      'model = "m"\n\n[mcp_servers.ethlete-design]\ncommand = "old"\n\n[mcp_servers.other]\ncommand = "x"\n',
    );

    run(root);
    const first = [
      readFileSync(join(root, '.mcp.json'), 'utf8'),
      readFileSync(join(root, '.codex/config.toml'), 'utf8'),
    ];
    run(root);

    expect(readFileSync(join(root, '.mcp.json'), 'utf8')).toBe(first[0]);
    expect(readFileSync(join(root, '.codex/config.toml'), 'utf8')).toBe(first[1]);
    const json = JSON.parse(first[0] ?? '');

    expect(json.extra).toBe(1);
    expect(Object.keys(json.mcpServers)).toEqual(['other', 'ethlete-design']);
    expect(first[1]).toBe(
      'model = "m"\n\n[mcp_servers.ethlete-design]\ncommand = "npx"\nargs = ["et", "design", "mcp"]\n\n[mcp_servers.other]\ncommand = "x"\n',
    );
  });

  describe('in a Studio v2 project', () => {
    const v2 = (tool = '/x/apps/studio-v2/agent/sketch-agent.mjs') => {
      const root = repo({ cli: true });

      writeFileSync(join(root, 'AGENTS.md'), `Draw a UI part: run \`node ${tool} --help\`.\n`);
      writeFileSync(join(root, '.mcp.json'), JSON.stringify({ mcpServers: { other: { command: 'x' } } }));

      return root;
    };

    it('writes no design server and no design-exploration skill', () => {
      const root = v2();

      run(root);

      expect(Object.keys(JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8')).mcpServers)).toEqual(['other']);
      expect(existsSync(join(root, '.codex/config.toml'))).toBe(false);
      expect(existsSync(join(root, '.agents/skills/ethlete-design-exploration'))).toBe(false);
      expect(existsSync(join(root, '.claude/skills/ethlete-design-exploration'))).toBe(false);
    });

    it('recognises the launcher line Studio writes today', () => {
      const root = v2('node_modules/.ethlete-studio/sketch-agent.mjs');

      expect(isStudioV2Project(root)).toBe(true);

      run(root);

      expect(Object.keys(JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8')).mcpServers)).toEqual(['other']);
      expect(existsSync(join(root, '.codex/config.toml'))).toBe(false);
      expect(existsSync(join(root, '.claude/skills/ethlete-design-exploration'))).toBe(false);
    });

    it('does not bring the skill back after it was synced before the project became a Studio v2 project', () => {
      const root = repo({ cli: true });

      run(root);
      expect(existsSync(join(root, '.claude/skills/ethlete-design-exploration/SKILL.md'))).toBe(true);

      writeFileSync(join(root, 'AGENTS.md'), 'run `node /x/apps/studio-v2/agent/sketch-agent.mjs --help`\n');
      run(root);

      expect(existsSync(join(root, '.claude/skills/ethlete-design-exploration'))).toBe(false);
    });
  });
});
