import { readFileSync } from 'fs';
import { join } from 'path';
import { resolveContentRoot } from '../load-content';
import { shellBanner } from '../render';
import { EmittedFile } from './shared';

type HookRegistration = {
  event: string;
  /** Tool-name pattern for a tool-scoped event, so the script is not run on every tool call. */
  matcher?: string;
  /** Agents that have this event. Empty means every target that registers the hook gets it. */
  agents?: string[];
};

type HookDefinition = {
  events: HookRegistration[];
  file: string;
  timeout: number;
  /** Agents that have the hook at all. Empty means every target registers it. */
  agents?: string[];
  /** Other hook scripts this one imports, emitted next to it without a registration of their own. */
  libraries?: string[];
};

/**
 * Hooks a repo can opt into via the config's `hooks` array. Hooks run arbitrary commands on the
 * developer's machine, so unlike rules and skills they are never emitted by default.
 */
export const KNOWN_HOOKS: Record<string, HookDefinition> = {
  'context-warning': {
    events: [
      { event: 'UserPromptSubmit' },
      // Codex has none of the three below, so its registration stays prompt-only.
      { event: 'SessionStart', agents: ['claude'] },
      // The only event between an agent's own model requests, and the only way a warning
      // reaches a long autonomous run before the user sends a message.
      { event: 'PostToolBatch', agents: ['claude'] },
      { event: 'Stop', agents: ['claude'] },
      { event: 'SubagentStop', agents: ['claude'] },
    ],
    file: 'context-warning.py',
    timeout: 10,
  },
  'subagent-model-policy': {
    events: [{ event: 'PreToolUse', matcher: 'Task|Agent' }],
    file: 'subagent-model-policy.py',
    timeout: 10,
    agents: ['claude'],
  },
  'away-mode': {
    events: [{ event: 'UserPromptSubmit' }, { event: 'PostToolUse', matcher: 'Skill|CronCreate' }],
    file: 'away-mode.py',
    timeout: 10,
    agents: ['claude'],
  },
  'background-commands': {
    events: [{ event: 'PreToolUse', matcher: 'Bash' }],
    file: 'background-commands.py',
    timeout: 10,
    agents: ['claude'],
  },
  'builder-idle-check': {
    events: [{ event: 'Stop' }],
    file: 'builder-idle-check.py',
    timeout: 10,
    agents: ['claude'],
  },
  'human-wait-check': {
    events: [{ event: 'Stop' }],
    file: 'human-wait-check.py',
    timeout: 10,
    agents: ['claude'],
    libraries: ['builder-idle-check.py'],
  },
  'git-safety': {
    events: [{ event: 'PreToolUse', matcher: 'Bash' }],
    file: 'git-safety.py',
    timeout: 10,
    agents: ['claude'],
  },
};

/**
 * Hook names a config may still list after the hook was renamed (the new name) or moved out of the
 * package (`null`: the Ethlete Studio Claude plugin ships the design hooks now).
 */
export const MOVED_HOOKS: Record<string, string | null> = {
  'background-design-commands': 'background-commands',
  'design-live-check': null,
};

/** Drops the hooks whose event the agent does not have, so neither script nor entry is emitted. */
export const hooksForAgent = (options: { hooks: string[]; agent: string }) =>
  options.hooks.filter((name) => {
    const agents = KNOWN_HOOKS[name]?.agents ?? [];

    return agents.length === 0 || agents.includes(options.agent);
  });

/** The registrations of one hook that the given agent has the event for. */
export const eventsForAgent = (options: { hook: string; agent: string }) =>
  (KNOWN_HOOKS[options.hook]?.events ?? []).filter(
    (registration) => (registration.agents ?? []).length === 0 || registration.agents?.includes(options.agent),
  );

export const assertKnownHooks = (hooks: string[]) => {
  const unknown = hooks.filter((name) => !Object.prototype.hasOwnProperty.call(KNOWN_HOOKS, name));

  if (unknown.length > 0) {
    throw new Error(`Unknown hook(s): ${unknown.join(', ')}. Known hooks: ${Object.keys(KNOWN_HOOKS).join(', ')}.`);
  }
};

/** Placed after the shebang so the file stays runnable. */
const withBanner = (raw: string, runner?: string) => {
  const lines = raw.split('\n');

  if (lines[0]?.startsWith('#!')) return [lines[0], shellBanner(runner), ...lines.slice(1)].join('\n');

  return `${shellBanner(runner)}\n${raw}`;
};

type HookCommand = { type?: string; command?: string; timeout?: number };
type HookGroup = { matcher?: string; hooks?: HookCommand[] };
type HookSettings = Record<string, unknown> & { hooks?: Record<string, HookGroup[]> };

/**
 * Rewrites the generated entries declaratively: entries whose command points into the agent's
 * `hooks/ethlete/` directory are updated in place, removed when the hook is disabled, and appended
 * when new. Event and entry order of everything else in the file is untouched.
 */
export const mergeHookSettings = (options: {
  agent: string;
  existing: string;
  hooks: string[];
  hooksDir: string;
  commandFor: (file: string) => string;
}) => {
  const { agent, existing, hooks, hooksDir, commandFor } = options;
  const settings = JSON.parse(existing.trim() || '{}') as HookSettings;
  const events = { ...(settings.hooks ?? {}) };

  const desired: Record<string, Map<string, HookGroup>> = {};

  for (const name of hooks) {
    const definition = KNOWN_HOOKS[name];

    if (!definition) continue;

    for (const registration of eventsForAgent({ hook: name, agent })) {
      const command = commandFor(definition.file);

      (desired[registration.event] ??= new Map()).set(command, {
        ...(registration.matcher ? { matcher: registration.matcher } : {}),
        hooks: [{ type: 'command', command, timeout: definition.timeout }],
      });
    }
  }

  const isManaged = (hook: HookCommand) => (hook.command ?? '').includes(`${hooksDir}/`);

  for (const [event, groups] of Object.entries(events)) {
    const wanted = desired[event] ?? new Map<string, HookGroup>();
    const kept: HookGroup[] = [];

    for (const group of groups) {
      const all = group.hooks ?? [];
      const managed = all.filter(isManaged);

      if (managed.length === 0) {
        kept.push(group);
        continue;
      }

      const rest = all.filter((hook) => !isManaged(hook));

      if (rest.length > 0) kept.push({ ...group, hooks: rest });

      const command = managed[0]?.command ?? '';
      const replacement = wanted.get(command);

      if (replacement && rest.length === 0) {
        kept.push(replacement);
        wanted.delete(command);
      }
    }

    kept.push(...wanted.values());
    delete desired[event];

    if (kept.length > 0) events[event] = kept;
    else delete events[event];
  }

  for (const [event, wanted] of Object.entries(desired)) {
    if (wanted.size > 0) events[event] = [...wanted.values()];
  }

  if (Object.keys(events).length > 0) settings.hooks = events;
  else delete settings.hooks;

  return `${JSON.stringify(settings, null, 2)}\n`;
};

export const emitHookScripts = (options: { hooks: string[]; hooksDir: string; runner?: string }): EmittedFile[] => {
  const { hooks, hooksDir, runner } = options;

  const files = new Set(
    hooks.flatMap((name) => {
      const definition = KNOWN_HOOKS[name];

      return definition ? [definition.file, ...(definition.libraries ?? [])] : [];
    }),
  );

  return [...files].map((file) => ({
    path: `${hooksDir}/${file}`,
    contents: withBanner(readFileSync(join(resolveContentRoot(), 'hooks', file), 'utf8'), runner),
  }));
};

/** Only planned when the parsed content actually changes; an unparseable file is left alone. */
export const emitHookSettings = (options: {
  agent: string;
  path: string;
  existing: string;
  hooks: string[];
  hooksDir: string;
  commandFor: (file: string) => string;
  createWhenEmpty: boolean;
  mergeExtra?: (merged: string) => string;
}): EmittedFile[] => {
  const { agent, path, existing, hooks, hooksDir, commandFor, createWhenEmpty, mergeExtra } = options;

  if (existing.trim().length === 0 && hooks.length === 0 && !createWhenEmpty) return [];

  try {
    const hookMerged = mergeHookSettings({ agent, existing, hooks, hooksDir, commandFor });
    const merged = mergeExtra ? mergeExtra(hookMerged) : hookMerged;

    if (JSON.stringify(JSON.parse(existing.trim() || '{}')) === JSON.stringify(JSON.parse(merged))) return [];

    return [{ path, contents: merged }];
  } catch {
    return [];
  }
};
