import { spawn, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { basename, join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BUILDER_RULE, SCRIPT, hasTmux, useAgentSessionsSpec, userBus } from './agent-sessions.fixtures';

describe('agent-sessions', () => {
  let dir: string;
  const { run, paneOf, fakeAgentPath, fakeClientTmux } = useAgentSessionsSpec((value) => {
    dir = value;
  });

  it.skipIf(!hasTmux)(
    'keeps the session alive for restart --process when the stored command is a run of itself',
    async () => {
      const agent = `claude-rerun-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const config = join(dir, 'claude');
      const started = join(dir, 'started.log');
      const fakeAgent = fakeAgentPath();
      writeFileSync(
        fakeAgent,
        `#!/bin/sh\nprintf '%s|%s|%s\\n' "$*" "$CLAUDE_CONFIG_DIR" "$ETHLETE_AGENT_ROLE" > ${started}; exec cat\n`,
        { mode: 0o755 },
      );
      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'read line']);
      spawnSync('tmux', [
        'set-option',
        '-t',
        `=${scoped}:`,
        '@ethlete_command',
        `CLAUDE_CODE_TMPDIR='${dir}/.cache/claude-tmp' ETHLETE_AGENT_ROLE=builder CLAUDE_CODE_SILENT_TURN_REMINDER=0 'node' '${SCRIPT}' 'run' '${agent}' '--role' 'builder' 'env' 'CLAUDE_CONFIG_DIR=${config}' '${fakeAgent}' '/handoff resume builder-night-queue;' 'exec'`,
      ]);

      try {
        run(['restart', agent, '--now', '--after', '0', '--process', 'resume'], undefined, {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
          HOME: dir,
        });

        await expect
          .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
          .toMatch(
            new RegExp(`${BUILDER_RULE.slice(0, 20)}.* resume \\[typed by agent-sessions\\]\\|${config}\\|builder\\n$`),
          );
        expect(spawnSync('tmux', ['has-session', '-t', `=${scoped}`]).status).toBe(0);
        expect(
          spawnSync('tmux', ['show-options', '-v', '-t', `=${scoped}:`, '@ethlete_command'], { encoding: 'utf8' })
            .stdout,
        ).not.toContain('agent-sessions.mjs');
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
        spawnSync('tmux', ['kill-session', '-t', `=mailbox-dispatch@${basename(dir)}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)('run inside the pane of its own session starts the agent in place', () => {
    const agent = `claude-inplace-${process.pid}`;
    const scoped = `${agent}@${basename(dir)}`;
    const started = join(dir, 'started.log');
    const { log, env } = fakeClientTmux();
    spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'cat']);
    try {
      const result = run(
        ['run', agent, 'sh', '-c', `echo "$ETHLETE_AGENT_ROLE" > ${started}`, '--role', 'builder'],
        undefined,
        {
          ...env,
          TMUX_PANE: paneOf(scoped),
          AGENT_MAILBOX_DISPATCH_SESSION: `dispatch-${process.pid}`,
        },
      );

      expect(result.status).toBe(0);
      expect(readFileSync(started, 'utf8')).toBe('builder\n');
      expect(existsSync(log)).toBe(false);
      expect(spawnSync('tmux', ['list-sessions', '-F', '#{session_name}'], { encoding: 'utf8' }).stdout).not.toContain(
        `${agent}-2@`,
      );
    } finally {
      spawnSync('tmux', ['kill-session', '-t', `=dispatch-${process.pid}`]);
      spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
    }
  });

  const inAgentScope = (() => {
    try {
      return /\/agent-[^/]*\.scope$/.test(readFileSync('/proc/self/cgroup', 'utf8').trim());
    } catch {
      return false;
    }
  })();

  const scopeFixture = () => {
    const agent = `claude-scope-${process.pid}`;
    const scoped = `${agent}@${basename(dir)}`;
    const preloaded = join(dir, 'preload.log');
    const { env } = fakeClientTmux();
    spawnSync('git', ['init', '-q'], { cwd: dir });
    mkdirSync(join(dir, 'tools/scripts'), { recursive: true });
    writeFileSync(
      join(dir, 'tools/scripts/own-scope-preload.mjs'),
      `import { appendFileSync } from 'node:fs'; appendFileSync(${JSON.stringify(preloaded)}, 'loaded\\n');`,
    );
    spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'cat']);
    const runAgent = (command: string, extraEnv: Record<string, string>) =>
      run(['run', agent, 'sh', '-c', command], undefined, {
        ...env,
        ...extraEnv,
        TMUX_PANE: paneOf(scoped),
        AGENT_MAILBOX_DISPATCH_SESSION: `dispatch-${process.pid}`,
      });
    const cleanup = () => {
      spawnSync('tmux', ['kill-session', '-t', `=dispatch-${process.pid}`]);
      spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
    };
    return { agent, env, preloaded, runAgent, cleanup };
  };

  it.skipIf(!hasTmux || process.platform !== 'linux' || inAgentScope)(
    'run starts the agent in its own scope that systemd-oomd avoids, with the own-scope preload',
    () => {
      const { preloaded, runAgent, cleanup } = scopeFixture();
      const bin = join(dir, 'bin');
      const argv = join(dir, 'systemd-run.argv');
      writeFileSync(join(bin, 'busctl'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
      writeFileSync(
        join(bin, 'systemd-run'),
        `#!/bin/sh\nprintf '%s\\n' "$@" > '${argv}'\nwhile [ "$1" != -- ]; do\n  case "$1" in --setenv=*) kv="\${1#--setenv=}"; export "\${kv%%=*}=\${kv#*=}";; esac\n  shift\ndone\nshift\nexec "$@"\n`,
        { mode: 0o755 },
      );
      try {
        const result = runAgent('node -e 0', {});

        expect(result.status).toBe(0);
        const words = readFileSync(argv, 'utf8').trim().split('\n');
        expect(words.slice(0, 4)).toEqual(['--user', '--scope', '--quiet', '--collect']);
        expect(words[4]).toMatch(new RegExp(`^--unit=agent-claude-scope-${process.pid}-[^/]+$`));
        expect(words.slice(5, 7)).toEqual(['-p', 'ManagedOOMPreference=avoid']);
        const memoryWords = ['MemoryHigh=50%', 'MemoryMax=60%', 'MemorySwapMax=2%', 'OOMPolicy=continue'];
        expect(words.slice(7, 15)).toEqual(memoryWords.flatMap((word) => ['-p', word]));
        expect(words.slice(-4)).toEqual(['--', 'sh', '-c', 'node -e 0']);
        expect(readFileSync(preloaded, 'utf8')).toBe('loaded\n');
      } finally {
        cleanup();
      }
    },
  );

  it.skipIf(!hasTmux || !process.env['AGENT_SESSIONS_REAL_SCOPE'] || inAgentScope)(
    'run starts the agent in a real systemd user scope (local only: AGENT_SESSIONS_REAL_SCOPE=1)',
    () => {
      const { preloaded, runAgent, cleanup } = scopeFixture();
      const started = join(dir, 'scope.log');
      try {
        const result = runAgent(
          `cg=$(cut -d: -f3 /proc/self/cgroup); echo "$cg" > ${started}; systemctl --user show -p ManagedOOMPreference --value "$(basename $cg)" >> ${started}; node -e 0`,
          userBus,
        );

        expect(result.status).toBe(0);
        const [cgroup, avoid] = readFileSync(started, 'utf8').split('\n');
        expect(cgroup).toMatch(new RegExp(`/agent-claude-scope-${process.pid}-[^/]+\\.scope$`));
        expect(avoid).toBe('avoid');
        expect(readFileSync(preloaded, 'utf8')).toBe('loaded\n');
      } finally {
        cleanup();
      }
    },
  );

  it('shows the caller CLAUDE_CONFIG_DIR in a dry run', () => {
    const result = run(['run', 'claude', 'claude', '--dry-run'], undefined, { HOME: dir, CLAUDE_CONFIG_DIR: '/mine' });

    expect(result.stdout).toContain("CLAUDE_CONFIG_DIR='/mine' ");
  });

  it.skipIf(!hasTmux)(
    'types the prompt when only the IDE context chip sits on the prompt line',
    async () => {
      const agent = `claude-chip-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const log = join(dir, 'pane.log');

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, `read line; echo "❯ [⧉ In merged.json]"; cat > ${log}`]);

      try {
        run(['restart', agent, '--now', '--after', '0', 'resume', 'slug'], undefined, {
          TMUX_PANE: paneOf(scoped),
          AGENT_RESTART_CLEAR_WAIT_MS: '3000',
        });

        await expect.poll(() => readFileSync(log, 'utf8'), { timeout: 5_000, interval: 250 }).toContain('resume slug');
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'saves the prompt and logs why when the prompt holds typed text after the clear',
    async () => {
      const agent = `claude-draft-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'read line; echo "❯ half a sentence"; cat']);

      try {
        run(['restart', agent, '--now', '--after', '0', 'resume', 'slug'], undefined, {
          TMUX_PANE: paneOf(scoped),
          AGENT_RESTART_CLEAR_WAIT_MS: '3000',
        });

        expect(readFileSync(join(dir, 'restart.log'), 'utf8')).toMatch(/waits, draft: half a sentence/);
        expect(readFileSync(join(dir, `restart.prompt.${scoped}.txt`), 'utf8')).toBe(
          'resume slug [typed by agent-sessions]\n',
        );
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  const panelPane = (
    log: string,
    focusedFixture = 'claude-pane-agent-panel.txt',
    unfocusedFixture: string | null = null,
  ) => {
    const fixture = join(__dirname, 'fixtures', focusedFixture);
    const unfocused = unfocusedFixture ? join(__dirname, 'fixtures', unfocusedFixture) : null;
    const program = join(dir, 'pane.js');

    writeFileSync(
      program,
      `const fs = require('fs');
const pane = fs.readFileSync(${JSON.stringify(fixture)}, 'utf8');
const left = ${JSON.stringify(unfocused)} ? fs.readFileSync(${JSON.stringify(unfocused)}, 'utf8') : pane.replace('❯ ⏺', '  ⏺');
let focused = true;
const draw = () => process.stdout.write('\\x1b[2J\\x1b[H' + (focused ? pane : left));
draw();
process.stdin.setRawMode(true);
process.stdin.on('data', (data) => {
  fs.appendFileSync(${JSON.stringify(log)}, data);
  if (focused && data.includes('\\x1b[A')) { focused = false; draw(); }
});`,
    );
    return `node ${program}`;
  };

  it.skipIf(!hasTmux)(
    'leaves the agent panel before it types the clear command into a captured pane',
    async () => {
      const agent = `claude-panel-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const log = join(dir, 'pane.log');
      writeFileSync(log, '');

      spawnSync('tmux', ['new-session', '-d', '-x', '120', '-y', '30', '-s', scoped, panelPane(log)]);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', 'claude']);

      try {
        run(['restart', agent, '--now', '--after', '1', 'resume', 'slug'], undefined, {
          TMUX_PANE: paneOf(scoped),
          AGENT_RESTART_EXIT_WAIT_MS: '1000',
        });

        const typed = readFileSync(log, 'utf8');
        expect(['\x1b[A', '\x1bOA'].some((up) => typed.startsWith(`${up}\x15/clear\r`))).toBe(true);
        expect(readFileSync(join(dir, 'restart.log'), 'utf8')).toContain('shows background work');
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'leaves a focused footer pill of a captured pane before it types the clear command',
    async () => {
      const agent = `claude-pill-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const log = join(dir, 'pane.log');
      writeFileSync(log, '');

      spawnSync('tmux', [
        'new-session',
        '-d',
        '-x',
        '120',
        '-y',
        '30',
        '-s',
        scoped,
        panelPane(log, 'claude-pane-footer-pill-focused.txt', 'claude-pane-footer-pill-unfocused.txt'),
      ]);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', 'claude']);

      try {
        run(['restart', agent, '--now', '--after', '1', 'resume', 'slug'], undefined, {
          TMUX_PANE: paneOf(scoped),
          AGENT_RESTART_EXIT_WAIT_MS: '1000',
        });

        const typed = readFileSync(log, 'utf8');
        expect(['\x1b[A', '\x1bOA'].some((up) => typed.startsWith(`${up}\x15/clear\r`))).toBe(true);
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'treats a pane that waits for background agents as busy',
    () => {
      const agent = `claude-waiting-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'echo "Waiting for 2 background agents"; cat']);
      for (let tries = 0; tries < 100; tries++) {
        const pane = spawnSync('tmux', ['capture-pane', '-p', '-t', `=${scoped}:`], { encoding: 'utf8' }).stdout;
        if (pane.includes('Waiting for 2')) break;
        spawnSync('sleep', ['0.05']);
      }

      try {
        const result = run(['restart', agent, '--now', '--after', '0', 'resume'], undefined, {
          TMUX_PANE: paneOf(scoped),
          AGENT_RESTART_WAIT_MS: '2000',
        });

        expect(result.status).toBe(1);
        expect(readFileSync(join(dir, 'restart.log'), 'utf8')).toMatch(/waits, busy: Waiting for 2 background agents/);
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  const restartOverFixture = (name: string, fixture: string) => {
    const agent = `claude-${name}-${process.pid}`;
    const scoped = `${agent}@${basename(dir)}`;

    const fakeAgent = fakeAgentPath();
    writeFileSync(fakeAgent, '#!/bin/sh\nexec cat\n', { mode: 0o755 });

    spawnSync('tmux', ['new-session', '-d', '-s', scoped, `cat ${join(__dirname, 'fixtures', fixture)}; cat`]);
    spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', fakeAgent]);
    const end = Date.now() + 5000;
    while (
      !spawnSync('tmux', ['capture-pane', '-p', '-t', `=${scoped}:`], { encoding: 'utf8' }).stdout.includes('─') &&
      Date.now() < end
    )
      spawnSync('sleep', ['0.05']);

    try {
      const result = run(['restart', agent, '--now', '--after', '0', 'resume'], undefined, {
        TMUX_PANE: paneOf(scoped),
        AGENT_RESTART_WAIT_MS: '6000',
        AGENT_RESTART_CLEAR_WAIT_MS: '1000',
      });
      const logFile = join(dir, 'restart.log');
      const log = existsSync(logFile) ? readFileSync(logFile, 'utf8') : '';
      return { result, log };
    } finally {
      spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
    }
  };

  it.skipIf(!hasTmux)(
    'treats a captured pane with a spinner line above the input box as busy',
    () => {
      const { result, log } = restartOverFixture('real-busy', 'claude-pane-busy.txt');

      expect(result.status).toBe(1);
      expect(log).toMatch(/waits, busy: ✻ Waiting for 1 background agent to finish/);
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'treats a captured idle pane with a "Waiting for" transcript line as idle',
    () => {
      const { log } = restartOverFixture('real-idle', 'claude-pane-idle-waiting-text.txt');

      expect(log).not.toMatch(/busy:/);
      expect(log).not.toMatch(/gave up after/);
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'treats a captured idle pane with a "Waiting for" background agent row as idle',
    () => {
      const { log } = restartOverFixture('real-agent-panel', 'claude-pane-idle-agent-panel-waiting.txt');

      expect(log).not.toMatch(/busy:/);
      expect(log).not.toMatch(/gave up after/);
    },
    30_000,
  );

  const paneOver = (name: string, fixture: string) => {
    const agent = `claude-${name}-${process.pid}`;
    const scoped = `${agent}@${basename(dir)}`;

    spawnSync('tmux', [
      'new-session',
      '-d',
      '-s',
      scoped,
      '-x',
      '120',
      '-y',
      '40',
      `cat ${join(__dirname, 'fixtures', fixture)}; cat`,
    ]);
    const end = Date.now() + 5000;
    while (
      !spawnSync('tmux', ['capture-pane', '-p', '-t', `=${scoped}:`], { encoding: 'utf8' }).stdout.includes('─') &&
      Date.now() < end
    )
      spawnSync('sleep', ['0.05']);

    try {
      return run(['pane', agent]);
    } finally {
      spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
    }
  };

  // Captured with `capture-pane -e`: Claude Code draws its own suggestion after ❯ dim (SGR 2, grey), typed text in
  // the default colour (white).
  it.skipIf(!hasTmux)(
    'pane tells a typed draft, a CLI suggestion and a busy session apart',
    () => {
      expect(paneOver('pane-draft', 'claude-pane-typed-draft.txt').stdout).toBe('draft: typed draft text\n');
      expect(paneOver('pane-suggestion', 'claude-pane-idle-suggestion.txt').stdout).toBe(
        'empty; CLI suggestion, not typed: run the e2e suite again\n',
      );
      expect(paneOver('pane-busy', 'claude-pane-busy.txt').stdout).toMatch(
        /^busy: ✻ Waiting for 1 background agent to finish/,
      );
      expect(paneOver('pane-idle', 'claude-pane-idle-agent-panel-waiting.txt').stdout).toBe('empty\n');
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'tells the caller and each --notify agent when a draft blocks the restart and when it gives up',
    () => {
      const agent = `claude-notice-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'echo "❯ half a sentence"; cat']);

      try {
        const result = run(['restart', agent, '--now', '--after', '0', '--notify', 'grill', 'resume'], undefined, {
          TMUX_PANE: paneOf(scoped),
          AGENT_RESTART_WAIT_MS: '5000',
          AGENT_RESTART_DRAFT_NOTICE_MS: '1000',
        });

        expect(result.status).toBe(1);
        const notices = readFileSync(join(dir, 'mailbox.jsonl'), 'utf8')
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line) as { to: string; message: string });
        expect(notices.map(({ to, message }) => `${to}: ${message.replace(/waits \d+s/, 'waits Ns')}`)).toEqual([
          `${agent}: restart of ${scoped} waits Ns, draft: half a sentence`,
          `grill: restart of ${scoped} waits Ns, draft: half a sentence`,
          `${agent}: restart of ${scoped} gave up after 5s, reason in restart.log`,
          `grill: restart of ${scoped} gave up after 5s, reason in restart.log`,
        ]);
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)('refuses to restart a session the caller does not run in', () => {
    const target = `claude-target-${process.pid}`;
    const caller = `claude-caller-${process.pid}`;
    const scopedTarget = `${target}@${basename(dir)}`;
    const scopedCaller = `${caller}@${basename(dir)}`;

    spawnSync('tmux', ['new-session', '-d', '-s', scopedTarget, 'cat']);
    spawnSync('tmux', ['new-session', '-d', '-s', scopedCaller, 'cat']);

    try {
      const result = run(['restart', target, '--after', '1', 'resume'], undefined, { TMUX_PANE: paneOf(scopedCaller) });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`You run in ${scopedCaller}, so pass ${caller}`);
    } finally {
      spawnSync('tmux', ['kill-session', '-t', `=${scopedTarget}`]);
      spawnSync('tmux', ['kill-session', '-t', `=${scopedCaller}`]);
    }
  });

  it.skipIf(!hasTmux)('restarts the paired builder session and logs who restarted whom', () => {
    const builder = `claude-builder-${process.pid}`;
    const doc = `claude-doc-${process.pid}`;
    const scopedBuilder = `${builder}@${basename(dir)}`;
    const scopedDoc = `${doc}@${basename(dir)}`;

    spawnSync('tmux', ['new-session', '-d', '-s', scopedBuilder, 'cat']);
    spawnSync('tmux', ['new-session', '-d', '-s', scopedDoc, 'cat']);
    spawnSync('tmux', ['set-option', '-t', `=${scopedBuilder}:`, '@ethlete_role', 'builder']);

    try {
      const result = run(['restart', builder, '--after', '30', 'resume'], undefined, { TMUX_PANE: paneOf(scopedDoc) });

      expect(result.status).toBe(0);
      expect(result.stdout).toContain('Restarting');
      expect(readFileSync(join(dir, 'restart.log'), 'utf8')).toContain(
        `peer restart: ${scopedDoc} restarted ${scopedBuilder}`,
      );
    } finally {
      spawnSync('tmux', ['kill-session', '-t', `=${scopedBuilder}`]);
      spawnSync('tmux', ['kill-session', '-t', `=${scopedDoc}`]);
    }
  });

  it('fails restart when no tmux session exists for the agent', () => {
    const result = run(['restart', `nobody-${process.pid}`, 'resume']);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('No tmux session');
  });

  it('prints a shell function for each agent that falls back to the plain command', () => {
    const output = run(['shell-init', 'codex', 'gemini']).stdout;

    expect(output).toContain('codex() {');
    expect(output).toContain('gemini() {');
    expect(output).toContain('command gemini "$@"');
    expect(spawnSync('bash', ['-n'], { input: output }).status).toBe(0);
  });

  it.each(['.agents/skills', '.claude/skills'])('finds the script under %s in the shell functions', (skillsDir) => {
    const repo = join(dir, `repo-${skillsDir.replace(/\W/g, '')}`);
    const script = join(repo, skillsDir, 'ethlete-agent-sessions/agent-sessions.mjs');
    mkdirSync(join(repo, skillsDir, 'ethlete-agent-sessions'), { recursive: true });
    writeFileSync(script, '');
    spawnSync('git', ['init', '-q'], { cwd: repo });
    const functions = run(['shell-init', 'claude']).stdout;

    const located = spawnSync('bash', ['-c', `${functions}\n_ethlete_agent_sessions_script`], {
      cwd: repo,
      encoding: 'utf8',
    });

    expect(located.stdout.trim()).toBe(realpathSync(script));
  });

  it('replaces a block written under the old agent-mailbox marker', () => {
    const file = join(dir, 'rc');
    writeFileSync(file, 'export A=1\n# >>> ethlete agent-mailbox >>>\nold() {}\n# <<< ethlete agent-mailbox <<<\n');

    run(['shell-install', 'claude', '--file', file]);

    const installed = readFileSync(file, 'utf8');
    expect(installed).not.toContain('agent-mailbox >>>');
    expect(installed).not.toContain('old() {}');
    expect(installed.match(/>>> ethlete agent-sessions/g)).toHaveLength(1);
  });

  it('writes the shell functions once, replaces them on a second run and removes them', () => {
    const rc = join(dir, 'rc');
    writeFileSync(rc, 'export A=1\n');

    run(['shell-install', 'codex', '--file', rc]);
    run(['shell-install', 'codex', 'gemini', '--file', rc]);

    const installed = readFileSync(rc, 'utf8');

    expect(installed).toContain('export A=1');
    expect(installed.match(/>>> ethlete agent-sessions/g)).toHaveLength(1);
    expect(installed).toContain('gemini() {');

    run(['shell-install', '--remove', '--file', rc]);

    expect(readFileSync(rc, 'utf8')).toBe('export A=1\n');
  });
});

describe('agent-sessions stop-own', () => {
  const started: number[] = [];
  let checkout: string;

  const isRunning = (pid: number) => {
    try {
      process.kill(pid, 0);
      return !readFileSync(`/proc/${pid}/stat`, 'utf8').includes(') Z');
    } catch {
      return false;
    }
  };

  const deadPid = () => {
    const child = spawnSync('true');
    return child.pid ?? 0;
  };

  const sh = (script: string, env: Record<string, string>, cwd: string) => {
    const childEnv = { ...process.env, ...env };
    if (!env['CLAUDE_PID']) delete childEnv['CLAUDE_PID'];
    if (!env['ET_AGENT_ID']) delete childEnv['ET_AGENT_ID'];
    const result = spawnSync('sh', ['-c', script], {
      cwd,
      env: childEnv,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const pids = result.stdout.trim().split(' ').filter(Boolean).map(Number);
    started.push(...pids);
    return pids;
  };

  const sleeper = (env: Record<string, string>, cwd: string) =>
    sh('sleep 300 >/dev/null 2>&1 & echo $!', env, cwd)[0] ?? 0;

  const standIn = (cwd: string) => {
    const file = join(checkout, 'standin.pids');
    const child = spawn('sh', ['-c', `CLAUDE_PID=$$ sleep 300 & echo $$ $! > ${file}; wait`], {
      cwd,
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'CLAUDE_PID')),
      stdio: 'ignore',
      detached: true,
    });
    child.unref();
    spawnSync('sleep', ['0.3']);
    const [claude = 0, attached = 0] = readFileSync(file, 'utf8').trim().split(' ').map(Number);
    started.push(claude, attached);
    return [claude, attached] as const;
  };

  const stopOwn = (callerPid: string, flags: string[] = [], agentId?: string) =>
    spawnSync('node', [SCRIPT, 'stop-own', ...flags], {
      cwd: checkout,
      env: { ...process.env, CLAUDE_PID: callerPid, ET_AGENT_ID: agentId ?? '' },
      encoding: 'utf8',
    });

  const settle = () => spawnSync('sleep', ['0.3']);

  beforeEach(() => {
    checkout = realpathSync(mkdtempSync(join(tmpdir(), 'et-stop-own-')));
  });

  afterEach(() => {
    started.splice(0).forEach((pid) => {
      if (isRunning(pid)) process.kill(pid, 'SIGKILL');
    });
    rmSync(checkout, { recursive: true, force: true });
  });

  it('stops reparented processes of the caller and of a dead session, and leaves the rest', () => {
    const [claude, attached] = standIn(checkout);
    const live = sleeper({}, checkout);
    const orphan = sleeper({ CLAUDE_PID: String(deadPid()) }, checkout);
    const own = sleeper({ CLAUDE_PID: String(claude) }, checkout);
    const unmarked = sleeper({}, checkout);
    const otherSession = sleeper({ CLAUDE_PID: String(live) }, checkout);
    const elsewhere = sleeper({ CLAUDE_PID: String(deadPid()) }, tmpdir());
    settle();

    const result = stopOwn(String(claude));

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`${orphan} orphan`);
    expect(result.stdout).toContain(`${own} own`);
    settle();
    expect(isRunning(orphan)).toBe(false);
    expect(isRunning(own)).toBe(false);
    expect(isRunning(attached)).toBe(true);
    expect(isRunning(claude)).toBe(true);
    expect(isRunning(unmarked)).toBe(true);
    expect(isRunning(otherSession)).toBe(true);
    expect(isRunning(elsewhere)).toBe(true);
    expect(isRunning(live)).toBe(true);
  });

  it('stops only the calling subagent runs, never a sibling or the main session', () => {
    const [claude] = standIn(checkout);
    const session = String(claude);
    const mineA = sleeper({ CLAUDE_PID: session, ET_AGENT_ID: 'agent-a' }, checkout);
    const siblingB = sleeper({ CLAUDE_PID: session, ET_AGENT_ID: 'agent-b' }, checkout);
    const main = sleeper({ CLAUDE_PID: session }, checkout);
    settle();

    const asAgentA = stopOwn(session, [], 'agent-a');
    settle();

    expect(asAgentA.stdout).toContain(`${mineA} own`);
    expect(isRunning(mineA)).toBe(false);
    expect(isRunning(siblingB)).toBe(true);
    expect(isRunning(main)).toBe(true);

    stopOwn(session);
    settle();

    expect(isRunning(main)).toBe(false);
    expect(isRunning(siblingB)).toBe(true);
  });

  it.skipIf(!hasTmux)('leaves a process in a Studio tmux session the caller did not start', () => {
    const [claude] = standIn(checkout);
    const name = `studio-v3-bite-${Math.random().toString(36).slice(2, 8)}`;
    const file = join(checkout, 'studio.pid');
    spawnSync('tmux', [
      'new-session',
      '-d',
      '-s',
      name,
      '-c',
      checkout,
      '-e',
      `CLAUDE_PID=${claude}`,
      `sh -c 'sleep 300 & echo $! > ${file}; wait'`,
    ]);
    settle();
    const studio = Number(readFileSync(file, 'utf8').trim());
    started.push(studio);

    const result = stopOwn(String(claude));
    settle();

    const survived = isRunning(studio);
    spawnSync('tmux', ['kill-session', '-t', name]);
    expect(result.stdout).not.toContain(`${studio} `);
    expect(survived).toBe(true);
  });

  it('lists without signalling on --dry-run', () => {
    const orphan = sleeper({ CLAUDE_PID: String(deadPid()) }, checkout);
    settle();

    const result = stopOwn(String(process.pid), ['--dry-run']);

    expect(result.stdout).toContain(`${orphan} orphan`);
    expect(isRunning(orphan)).toBe(true);
  });
});
