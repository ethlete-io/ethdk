import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { CONFIG_FILE_NAME } from './config';
import { sync } from './sync';

const hookPath = resolve(__dirname, '../../content/hooks/background-commands.py');

type HookOutput = {
  hookSpecificOutput: {
    permissionDecision: string;
    permissionDecisionReason: string;
    updatedInput?: Record<string, unknown>;
  };
};

const runHook = (options: {
  command: string;
  background?: boolean;
  toolName?: string;
  agentId?: string;
  localConfig?: Record<string, unknown>;
}) => {
  const { command, background, toolName = 'Bash', localConfig, agentId } = options;
  const root = mkdtempSync(join(tmpdir(), 'agent-rules-background-'));

  if (localConfig) {
    writeFileSync(join(root, 'ethlete-agents.config.local.json'), JSON.stringify(localConfig), 'utf8');
  }

  const output = execFileSync('python3', [hookPath, '--agent', 'claude'], {
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    input: JSON.stringify({
      cwd: root,
      hook_event_name: 'PreToolUse',
      tool_name: toolName,
      ...(agentId === undefined ? {} : { agent_id: agentId }),
      tool_input: { command, ...(background === undefined ? {} : { run_in_background: background }) },
    }),
  });

  return output.trim() ? (JSON.parse(output) as HookOutput) : null;
};

const decisionOf = (options: Parameters<typeof runHook>[0]) =>
  runHook(options)?.hookSpecificOutput.permissionDecision ?? null;

describe('background-commands', () => {
  it('stamps a sub-agent Bash command with its id and leaves the main session alone', () => {
    const stamped = runHook({ command: 'yarn test', agentId: 'a1b2c3' });

    expect(stamped?.hookSpecificOutput.updatedInput?.['command']).toBe('export ET_AGENT_ID=a1b2c3; yarn test');
    expect(stamped?.hookSpecificOutput.permissionDecision).toBeUndefined();
    expect(runHook({ command: 'yarn test' })).toBeNull();
  });

  it('stamps a sub-agent wait loop and backgrounds it in a single rewrite', () => {
    const result = runHook({ command: 'until test -f x; do sleep 1; done', agentId: 'a1b2c3' });

    expect(result?.hookSpecificOutput.updatedInput).toEqual({
      command: 'export ET_AGENT_ID=a1b2c3; until test -f x; do sleep 1; done',
      run_in_background: true,
    });
  });

  it('leaves the long design commands to the Studio plugin', () => {
    expect(decisionOf({ command: 'yarn design check' })).toBeNull();
  });

  it.each([
    ['an until loop', 'until grep -q "Ready in" dev.log; do sleep 0.5; done'],
    [
      'a multi-line until loop',
      'until [ "$(gh run view 1 --json status -q .status)" = "completed" ]\ndo\n  sleep 60\ndone; echo ok',
    ],
    ['a while loop', 'while ! curl -sf localhost:4400 >/dev/null; do sleep 1; done'],
    ['a while true loop', 'cd /repo && while true; do gh run list --limit 1; /usr/bin/sleep 30; done'],
  ])('moves %s that sleeps into the background', (_name, command) => {
    const result = runHook({ command });

    expect(result?.hookSpecificOutput.permissionDecision).toBe('allow');
    expect(result?.hookSpecificOutput.updatedInput?.['run_in_background']).toBe(true);
    expect(result?.hookSpecificOutput.updatedInput?.['command']).toBe(command);
    expect(result?.hookSpecificOutput.permissionDecisionReason).toContain('completion notice');
  });

  it.each([
    ['a loop already in the background', { command: 'until test -f x; do sleep 1; done', background: true }],
    ['a loop without sleep', { command: 'while read -r line; do echo "$line"; done < file.txt' }],
    ['a for loop that sleeps', { command: 'for i in 1 2 3; do curl -s localhost; sleep 1; done' }],
    ['a sleep after a finished loop', { command: 'while read -r l; do echo "$l"; done < f; sleep 1' }],
    ['a loop inside quoted text', { command: 'git commit -m "until x; do sleep 1; done"' }],
    ['a plain sleep', { command: 'sleep 2 && echo done' }],
  ])('leaves %s alone', (_name, options) => {
    expect(decisionOf(options)).toBeNull();
  });

  it('ignores tools other than Bash', () => {
    expect(decisionOf({ command: 'until test -f x; do sleep 1; done', toolName: 'Write' })).toBeNull();
  });

  it('can be disabled per machine', () => {
    expect(
      decisionOf({
        command: 'until test -f x; do sleep 1; done',
        localConfig: { disableHooks: ['background-commands'] },
      }),
    ).toBeNull();
  });
});

describe('the moved design hooks', () => {
  it('sync a config that still lists them to background-commands and removes the old scripts', () => {
    const root = mkdtempSync(join(tmpdir(), 'agent-rules-moved-hooks-'));

    mkdirSync(join(root, '.claude/hooks/ethlete'), { recursive: true });
    mkdirSync(join(root, '.ethlete/design'), { recursive: true });
    writeFileSync(join(root, '.ethlete/design/config.json'), '{}');
    writeFileSync(
      join(root, CONFIG_FILE_NAME),
      JSON.stringify({ targets: ['claude'], hooks: ['background-design-commands', 'design-live-check'] }),
    );
    writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: {} }));
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    sync({ root });

    const settings = readFileSync(join(root, '.claude/settings.json'), 'utf8');

    expect(settings).toContain('background-commands.py');
    expect(settings).not.toContain('design-live-check');
    expect(settings).not.toContain('background-design-commands');
    expect(existsSync(join(root, '.claude/hooks/ethlete/background-commands.py'))).toBe(true);
    vi.restoreAllMocks();
  });
});
