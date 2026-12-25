import { spawn, spawnSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'fs';
import { basename, dirname, join } from 'path';
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { BUILDER_RULE, DENIED_TOOLS, SCRIPT, hasTmux, isAlive, useAgentSessionsSpec } from './agent-sessions.fixtures';

describe('agent-sessions', () => {
  let dir: string;
  const { run, paneOf, fakeAgentPath, fakeClaude } = useAgentSessionsSpec((value) => {
    dir = value;
  });

  it.skipIf(!hasTmux)(
    'types the clear command and the prompt into the session for restart',
    async () => {
      const agent = `claude-restart-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const log = join(dir, 'pane.log');

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, `cat > ${log}`]);

      try {
        expect(
          run(['restart', agent, '--after', '1', 'resume', 'slug'], undefined, { TMUX_PANE: paneOf(scoped) }).stdout,
        ).toContain('Restarting');

        await expect
          .poll(() => readFileSync(log, 'utf8'), { timeout: 20_000, interval: 250 })
          .toMatch(/\/clear\s+resume slug/);
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux).each([
    ['restart', []],
    ['restart --process', ['--process']],
  ])(
    'starts the dispatcher for %s when none runs',
    (_name, flags) => {
      const agent = `claude-dispatch-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const dispatchSession = `mailbox-dispatch-restart-${process.pid}`;
      const fakeAgent = fakeAgentPath();
      writeFileSync(fakeAgent, '#!/bin/sh\nexec cat\n', { mode: 0o755 });

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'cat']);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', fakeAgent]);

      try {
        run(['restart', agent, '--now', '--after', '0', ...flags, 'resume'], undefined, {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
          AGENT_MAILBOX_DISPATCH_SESSION: dispatchSession,
        });

        expect(spawnSync('tmux', ['has-session', '-t', `=${dispatchSession}`]).status).toBe(0);
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
        spawnSync('tmux', ['kill-session', '-t', `=${dispatchSession}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)('ends a restart that still waits before the directory of the case is removed', () => {
    const agent = `claude-left-${process.pid}`;
    const scoped = `${agent}@${basename(dir)}`;

    spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'cat > /dev/null']);
    run(['restart', agent, '--after', '60', 'resume'], undefined, { TMUX_PANE: paneOf(scoped) });

    const { pid } = JSON.parse(readFileSync(join(dir, `restart.lock.${scoped}`), 'utf8'));

    expect(isAlive(pid)).toBe(true);

    onTestFinished(() => {
      const left = isAlive(pid);

      spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      if (left) process.kill(pid);
      expect(left).toBe(false);
    });
  });

  it.skipIf(!hasTmux)('refuses a second restart while one of the same session is pending', () => {
    const agent = `claude-twice-${process.pid}`;
    const scoped = `${agent}@${basename(dir)}`;

    spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'cat > /dev/null']);

    try {
      const env = { TMUX_PANE: paneOf(scoped) };

      expect(run(['restart', agent, '--after', '60', 'resume', 'one'], undefined, env).status).toBe(0);

      const second = run(['restart', agent, '--after', '60', 'resume', 'two'], undefined, env);

      expect(second.status).toBe(1);
      expect(second.stderr).toContain(`a restart of ${scoped} is already pending`);
    } finally {
      spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
    }
  });

  it.skipIf(!hasTmux)(
    'holds the restart marker until the resumed session took its first turn',
    async () => {
      const agent = `claude-marker-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const log = join(dir, 'pane.log');
      const lock = join(dir, `restart.lock.${scoped}`);

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, `cat > ${log}`]);

      const restart = spawn('node', [SCRIPT, 'restart', agent, '--now', '--after', '0', 'resume', 'slug'], {
        cwd: dir,
        env: {
          ...process.env,
          TMUX_PANE: paneOf(scoped),
          AGENT_MAILBOX: join(dir, 'mailbox.jsonl'),
          CLAUDE_CONFIG_DIR: join(dir, 'claude'),
          AGENT_RESTART_RESUME_WAIT_MS: '4000',
        },
      });

      try {
        await expect.poll(() => readFileSync(log, 'utf8'), { timeout: 15_000, interval: 250 }).toContain('resume slug');

        expect(existsSync(lock)).toBe(true);

        spawnSync('tmux', ['send-keys', '-t', `=${scoped}:`, '-l', 'esc to interrupt']);

        await expect.poll(() => existsSync(lock), { timeout: 3_000, interval: 250 }).toBe(false);
      } finally {
        restart.kill();
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'types the prompt once a turn that a message starts right after the clear has ended',
    async () => {
      const agent = `claude-busy-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const log = join(dir, 'pane.log');

      spawnSync('tmux', [
        'new-session',
        '-d',
        '-s',
        scoped,
        `read line; echo "esc to interrupt"; sleep 3; clear; cat > ${log}`,
      ]);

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

  describe.skipIf(!hasTmux)('restart with a question to the human', () => {
    const transcript = readFileSync(join(__dirname, 'fixtures/restart-transcript.jsonl'), 'utf8');
    const question = '**Q1** - **Order**: findings or status rows first?';
    let agent: string;
    let scoped: string;

    const restartWith = (
      lines: string,
      openForHuman: string,
      heading = 'Open for the human',
      flags: string[] = [],
      waitMs = '1000',
    ) => {
      const sessions = join(dir, 'claude/sessions');
      const project = join(dir, 'claude/projects/-tmp-repo');
      const handoffs = join(dir, '.claude/handoffs');
      [sessions, project, handoffs].forEach((path) => mkdirSync(path, { recursive: true }));
      writeFileSync(
        join(sessions, `${process.pid}.json`),
        JSON.stringify({ pid: process.pid, sessionId: 'fixture-session', tmux: `${scoped}:@1.%1`, updatedAt: 1 }),
      );
      writeFileSync(join(project, 'fixture-session.jsonl'), lines);
      writeFileSync(
        join(handoffs, 'doc-agent-a.md'),
        `# Handoff\n\n## ${heading}\n\n${openForHuman}\n\n## Next\n\nGo on.\n`,
      );
      return run(['restart', agent, '--after', '0', ...flags, '/handoff', 'resume', 'doc-agent-a'], undefined, {
        TMUX_PANE: paneOf(scoped),
        AGENT_RESTART_WAIT_MS: waitMs,
      });
    };

    beforeEach(() => {
      agent = `claude-question-${process.pid}`;
      scoped = `${agent}@${basename(dir)}`;
      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'cat > /dev/null']);
    });

    afterEach(() => {
      spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
    });

    it('refuses while a question has no later human message and the handoff says none', () => {
      const result = restartWith(transcript, 'none');

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`Refused: ${scoped} asked the human`);
      expect(result.stderr).toContain(`❓ ${question}`);
      expect(result.stderr).not.toContain('❓-question');
    });

    it('restarts when the handoff names the question verbatim', () => {
      const result = restartWith(transcript, `- ${question}`);

      expect(result.stderr).toBe('');
      expect(result.stdout).toContain('Restarting');
    });

    it('restarts when the handoff records the question under Open questions', () => {
      const result = restartWith(transcript, `- ${question}`, 'Open questions');

      expect(result.stderr).toBe('');
      expect(result.stdout).toContain('Restarting');
    });

    it('refuses at the clear when the question came up after the request was accepted', () => {
      const log = join(dir, 'pane.log');
      spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      spawnSync('tmux', ['new-session', '-d', '-s', scoped, `cat > ${log}`]);

      restartWith(transcript, 'none', 'Open for the human', ['--now'], '10000');

      expect(existsSync(log) ? readFileSync(log, 'utf8') : '').not.toContain('/clear');
      expect(readFileSync(join(dir, 'restart.log'), 'utf8')).toContain(
        `restart of ${scoped} refused, a ❓ question came up`,
      );
    });

    it('restarts when a human message follows the question', () => {
      const [command] = transcript.split('\n');
      const answer = JSON.parse(command ?? '');
      answer.message.content = 'status rows first';

      const result = restartWith(`${transcript}${JSON.stringify(answer)}\n`, 'none');

      expect(result.stderr).toBe('');
      expect(result.stdout).toContain('Restarting');
    });
  });

  it.skipIf(!hasTmux)(
    'ends the agent and starts its command again with the prompt for restart --process',
    async () => {
      const agent = `claude-process-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const exited = join(dir, 'exited.log');
      const started = join(dir, 'started.log');
      const fakeAgent = fakeAgentPath();
      writeFileSync(fakeAgent, `#!/bin/sh\nprintf '%s\\n' "$*" > ${started}; exec cat\n`, { mode: 0o755 });

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, `read line; echo "$line" > ${exited}`]);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', fakeAgent]);

      try {
        run(['restart', agent, '--now', '--after', '0', '--process', '/handoff', 'resume', 'slug'], undefined, {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
        });

        expect(readFileSync(exited, 'utf8')).toBe('/exit\n');
        await expect
          .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
          .toBe('/handoff resume slug [typed by agent-sessions]\n');
        expect(
          spawnSync('tmux', ['display-message', '-p', '-t', `=${scoped}:`, '#{pane_dead}'], { encoding: 'utf8' })
            .stdout,
        ).toBe('0\n');
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'gives the restarted process the temp dir under the home folder for restart --process',
    async () => {
      const agent = `claude-tmpdir-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const started = join(dir, 'started.log');
      const fakeAgent = fakeAgentPath();
      writeFileSync(fakeAgent, `#!/bin/sh\nprintf '%s\\n' "$CLAUDE_CODE_TMPDIR" > ${started}; exec cat\n`, {
        mode: 0o755,
      });

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'read line']);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', fakeAgent]);

      try {
        run(['restart', agent, '--now', '--after', '0', '--process', 'resume'], undefined, {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
          HOME: dir,
        });

        await expect
          .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
          .toBe(`${dir}/.cache/claude-tmp\n`);
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'drops a prompt that an older run stored with the command for restart --process',
    async () => {
      const agent = `claude-stale-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const started = join(dir, 'started.log');
      const fakeAgent = fakeAgentPath();
      writeFileSync(fakeAgent, `#!/bin/sh\nprintf '%s\\n' "$*" > ${started}; exec cat\n`, { mode: 0o755 });

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'read line']);
      spawnSync('tmux', [
        'set-option',
        '-t',
        `=${scoped}:`,
        '@ethlete_command',
        `'${fakeAgent}' '/handoff resume old'`,
      ]);

      try {
        run(['restart', agent, '--now', '--after', '0', '--process', 'resume'], undefined, {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
          HOME: dir,
        });

        await expect
          .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
          .toBe('resume [typed by agent-sessions]\n');
        expect(
          spawnSync('tmux', ['show-options', '-v', '-t', `=${scoped}:`, '@ethlete_command'], { encoding: 'utf8' })
            .stdout,
        ).toBe(`CLAUDE_CODE_TMPDIR='${dir}/.cache/claude-tmp' '${fakeAgent}'\n`);
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'starts the program itself and not the shell function of the same name for restart --process',
    async () => {
      const agent = `claude-bypass-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const started = join(dir, 'started.log');
      const viaFunction = join(dir, 'via-function.log');
      const fakeAgent = fakeAgentPath();
      const rc = join(dir, 'rc.sh');
      writeFileSync(fakeAgent, `#!/bin/sh\nprintf '%s\\n' "$*" > ${started}; exec cat\n`, { mode: 0o755 });
      writeFileSync(rc, `claude() { echo function > ${viaFunction}; }\n`);

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'read line']);
      spawnSync('tmux', [
        'set-option',
        '-t',
        `=${scoped}:`,
        '@ethlete_command',
        `PATH=${dirname(fakeAgent)}:${process.env['PATH']} claude`,
      ]);
      spawnSync('tmux', ['set-environment', '-t', `=${scoped}:`, 'ENV', rc]);

      try {
        run(['restart', agent, '--now', '--after', '0', '--process', 'resume'], undefined, {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
        });

        await expect
          .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
          .toBe('resume [typed by agent-sessions]\n');
        expect(existsSync(viaFunction)).toBe(false);
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'gives the builder rule to a stored env CLAUDE_CONFIG_DIR claude command for restart --process',
    async () => {
      const agent = `claude-envrole-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const started = join(dir, 'started.log');
      const claude = fakeClaude(started);

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'read line']);
      spawnSync('tmux', [
        'set-option',
        '-t',
        `=${scoped}:`,
        '@ethlete_command',
        `'env' 'CLAUDE_CONFIG_DIR=${join(dir, 'claude')}' '${claude}'`,
      ]);

      try {
        run(['restart', agent, '--now', '--after', '0', '--process', '/handoff resume builder-x'], undefined, {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
        });

        await expect
          .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
          .toContain(`--append-system-prompt\n${BUILDER_RULE}\n--strict-mcp-config\n`);
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it('adds the builder flags to a run whose claude follows env', () => {
    const result = run(['run', 'claude', 'env', 'FOO=1', 'claude', '--role', 'builder', '--dry-run'], undefined, {
      HOME: dir,
    });

    expect(result.stdout).toContain(`'--disallowedTools=${DENIED_TOOLS}'`);
  });

  it.skipIf(!hasTmux)(
    'gives the builder role and rule to a session without a role that resumes a builder handoff for restart --process',
    async () => {
      const agent = `claude-role-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const peer = `claude-grill-${process.pid}@${basename(dir)}`;
      const started = join(dir, 'started.log');
      const claude = fakeClaude(started);

      spawnSync('tmux', ['new-session', '-d', '-s', peer, 'cat']);
      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'read line']);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', `'${claude}' '/handoff resume old'`]);

      try {
        run(['restart', agent, '--now', '--after', '0', '--process', '/handoff resume builder-x'], undefined, {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
        });

        await expect
          .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
          .toBe(
            `role=builder\n--append-system-prompt\n${BUILDER_RULE}\n--strict-mcp-config\n--mcp-config=${realpathSync(dir)}/.mcp.json\n--disallowedTools=${DENIED_TOOLS}\n/handoff resume builder-x [typed by agent-sessions]\n`,
          );
        expect(
          spawnSync('tmux', ['show-options', '-v', '-t', `=${scoped}:`, '@ethlete_role'], { encoding: 'utf8' }).stdout,
        ).toBe('builder\n');
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
        spawnSync('tmux', ['kill-session', '-t', `=${peer}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'adds the builder rule once when the stored command already has it for restart --process',
    async () => {
      const agent = `claude-once-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const started = join(dir, 'started.log');
      const claude = fakeClaude(started);

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'read line']);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_role', 'builder']);
      spawnSync('tmux', [
        'set-option',
        '-t',
        `=${scoped}:`,
        '@ethlete_command',
        `ETHLETE_AGENT_ROLE=builder CLAUDE_CODE_SILENT_TURN_REMINDER=0 '${claude}' '--append-system-prompt' '${BUILDER_RULE}' '--strict-mcp-config' '--mcp-config=${realpathSync(dir)}/.mcp.json' '--disallowedTools=${DENIED_TOOLS}'`,
      ]);

      try {
        run(['restart', agent, '--now', '--after', '0', '--process', 'resume'], undefined, {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
        });

        await expect
          .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
          .toBe(
            `role=builder\n--append-system-prompt\n${BUILDER_RULE}\n--strict-mcp-config\n--mcp-config=${realpathSync(dir)}/.mcp.json\n--disallowedTools=${DENIED_TOOLS}\nresume [typed by agent-sessions]\n`,
          );
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );
});
