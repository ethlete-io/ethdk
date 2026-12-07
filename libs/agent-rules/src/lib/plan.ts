import { existsSync, lstatSync, readFileSync, readlinkSync } from 'fs';
import { join, resolve } from 'path';
import {
  CONFIG_FILE_NAME,
  LOCAL_CONFIG_FILE_NAME,
  LOCAL_CONFIG_KEYS,
  readLocalConfig,
  SyncConfig,
  TOPOLOGY_CONFIG_FILE_NAME,
} from './config';
import { designMcpCommandVar, packageRunnerVar } from './render';
import { filterContent, isBinInstalled, SkippedItem } from './filter';
import { ContentItem, loadContent } from './load-content';
import { readScripts } from './package-runner';
import { emitAgentsSkills } from './targets/agents-skills';
import { CLAUDE_LOCAL_SETTINGS_FILE, CLAUDE_SETTINGS_FILE, emitClaudeHooks } from './targets/claude-hooks';
import { assertKnownMods } from './targets/claude-mods';
import { emitClaude } from './targets/claude';
import { CODEX_FILE, emitCodex } from './targets/codex';
import { CODEX_HOOKS_FILE, emitCodexHooks } from './targets/codex-hooks';
import { assertKnownGitHooks, emitGitHooks, HUSKY_DIR, huskyHookPath, KNOWN_GIT_HOOKS } from './targets/git-hooks';
import { assertKnownHooks, KNOWN_HOOKS } from './targets/hooks-shared';
import { COPILOT_FILE, emitCopilot } from './targets/copilot';
import { emitCursor } from './targets/cursor';
import {
  CLAUDE_MCP_FILE,
  CODEX_CONFIG_FILE,
  emitClaudeMcp,
  emitCodexMcp,
  isStudioPluginEnabled,
  isStudioV2Project,
} from './targets/mcp';
import { EmitContext, EmittedFile } from './targets/shared';

export type SyncPlan = {
  files: EmittedFile[];
  skipped: SkippedItem[];
  /** Config/repo mismatches that won't fail the run but will silently lose content if ignored. */
  warnings: string[];
};

const SKILL_LINK_PATTERN = /\{%\s*skill:([a-zA-Z0-9_.-]+)\s*%\}/g;
const RESOURCE_LINK_PATTERN = /\{%\s*resource:([a-zA-Z0-9_.-]+)\s*%\}/g;

export const assertResolvedContentReferences = (options: {
  items: ContentItem[];
  kept: ContentItem[];
  skipped: SkippedItem[];
}) => {
  const { items, kept, skipped } = options;
  const knownSkills = new Set(
    items.filter((item) => item.frontmatter.kind === 'skill').map((item) => item.frontmatter.name),
  );
  const emittedSkills = new Set(
    kept.filter((item) => item.frontmatter.kind === 'skill').map((item) => item.frontmatter.name),
  );
  const skippedByName = new Map(skipped.map((item) => [item.name, item.reason]));

  for (const item of kept) {
    const origin = item.frontmatter.kind === 'skill' ? `skills/${item.frontmatter.name}/SKILL.md` : item.sourcePath;
    const skillLinks = [...item.body.matchAll(SKILL_LINK_PATTERN)].map((match) => match[1] as string);

    for (const target of skillLinks) {
      if (!knownSkills.has(target)) {
        throw new Error(`${origin}: references unknown package skill "${target}".`);
      }

      if (!emittedSkills.has(target)) {
        const reason = skippedByName.get(target) ?? 'it was not selected for emission';

        throw new Error(`${origin}: references package skill "${target}", but it is not emitted because ${reason}.`);
      }
    }

    const resources = new Set(item.resources.map((resource) => resource.fileName));

    for (const target of [...item.body.matchAll(RESOURCE_LINK_PATTERN)].map((match) => match[1] as string)) {
      if (!resources.has(target)) {
        throw new Error(`${origin}: references missing bundled resource "${target}".`);
      }
    }

    const withoutStructuredLinks = item.body.replace(SKILL_LINK_PATTERN, '');

    for (const target of knownSkills) {
      if (target === item.frontmatter.name) continue;

      const plainReference = new RegExp(
        '`(?:ethlete-)?' + target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '` (?:skill|guide)',
      );

      if (plainReference.test(withoutStructuredLinks)) {
        throw new Error(
          `${origin}: references package skill "${target}" as plain text; use "{% skill:${target} %}" so filtering can validate it.`,
        );
      }
    }
  }
};

const readExisting = (root: string, relativePath: string) => {
  const path = join(root, relativePath);

  return existsSync(path) ? readFileSync(path, 'utf8') : '';
};

/** `@AGENTS.md` on its own line (the documented import syntax), or a symlink pointing at it. */
export const claudeMdImportsAgentsMd = (root: string) => {
  const path = join(root, 'CLAUDE.md');

  if (!existsSync(path)) return false;

  if (lstatSync(path).isSymbolicLink()) return resolve(root, readlinkSync(path)) === resolve(root, 'AGENTS.md');

  const outsideFences = readFileSync(path, 'utf8').replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, '');

  return /^@AGENTS\.md\s*$/m.test(outsideFences);
};

/**
 * The local file affects runtime behavior and, through `mods`, only the gitignored local settings — so the warnings here are about
 * the mistakes that would otherwise fail silently: a file the hooks can't parse, a key that
 * suggests someone expected sync-time overrides, a hook name nothing matches, or a checkout path
 * that no longer exists (the skills reading it would just report the checkout as missing).
 */
const collectLocalConfigWarnings = (root: string) => {
  const local = readLocalConfig(root);

  if (!local.exists) return [];

  if (!local.valid) {
    return [`${LOCAL_CONFIG_FILE_NAME} is not a JSON object — hooks ignore it and stay enabled.`];
  }

  const warnings: string[] = [];

  if (local.unknownKeys.length > 0) {
    warnings.push(
      `${LOCAL_CONFIG_FILE_NAME} contains unsupported key(s): ${local.unknownKeys.join(', ')} — the local file supports ${LOCAL_CONFIG_KEYS.map((key) => `"${key}"`).join(', ')}; only "mods" changes what sync writes.`,
    );
  }

  if (local.movedKeys.length > 0) {
    warnings.push(
      `${LOCAL_CONFIG_FILE_NAME} still holds ${local.movedKeys.map((key) => `"${key}"`).join(', ')} — move ` +
        `${local.movedKeys.length === 1 ? 'it' : 'them'} to ${TOPOLOGY_CONFIG_FILE_NAME}, which \`et\` reads too.`,
    );
  }

  const disable = local.config.disableHooks;

  if (disable !== undefined && typeof disable !== 'boolean' && !Array.isArray(disable)) {
    warnings.push(
      `${LOCAL_CONFIG_FILE_NAME} has an invalid "disableHooks" value — use true or an array of hook names; hooks stay enabled.`,
    );
  }

  if (Array.isArray(disable)) {
    const unknown = disable.filter((name) => !Object.prototype.hasOwnProperty.call(KNOWN_HOOKS, name));

    if (unknown.length > 0) {
      warnings.push(
        `${LOCAL_CONFIG_FILE_NAME} disables unknown hook(s): ${unknown.join(', ')}. Known hooks: ${Object.keys(KNOWN_HOOKS).join(', ')}.`,
      );
    }
  }

  const disableAutoHandoffSave = local.config.disableAutoHandoffSave;

  if (disableAutoHandoffSave !== undefined && typeof disableAutoHandoffSave !== 'boolean') {
    warnings.push(`${LOCAL_CONFIG_FILE_NAME} has an invalid "disableAutoHandoffSave" value — use true or false.`);
  }

  return warnings;
};

/**
 * Only `.husky/` is written into, never `.git/hooks/`: the generated files are committed and CI's
 * `check` diffs them, so a hook that lives outside the working tree could never be in sync.
 */
const collectGitHookWarnings = (config: SyncConfig) => {
  if (config.gitHooks.length === 0 || existsSync(join(config.root, HUSKY_DIR))) return [];

  return [
    `gitHooks is set to ${config.gitHooks.join(', ')} but there is no ${HUSKY_DIR}/ directory — nothing was written. Install husky, or run \`npx ethlete-agents git-flow check\` from your own hooks.`,
  ];
};

const collectExcludeWarnings = (items: ContentItem[], exclude: string[]) => {
  const knownNames = new Set(items.map((item) => item.frontmatter.name));
  const unknownNames = exclude.filter((name) => !knownNames.has(name));

  if (unknownNames.length === 0) return [];

  return [
    `${CONFIG_FILE_NAME} excludes unknown content name(s): ${unknownNames.join(', ')} — check their spelling or remove them.`,
  ];
};

const PATH_VARS = ['themeStylesheet'];

const collectPathVarWarnings = (config: SyncConfig) =>
  PATH_VARS.flatMap((name) => {
    const value = config.vars[name];

    if (typeof value !== 'string' || existsSync(resolve(config.root, value))) return [];

    return [
      `vars.${name} points at ${value}, which does not exist — the guides that read it will send agents to a missing file.`,
    ];
  });

const isUnparseableJson = (contents: string) => {
  if (!contents.trim()) return false;

  try {
    JSON.parse(contents);

    return false;
  } catch {
    return true;
  }
};

const collectHookSettingsWarnings = (root: string) =>
  [CLAUDE_SETTINGS_FILE, CLAUDE_LOCAL_SETTINGS_FILE, CODEX_HOOKS_FILE]
    .filter((path) => isUnparseableJson(readExisting(root, path)))
    .map((path) => `${path} is not valid JSON — sync leaves it alone, so no hook is registered or removed there.`);

const SCRIPT_COMMAND_VARS = ['lintCommand', 'lintFixCommand'];

const collectMissingScriptWarnings = (config: SyncConfig, kept: ContentItem[]) => {
  const scripts = readScripts(config.root);

  if (!scripts) return [];

  const used = new Set(kept.flatMap((item) => item.frontmatter.vars));

  return SCRIPT_COMMAND_VARS.filter((name) => used.has(name)).flatMap((name) => {
    const value = config.vars[name];
    const script = typeof value === 'string' ? /^(?:npm|yarn|pnpm|bun) run (\S+)/.exec(value)?.[1] : undefined;

    if (script === undefined || scripts.has(script)) return [];

    return [
      `vars.${name} is \`${value}\`, but package.json has no "${script}" script — set vars.${name} in ${CONFIG_FILE_NAME} to the command this repo uses.`,
    ];
  });
};

const collectWarnings = (options: { config: SyncConfig; items: ContentItem[]; kept: ContentItem[] }) => {
  const { config, items, kept } = options;
  const warnings: string[] = [
    ...(config.configWarnings ?? []),
    ...collectMissingScriptWarnings(config, kept),
    ...collectLocalConfigWarnings(config.root),
    ...collectHookSettingsWarnings(config.root),
    ...collectPathVarWarnings(config),
    ...collectGitHookWarnings(config),
    ...collectExcludeWarnings(items, config.exclude),
  ];

  if (!config.claudeMdImportsAgentsMd) return warnings;

  if (!config.targets.includes('codex')) {
    warnings.push(
      'claudeMdImportsAgentsMd is set but the codex target is off — no AGENTS.md is generated, so Claude gets no rules at all.',
    );
  }

  if (!claudeMdImportsAgentsMd(config.root)) {
    warnings.push(
      'claudeMdImportsAgentsMd is set but CLAUDE.md does not import AGENTS.md — add a line containing exactly "@AGENTS.md" (or symlink CLAUDE.md to AGENTS.md), or Claude gets no rules at all.',
    );
  }

  return warnings;
};

/**
 * Resolves the full set of files a sync would write, without touching disk — `sync` writes the
 * result and `check` diffs it.
 */
export const buildPlan = (options: { config: SyncConfig }): SyncPlan => {
  const { config } = options;

  assertKnownHooks(config.hooks);
  assertKnownGitHooks(config.gitHooks);
  assertKnownMods(config.mods);

  const localState = readLocalConfig(config.root);
  const localMods = localState.exists && localState.valid ? (localState.config.mods ?? []) : [];

  assertKnownMods(localMods);

  const items = loadContent();
  const { kept, skipped } = filterContent(items, config);

  assertResolvedContentReferences({ items, kept, skipped });

  const skills = kept.filter((item) => item.frontmatter.kind === 'skill');

  const context: EmitContext = {
    rules: kept.filter((item) => item.frontmatter.kind === 'rule'),
    skills,
    vars: config.vars,
    claudeMdImportsAgentsMd: config.claudeMdImportsAgentsMd,
    hooks: config.hooks,
  };

  const files: EmittedFile[] = [];

  // Codex, Cursor and Copilot all discover skills from the shared `.agents/skills/` tree.
  if (config.targets.some((target) => target !== 'claude')) {
    files.push(...emitAgentsSkills(context));
  }

  if (config.targets.includes('claude')) files.push(...emitClaude(context));
  if (config.targets.includes('cursor')) files.push(...emitCursor(context));

  if (config.targets.includes('codex')) {
    files.push(...emitCodex({ context, existing: readExisting(config.root, CODEX_FILE) }));
  }

  if (config.targets.includes('copilot')) {
    files.push(...emitCopilot({ context, existing: readExisting(config.root, COPILOT_FILE) }));
  }

  if (isBinInstalled(config.root, 'et')) {
    if (config.targets.includes('claude')) {
      const claudeMcp = emitClaudeMcp({
        existing: readExisting(config.root, CLAUDE_MCP_FILE),
        runner: packageRunnerVar(config.vars),
        command: designMcpCommandVar(config.vars),
        studioPluginEnabled: isStudioPluginEnabled(config.root),
        studioV2: isStudioV2Project(config.root),
      });

      if (claudeMcp) files.push(claudeMcp);
    }

    if (config.targets.includes('codex') && !isStudioV2Project(config.root)) {
      files.push(
        emitCodexMcp({
          existing: readExisting(config.root, CODEX_CONFIG_FILE),
          runner: packageRunnerVar(config.vars),
          command: designMcpCommandVar(config.vars),
        }),
      );
    }
  }

  files.push(
    ...emitClaudeHooks({
      context,
      claudeTarget: config.targets.includes('claude'),
      existingSettings: readExisting(config.root, CLAUDE_SETTINGS_FILE),
      mods: config.mods,
      existingLocalSettings: readExisting(config.root, CLAUDE_LOCAL_SETTINGS_FILE),
      localMods,
      sdkProfile: config.scopes.includes('sdk'),
    }),
    ...emitCodexHooks({
      context,
      codexTarget: config.targets.includes('codex'),
      existingHooks: readExisting(config.root, CODEX_HOOKS_FILE),
    }),
    ...emitGitHooks({
      gitHooks: config.gitHooks,
      huskyExists: existsSync(join(config.root, HUSKY_DIR)),
      runner: packageRunnerVar(config.vars),
      existing: Object.fromEntries(
        Object.keys(KNOWN_GIT_HOOKS).map((name) => [name, readExisting(config.root, huskyHookPath(name))]),
      ),
    }),
  );

  return {
    files,
    skipped,
    warnings: collectWarnings({ config, items, kept }),
  };
};
