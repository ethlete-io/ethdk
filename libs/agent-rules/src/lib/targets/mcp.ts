import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { EmittedFile } from './shared';

export const CLAUDE_MCP_FILE = '.mcp.json';

export const CODEX_CONFIG_FILE = '.codex/config.toml';

export const DESIGN_MCP_SERVER = 'ethlete-design';

type McpOptions = { existing: string; runner: string | undefined; command?: string };

type ClaudeMcpOptions = McpOptions & { studioPluginEnabled?: boolean; studioV2?: boolean };

const serverCommand = (runner = 'npx', override?: string) => {
  if (override) {
    const [command = 'node', ...args] = override.split(' ').filter(Boolean);

    return { command, args };
  }

  const [command = 'npx', ...prefix] = runner.split(' ').filter(Boolean);

  return { command, args: [...prefix, 'et', 'design', 'mcp'] };
};

const STUDIO_PLUGIN = 'ethlete-studio';

const CLAUDE_PLUGIN_SETTINGS_FILES = ['.claude/settings.json', '.claude/settings.local.json'];

/** True when `.claude/settings.json` or `.claude/settings.local.json` enables `ethlete-studio@<marketplace>`. */
export const isStudioPluginEnabled = (root: string) =>
  CLAUDE_PLUGIN_SETTINGS_FILES.some((file) => {
    const path = join(root, file);

    if (!existsSync(path)) return false;

    try {
      const enabled = (JSON.parse(readFileSync(path, 'utf8')) as { enabledPlugins?: Record<string, unknown> })
        .enabledPlugins;

      return Object.entries(enabled ?? {}).some(
        ([key, value]) => key.startsWith(`${STUDIO_PLUGIN}@`) && value === true,
      );
    } catch {
      return false;
    }
  });

export const STUDIO_V2_SKETCH_TOOLS = ['.ethlete-studio/sketch-agent.mjs', 'studio-v2/agent/sketch-agent.mjs'];

/** True when the project's `AGENTS.md` carries the line Studio v2 writes; such a project gets neither the design server nor the design-exploration skill. */
export const isStudioV2Project = (root: string) => {
  const file = join(root, 'AGENTS.md');

  if (!existsSync(file)) return false;

  const text = readFileSync(file, 'utf8').replace(/\\/g, '/');

  return STUDIO_V2_SKETCH_TOOLS.some((tool) => text.includes(tool));
};

const parseObject = (existing: string, file: string): Record<string, unknown> => {
  if (existing.trim() === '') return {};

  let parsed: unknown;

  try {
    parsed = JSON.parse(existing);
  } catch {
    throw new Error(
      `${file} is not valid JSON — fix or remove it so the ${DESIGN_MCP_SERVER} MCP server can be merged.`,
    );
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(
      `${file} is not a JSON object — fix or remove it so the ${DESIGN_MCP_SERVER} MCP server can be merged.`,
    );
  }

  return parsed as Record<string, unknown>;
};

/**
 * Writes the design server into `.mcp.json`. With the Studio plugin enabled or in a Studio v2 project the
 * entry is removed instead; returns `undefined` when there is nothing to write.
 */
export const emitClaudeMcp = (options: ClaudeMcpOptions): EmittedFile | undefined => {
  const settings = parseObject(options.existing, CLAUDE_MCP_FILE);
  const servers = (settings['mcpServers'] ?? {}) as Record<string, unknown>;
  const { [DESIGN_MCP_SERVER]: ownEntry, ...others } = servers;

  if (options.studioPluginEnabled || options.studioV2) {
    if (ownEntry === undefined) return undefined;

    const { mcpServers: _servers, ...rest } = settings;
    const remaining = Object.keys(others).length > 0 ? { ...rest, mcpServers: others } : rest;

    return { path: CLAUDE_MCP_FILE, contents: `${JSON.stringify(remaining, null, 2)}\n` };
  }

  const merged = {
    ...settings,
    mcpServers: { ...servers, [DESIGN_MCP_SERVER]: serverCommand(options.runner, options.command) },
  };

  return { path: CLAUDE_MCP_FILE, contents: `${JSON.stringify(merged, null, 2)}\n` };
};

const tomlSection = (runner: string | undefined, override: string | undefined) => {
  const { command, args } = serverCommand(runner, override);

  return [
    `[mcp_servers.${DESIGN_MCP_SERVER}]`,
    `command = "${command}"`,
    `args = [${args.map((arg) => `"${arg}"`).join(', ')}]`,
  ].join('\n');
};

/**
 * Replaces only the `[mcp_servers.ethlete-design]` table (up to the next table header) and appends it
 * when absent, so every other table in the project's Codex config stays as written.
 */
export const emitCodexMcp = (options: McpOptions): EmittedFile => {
  const { existing, runner } = options;
  const header = `[mcp_servers.${DESIGN_MCP_SERVER}]`;
  const lines = existing.split('\n');
  const start = lines.findIndex((line) => line.trim() === header);
  const section = tomlSection(runner, options.command);

  if (start === -1) {
    const base = existing.trimEnd();

    return { path: CODEX_CONFIG_FILE, contents: `${base === '' ? '' : `${base}\n\n`}${section}\n` };
  }

  let end = lines.findIndex((line, index) => index > start && /^\s*\[/.test(line));

  if (end === -1) end = lines.length;

  const before = lines
    .slice(0, start)
    .map((line) => `${line}\n`)
    .join('');
  const after = lines.slice(end).join('\n').trimStart();
  const contents = `${before}${section}\n${after === '' ? '' : `\n${after}`}`;

  return { path: CODEX_CONFIG_FILE, contents: contents.endsWith('\n') ? contents : `${contents}\n` };
};
