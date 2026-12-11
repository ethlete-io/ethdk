import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AGENT_LAUNCHER, agentScriptOf, toolIsInside } from './agent-line.mts';

const DESIGN_SERVER = 'ethlete-design';
const DESIGN_SKILL = 'ethlete-design-exploration';
const SYNC_CONFIG = 'ethlete-agents.config.json';
const SYNC_SKILL_NAME = 'design-exploration';

const isStudioV2Project = (projectRoot: string) => {
  const file = join(projectRoot, 'AGENTS.md');

  return existsSync(file) && readFileSync(file, 'utf8').replace(/\\/g, '/').includes(AGENT_LAUNCHER);
};

const syncMaintainsDesignSkill = (projectRoot: string) => {
  if (isStudioV2Project(projectRoot)) return false;

  const file = join(projectRoot, SYNC_CONFIG);

  if (!existsSync(file)) return false;

  try {
    const exclude = (JSON.parse(readFileSync(file, 'utf8')) as { exclude?: unknown }).exclude;

    return !Array.isArray(exclude) || !exclude.includes(SYNC_SKILL_NAME);
  } catch {
    return false;
  }
};

const removeDesignServer = (projectRoot: string) => {
  const file = join(projectRoot, '.mcp.json');

  if (!existsSync(file)) return;

  const text = readFileSync(file, 'utf8');
  let parsed: { mcpServers?: Record<string, unknown> };

  try {
    parsed = JSON.parse(text);
  } catch {
    return;
  }

  const servers = parsed?.mcpServers;

  if (!servers || typeof servers !== 'object' || !(DESIGN_SERVER in servers)) return;

  delete servers[DESIGN_SERVER];

  if (Object.keys(servers).length === 0) {
    rmSync(file);
    return;
  }

  const indent = /^\{\r?\n([ \t]+)/u.exec(text)?.[1] ?? 2;
  writeFileSync(file, `${JSON.stringify(parsed, null, indent)}${text.endsWith('\n') ? '\n' : ''}`);
};

const removeDesignSkill = (projectRoot: string) => {
  if (syncMaintainsDesignSkill(projectRoot)) return;

  rmSync(join(projectRoot, '.claude', 'skills', DESIGN_SKILL), { recursive: true, force: true });
  rmSync(join(projectRoot, '.agents', 'skills', DESIGN_SKILL), { recursive: true, force: true });
};

/** Removes the old Studio's `ethlete-design` MCP server and `ethlete-design-exploration` skill (unless `ethlete-agents sync` maintains it) from a project Studio v2 opens; the checkout that holds the tool is never touched. */
export const removeOldDesignTools = (projectRoot: string, script = agentScriptOf()) => {
  if (toolIsInside(projectRoot, script)) return;

  removeDesignServer(projectRoot);
  removeDesignSkill(projectRoot);
};
