import { spawnSync } from 'child_process';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'fs';
import { basename, join } from 'path';
import { describe, expect, it } from 'vitest';
import { BUILDER_RULE, DENIED_TOOLS, SCRIPT, hasTmux, useAgentSessionsSpec } from './agent-sessions.fixtures';

describe('agent-sessions', () => {
  let dir: string;
  const { run, paneOf, fakeAgentPath, fakeClaude, fakeClientTmux } = useAgentSessionsSpec((value) => {
    dir = value;
  });

  it.skipIf(!hasTmux || spawnSync('zsh', ['-c', 'true']).status !== 0)(
    'round-trips a command a login shell wraps and puts the prompt inside it for restart --process',
    async () => {
      const agent = `claude-wrapped-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const started = join(dir, 'started.log');
      const claude = fakeClaude(started);
      const inner = `CLAUDE_CODE_TMPDIR='${dir}/tmp' ETHLETE_AGENT_ROLE=builder CLAUDE_CODE_SILENT_TURN_REMINDER=0 env CLAUDE_CONFIG_DIR=${join(dir, 'claude')} ${claude} '/handoff resume builder-night-queue' --append-system-prompt '${BUILDER_RULE}' --strict-mcp-config --mcp-config=${realpathSync(dir)}/.mcp.json '--disallowedTools=${DENIED_TOOLS}'`;

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'read line']);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_role', 'builder']);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', `zsh -lic "${inner}"`]);

      try {
        run(
          ['restart', agent, '--now', '--after', '0', '--process', '/handoff resume builder-night-queue'],
          undefined,
          {
            TMUX_PANE: paneOf(scoped),
            SHELL: 'sh',
          },
        );

        await expect
          .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
          .toBe(
            `role=builder\n--append-system-prompt\n${BUILDER_RULE}\n--strict-mcp-config\n--mcp-config=${realpathSync(dir)}/.mcp.json\n--disallowedTools=${DENIED_TOOLS}\n/handoff resume builder-night-queue [typed by agent-sessions]\n`,
          );
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'takes the role of a peer restart from the target and not from the caller for restart --process',
    async () => {
      const agent = `claude-peerdoc-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const caller = `claude-callerb-${process.pid}@${basename(dir)}`;
      const started = join(dir, 'started.log');
      const claude = fakeClaude(started);

      spawnSync('tmux', ['new-session', '-d', '-s', caller, 'cat']);
      spawnSync('tmux', ['set-option', '-t', `=${caller}:`, '@ethlete_role', 'builder']);
      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'read line']);
      spawnSync('tmux', [
        'set-option',
        '-t',
        `=${scoped}:`,
        '@ethlete_command',
        `ETHLETE_AGENT_ROLE=builder CLAUDE_CODE_SILENT_TURN_REMINDER=0 '${claude}' '--strict-mcp-config'`,
      ]);

      try {
        run(['restart', agent, '--now', '--after', '0', '--process', '/handoff resume doc-agent-x'], undefined, {
          TMUX_PANE: paneOf(caller),
          SHELL: 'sh',
        });

        await expect
          .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
          .toBe('role=\n/handoff resume doc-agent-x [typed by agent-sessions]\n');
        expect(
          spawnSync('tmux', ['show-options', '-v', '-t', `=${scoped}:`, '@ethlete_role'], { encoding: 'utf8' }).stdout,
        ).toBe('');
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
        spawnSync('tmux', ['kill-session', '-t', `=${caller}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'drops a stale builder role of a session that resumes a doc-agent handoff for restart --process',
    async () => {
      const agent = `claude-staledoc-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const started = join(dir, 'started.log');
      const claude = fakeClaude(started);

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'read line']);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_role', 'builder']);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', `'${claude}'`]);

      try {
        run(['restart', agent, '--now', '--after', '0', '--process', '/handoff resume doc-agent-x'], undefined, {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
        });

        await expect
          .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
          .toBe('role=\n/handoff resume doc-agent-x [typed by agent-sessions]\n');
        expect(
          spawnSync('tmux', ['show-options', '-v', '-t', `=${scoped}:`, '@ethlete_role'], { encoding: 'utf8' }).stdout,
        ).toBe('');
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)('refuses restart --process of a session without a role next to a peer session', () => {
    const agent = `claude-norole-${process.pid}`;
    const scoped = `${agent}@${basename(dir)}`;
    const peer = `claude-peer-${process.pid}@${basename(dir)}`;
    const exited = join(dir, 'exited.log');

    spawnSync('tmux', ['new-session', '-d', '-s', peer, 'cat']);
    spawnSync('tmux', ['new-session', '-d', '-s', scoped, `read line; echo "$line" > ${exited}`]);
    spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', 'claude']);

    try {
      const result = run(
        ['restart', agent, '--now', '--after', '0', '--process', '/handoff resume topic-x'],
        undefined,
        {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
        },
      );

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`Refused: ${scoped} has no role`);
      expect(existsSync(exited)).toBe(false);
    } finally {
      spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      spawnSync('tmux', ['kill-session', '-t', `=${peer}`]);
    }
  });

  it.skipIf(!hasTmux)(
    'answers the background work dialog with exit and stop tasks and reports the stopped jobs',
    async () => {
      const agent = `claude-dialog-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const answered = join(dir, 'answered.log');
      const fakeAgent = fakeAgentPath();
      const dialog = [
        'Background work is running',
        'The following will stop when you exit:',
        '  shell · gh run watch 42',
        '❯ 1. Exit and stop tasks',
        '  2. Move to background and exit',
        '  3. Stay',
      ].join('\\n');
      writeFileSync(fakeAgent, '#!/bin/sh\nexec cat\n', { mode: 0o755 });

      spawnSync('tmux', [
        'new-session',
        '-d',
        '-s',
        scoped,
        `read line; printf '${dialog}\\n'; read answer; echo answered > ${answered}`,
      ]);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', fakeAgent]);

      try {
        run(['restart', agent, '--now', '--after', '0', '--process', 'resume'], undefined, {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
          AGENT_RESTART_EXIT_WAIT_MS: '5000',
        });

        expect(existsSync(answered)).toBe(true);
        expect(readFileSync(join(dir, 'restart.log'), 'utf8')).toContain('gh run watch 42');
        expect(readFileSync(join(dir, 'mailbox.jsonl'), 'utf8')).toContain('gh run watch 42');
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  describe.skipIf(!hasTmux)('plain restart with background work', () => {
    const fixture = (name: string) => join(__dirname, 'fixtures', name);
    const startPane = (agent: string, idle: string, report: string | null, reportMs = 5000) => {
      const scoped = `${agent}@${basename(dir)}`;
      const started = join(dir, `${agent}.started`);
      const typed = join(dir, 'typed.log');
      const lost = join(dir, 'lost.log');
      const program = join(dir, 'pane.js');
      writeFileSync(typed, '');
      writeFileSync(lost, '');
      writeFileSync(
        program,
        `const fs = require('fs');
const idle = fs.readFileSync(${JSON.stringify(fixture(idle))}, 'utf8');
const report = ${JSON.stringify(report && fixture(report))};
let busy = false;
let cleared = false;
const draw = (pane) => process.stdout.write('\\x1b[2J\\x1b[H' + pane);
draw(idle);
process.stdin.setRawMode(true);
process.stdin.on('data', (data) => {
  fs.appendFileSync(busy ? ${JSON.stringify(lost)} : ${JSON.stringify(typed)}, data);
  if (cleared || !report || !data.includes('\\r')) return;
  cleared = true;
  busy = true;
  draw(fs.readFileSync(report, 'utf8'));
  setTimeout(() => { busy = false; draw(idle); }, ${reportMs});
});`,
      );
      const fakeAgent = fakeAgentPath();
      writeFileSync(fakeAgent, `#!/bin/sh\necho started > ${started}; exec cat\n`, { mode: 0o755 });
      spawnSync('tmux', ['new-session', '-d', '-x', '120', '-y', '30', '-s', scoped, `node ${program}`]);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', fakeAgent]);
      return { scoped, started, typed, lost };
    };
    const restartIn = (agent: string, scoped: string) =>
      run(['restart', agent, '--now', '--after', '0', 'resume', 'slug'], undefined, {
        TMUX_PANE: paneOf(scoped),
        SHELL: 'sh',
        AGENT_RESTART_EXIT_WAIT_MS: '1000',
      });

    it('clears and keeps the process when the captured pane shows background shells and agents', () => {
      const agent = `claude-bgshell-${process.pid}`;
      const { scoped, started, typed } = startPane(agent, 'claude-pane-footer-pill-unfocused.txt', null);
      try {
        restartIn(agent, scoped);

        expect(existsSync(started)).toBe(false);
        expect(readFileSync(typed, 'utf8')).toBe('/clear\rresume slug [typed by agent-sessions]\r');
        expect(readFileSync(join(dir, 'restart.log'), 'utf8')).not.toContain('--process');
        expect(readFileSync(join(dir, 'restart.log'), 'utf8')).toContain(`${scoped} typed /clear, resume typed`);
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    }, 30_000);

    it('types the resume prompt only after a report turn that starts after the clear has ended', () => {
      const agent = `claude-report-${process.pid}`;
      const { scoped, typed, lost } = startPane(agent, 'claude-pane-idle-waiting-text.txt', 'claude-pane-busy.txt');
      try {
        restartIn(agent, scoped);

        expect(readFileSync(lost, 'utf8')).toBe('');
        expect(readFileSync(typed, 'utf8')).toBe('/clear\rresume slug [typed by agent-sessions]\r');
        expect(readFileSync(join(dir, 'restart.log'), 'utf8')).toMatch(
          /waits, busy: ✻ Waiting for 1 background agent to finish/,
        );
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    }, 30_000);
  });

  describe.skipIf(!hasTmux)('restart --process resume check', () => {
    const startProcess = (agent: string, script: string) => {
      const scoped = `${agent}@${basename(dir)}`;
      const fakeAgent = fakeAgentPath();
      writeFileSync(fakeAgent, `#!/bin/sh\n${script}\n`, { mode: 0o755 });
      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'read line']);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', fakeAgent]);
      const result = run(['restart', agent, '--now', '--after', '0', '--process', 'resume', 'slug'], undefined, {
        TMUX_PANE: paneOf(scoped),
        SHELL: 'sh',
      });
      const log = existsSync(join(dir, 'restart.log')) ? readFileSync(join(dir, 'restart.log'), 'utf8') : '';

      return { scoped, result, log };
    };

    it('reports success when the new pane shows the resume prompt', () => {
      const { scoped, result, log } = startProcess(`claude-shown-${process.pid}`, 'echo "$@"; exec cat');
      try {
        expect(result.status, `${result.stderr}\n${log}`).toBe(0);
        expect(log).not.toContain('never showed the resume prompt');
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    }, 30_000);

    it('fails loudly, with the pane in restart.log, when the new pane never shows the resume prompt', () => {
      const { scoped, result, log } = startProcess(`claude-lost-${process.pid}`, 'echo trust this folder?; exec cat');
      try {
        expect(result.status, `${result.stderr}\n${log}`).toBe(1);
        expect(log).toContain(
          `restart --process of ${scoped} started a new process but its pane never showed the resume prompt`,
        );
        expect(log).toContain('trust this folder?');
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    }, 30_000);
  });

  describe.skipIf(!hasTmux)('restart --process with running background work', () => {
    const rule = '─'.repeat(40);
    const startBusyPane = (agent: string) => {
      const scoped = `${agent}@${basename(dir)}`;
      const exited = join(dir, 'exited.log');
      const fakeAgent = join(dir, 'claude');
      writeFileSync(fakeAgent, '#!/bin/sh\nexec cat\n', { mode: 0o755 });
      spawnSync('tmux', [
        'new-session',
        '-d',
        '-s',
        scoped,
        `printf '  ◯ general-purpose Wait for build\\n${rule}\\n❯ \\n${rule}\\n  ⏵⏵ auto mode on · 2 shells · ↓ to manage\\n'; read line; echo "$line" > ${exited}; exec cat`,
      ]);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', fakeAgent]);
      for (
        let wait = 0;
        wait < 50 &&
        !spawnSync('tmux', ['capture-pane', '-p', '-t', `=${scoped}:`], { encoding: 'utf8' }).stdout.includes(
          '2 shells',
        );
        wait++
      )
        spawnSync('sleep', ['0.1']);
      return { scoped, exited };
    };
    const env = (scoped: string) => ({ TMUX_PANE: paneOf(scoped), SHELL: 'sh', AGENT_RESTART_EXIT_WAIT_MS: '1000' });

    it('refuses and leaves a session with one subagent and two shells running', () => {
      const agent = `claude-busyproc-${process.pid}`;
      const { scoped, exited } = startBusyPane(agent);
      try {
        const result = run(['restart', agent, '--now', '--after', '0', '--process', 'resume'], undefined, env(scoped));

        expect(result.status).toBe(1);
        expect(readFileSync(join(dir, 'restart.log'), 'utf8')).toMatch(
          /refused, it still runs background work.*2 shells/,
        );
        expect(existsSync(exited)).toBe(false);
        expect(
          spawnSync('tmux', ['display-message', '-p', '-t', `=${scoped}:`, '#{pane_dead}'], { encoding: 'utf8' })
            .stdout,
        ).toBe('0\n');
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    }, 30_000);

    it('refuses in the foreground call with the running work named', () => {
      const agent = `claude-busyfg-${process.pid}`;
      const { scoped } = startBusyPane(agent);
      try {
        const result = run(['restart', agent, '--process', 'resume'], undefined, env(scoped));

        expect(result.status).toBe(1);
        expect(result.stderr).toContain('2 shells');
        expect(result.stderr).toContain('--force');
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    }, 30_000);

    it('stops the work with --force', () => {
      const agent = `claude-busyforce-${process.pid}`;
      const { scoped } = startBusyPane(agent);
      try {
        run(['restart', agent, '--now', '--after', '0', '--process', '--force', 'resume'], undefined, env(scoped));

        expect(readFileSync(join(dir, 'restart.log'), 'utf8')).toContain(`${scoped} started a new process`);
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    }, 30_000);
  });

  describe.skipIf(!hasTmux)('restart with the captured fifagg log of a bare shell', () => {
    const [footerLine, startedLine] = readFileSync(join(__dirname, 'fixtures/restart-log-bare-shell.txt'), 'utf8')
      .trim()
      .split('\n');
    const footer = (footerLine ?? '').match(/shows background work \((.*)\), restart goes through/)?.[1] ?? '';
    const storedCommand = (startedLine ?? '').split('started a new process: ')[1] ?? '';
    const rule = '─'.repeat(40);

    it.each([['--process with the captured footer', ['--process'], footer]])(
      'refuses and leaves the pane alone for restart %s',
      (_name, flags, paneFooter) => {
        const agent = `claude-bareshell-${process.pid}`;
        const scoped = `${agent}@${basename(dir)}`;
        const exited = join(dir, 'exited.log');
        spawnSync('tmux', [
          'new-session',
          '-d',
          '-s',
          scoped,
          `printf '${rule}\\n❯ \\n${rule}\\n  ${paneFooter}\\n'; read line; echo "$line" > ${exited}; exec cat`,
        ]);
        spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', storedCommand]);
        for (
          let wait = 0;
          wait < 50 &&
          !spawnSync('tmux', ['capture-pane', '-p', '-t', `=${scoped}:`], { encoding: 'utf8' }).stdout.includes(
            paneFooter.slice(0, 7),
          );
          wait++
        )
          spawnSync('sleep', ['0.1']);

        try {
          const result = run(['restart', agent, '--now', '--after', '0', ...flags, 'resume'], undefined, {
            TMUX_PANE: paneOf(scoped),
            SHELL: 'sh',
            AGENT_RESTART_EXIT_WAIT_MS: '1000',
          });

          expect(result.stderr).toContain('has no claude or codex program');
          expect(existsSync(exited)).toBe(false);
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

    it('does not take the process path for a footer that only offers to manage a feedback draft', () => {
      const agent = `claude-draftfooter-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      spawnSync('tmux', [
        'new-session',
        '-d',
        '-s',
        scoped,
        `printf '${rule}\\n❯ \\n${rule}\\n  ${footer}\\n'; read line; exec cat`,
      ]);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', 'claude']);

      try {
        run(['restart', agent, '--now', '--after', '0', 'resume'], undefined, {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
          AGENT_RESTART_EXIT_WAIT_MS: '1000',
        });

        expect(
          existsSync(join(dir, 'restart.log')) ? readFileSync(join(dir, 'restart.log'), 'utf8') : '',
        ).not.toContain('background work');
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    }, 30_000);
  });

  it.skipIf(!hasTmux)(
    'stores the command of run without the prompt',
    async () => {
      const agent = `claude-stored-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const runner = `runner-${process.pid}`;
      const dispatch = `dispatch-${process.pid}`;
      const fakeAgent = fakeAgentPath();
      writeFileSync(fakeAgent, 'exec cat\n');

      spawnSync('tmux', [
        'new-session',
        '-d',
        '-s',
        runner,
        '-c',
        dir,
        '-e',
        `AGENT_MAILBOX=${join(dir, 'mailbox.jsonl')}`,
        '-e',
        `AGENT_MAILBOX_DISPATCH_SESSION=${dispatch}`,
        '-e',
        `HOME=${dir}`,
        '-e',
        'CLAUDE_CONFIG_DIR=',
        `node ${SCRIPT} run ${agent} sh ${fakeAgent} --flag value 'do the thing'; cat`,
      ]);

      try {
        await expect
          .poll(
            () =>
              spawnSync('tmux', ['show-options', '-v', '-t', `=${scoped}:`, '@ethlete_command'], { encoding: 'utf8' })
                .stdout,
            { timeout: 5_000, interval: 250 },
          )
          .toBe(`CLAUDE_CODE_TMPDIR='${dir}/.cache/claude-tmp' 'sh' '${fakeAgent}' '--flag' 'value'\n`);
      } finally {
        [runner, scoped, dispatch].forEach((name) => spawnSync('tmux', ['kill-session', '-t', `=${name}`]));
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'keeps the agent binary of an env wrapper command that run stores',
    async () => {
      const agent = `claude-envbin-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const runner = `runner-${process.pid}`;
      const dispatch = `dispatch-${process.pid}`;
      const fakeAgent = fakeAgentPath();
      writeFileSync(fakeAgent, '#!/bin/sh\nexec cat\n', { mode: 0o755 });

      spawnSync('tmux', [
        'new-session',
        '-d',
        '-s',
        runner,
        '-c',
        dir,
        '-e',
        `AGENT_MAILBOX=${join(dir, 'mailbox.jsonl')}`,
        '-e',
        `AGENT_MAILBOX_DISPATCH_SESSION=${dispatch}`,
        '-e',
        `HOME=${dir}`,
        '-e',
        'CLAUDE_CONFIG_DIR=/x',
        `node ${SCRIPT} run ${agent} env CLAUDE_CONFIG_DIR=/x ${fakeAgent}; cat`,
      ]);

      try {
        await expect
          .poll(
            () =>
              spawnSync('tmux', ['show-options', '-v', '-t', `=${scoped}:`, '@ethlete_command'], { encoding: 'utf8' })
                .stdout,
            { timeout: 5_000, interval: 250 },
          )
          .toBe(`CLAUDE_CODE_TMPDIR='${dir}/.cache/claude-tmp' 'env' 'CLAUDE_CONFIG_DIR=/x' '${fakeAgent}'\n`);
      } finally {
        [runner, scoped, dispatch].forEach((name) => spawnSync('tmux', ['kill-session', '-t', `=${name}`]));
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'heals a stored command without an agent program before restart --process stops the pane',
    () => {
      const agent = `claude-nobin-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const rule = '─'.repeat(40);
      spawnSync('tmux', ['new-session', '-d', '-s', scoped, `printf '${rule}\\n❯ \\n${rule}\\n'; read line; exec cat`]);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', "'env' 'CLAUDE_CONFIG_DIR=/x'"]);
      try {
        run(['restart', agent, '--now', '--after', '0', '--process', 'resume'], undefined, {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
          CLAUDE_CONFIG_DIR: '/x',
          AGENT_RESTART_EXIT_WAIT_MS: '1000',
        });

        expect(readFileSync(join(dir, 'restart.log'), 'utf8')).toContain("'env' 'CLAUDE_CONFIG_DIR=/x' 'claude'");
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'refuses restart --process when the stored command has no program and none can be inferred',
    () => {
      const agent = `gizmo-nobin-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'cat']);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', "'env' 'FOO=1'"]);
      try {
        const result = run(['restart', agent, '--now', '--after', '0', '--process', 'resume'], undefined, {
          TMUX_PANE: paneOf(scoped),
        });

        expect(result.status).toBe(1);
        expect(result.stderr).toContain('no claude or codex program');
        expect(spawnSync('tmux', ['has-session', '-t', `=${scoped}`]).status).toBe(0);
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it('fails run loudly when the words hold no program to start', () => {
    const result = run(['run', 'claude', 'env', 'CLAUDE_CONFIG_DIR=/x']);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('no agent was started');
  });

  it.skipIf(!hasTmux)('fails run loudly when the started program ends at once', () => {
    const agent = `claude-dies-${process.pid}`;
    const result = run(['run', agent, 'false'], undefined, {
      HOME: dir,
      AGENT_MAILBOX_DISPATCH_SESSION: `dispatch-${process.pid}`,
      AGENT_RUN_EXIT_CHECK_MS: '800',
    });
    spawnSync('tmux', ['kill-session', '-t', `=dispatch-${process.pid}`]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('No agent stayed up');
  });

  it.skipIf(!hasTmux)(
    'run inside a tmux pane with a terminal switches the calling client to the session it created',
    () => {
      const agent = `claude-pane-${process.pid}`;
      const { log, env } = fakeClientTmux();
      const result = spawnSync(
        'python3',
        ['-I', '-c', 'import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)', 'node', SCRIPT, 'run', agent, 'cat'],
        {
          cwd: dir,
          encoding: 'utf8',
          timeout: 25_000,
          env: {
            ...process.env,
            ...env,
            TMUX_PANE: paneOf('spec-keepalive'),
            AGENT_MAILBOX: join(dir, 'mailbox.jsonl'),
            CLAUDE_CONFIG_DIR: join(dir, 'claude'),
            CLAUDE_CODE_SESSION_ID: '',
            XDG_RUNTIME_DIR: '',
            DBUS_SESSION_BUS_ADDRESS: '',
            AGENT_MAILBOX_DISPATCH_SESSION: `dispatch-${process.pid}`,
          },
        },
      );
      spawnSync('tmux', ['kill-session', '-t', `=dispatch-${process.pid}`]);
      const switched = existsSync(log) ? readFileSync(log, 'utf8') : '';
      spawnSync('tmux', ['kill-session', '-t', `=${agent}@${basename(dir)}`]);

      expect(result.status).toBe(0);
      expect(switched).toContain(`-c /dev/fake-client -t =${agent}@${basename(dir)}`);
    },
  );

  it.skipIf(!hasTmux)('run inside a tmux pane without a terminal starts detached and leaves the client alone', () => {
    const agent = `claude-agent-shell-${process.pid}`;
    const { log, env } = fakeClientTmux();
    const result = run(['run', agent, 'cat'], undefined, {
      ...env,
      TMUX_PANE: paneOf('spec-keepalive'),
      AGENT_MAILBOX_DISPATCH_SESSION: `dispatch-${process.pid}`,
    });
    spawnSync('tmux', ['kill-session', '-t', `=dispatch-${process.pid}`]);
    const switched = existsSync(log) ? readFileSync(log, 'utf8') : '';
    spawnSync('tmux', ['kill-session', '-t', `=${agent}@${basename(dir)}`]);

    expect(result.status).toBe(0);
    expect(switched).toBe('');
    expect(result.stdout).toContain(`Started ${agent}@${basename(dir)}. Attach with: tmux attach -t`);
  });

  it.skipIf(!hasTmux)('run inside a tmux pane refuses when the session of that name already exists', () => {
    const agent = `claude-twice-${process.pid}`;
    const scoped = `${agent}@${basename(dir)}`;
    const { log, env } = fakeClientTmux();
    spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'cat']);
    const result = run(['run', agent, 'cat'], undefined, {
      ...env,
      TMUX_PANE: paneOf('spec-keepalive'),
      AGENT_MAILBOX_DISPATCH_SESSION: `dispatch-${process.pid}`,
    });
    spawnSync('tmux', ['kill-session', '-t', `=dispatch-${process.pid}`]);
    spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(scoped);
    expect(existsSync(log)).toBe(false);
  });

  it('lets a human shell without CLAUDECODE and CLAUDE_CONFIG_DIR run claude2', () => {
    const result = run(
      ['run', 'claude2', 'env', 'CLAUDE_CONFIG_DIR=/home/human/.claude-second', 'claude', '--dry-run'],
      undefined,
      { CLAUDECODE: '', CLAUDE_CONFIG_DIR: '' },
    );

    expect(result.stderr).not.toContain('Refused');
    expect(result.stdout).toContain("'env' 'CLAUDE_CONFIG_DIR=/home/human/.claude-second' 'claude'");
  });

  it('refuses run when the command sets another CLAUDE_CONFIG_DIR than the caller', () => {
    const result = run(['run', 'claude', 'env', 'CLAUDE_CONFIG_DIR=/other', 'claude'], undefined, {
      CLAUDE_CONFIG_DIR: '/mine',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('CLAUDE_CONFIG_DIR=/other');
  });

  it.skipIf(!hasTmux)('run starts the agent under the caller CLAUDE_CONFIG_DIR', () => {
    const agent = `claude-cfg-${process.pid}`;
    const scoped = `${agent}@${basename(dir)}`;
    const result = run(['run', agent, 'cat'], undefined, {
      HOME: dir,
      CLAUDE_CONFIG_DIR: '/mine',
      AGENT_MAILBOX_DISPATCH_SESSION: `dispatch-${process.pid}`,
    });
    const stored = spawnSync('tmux', ['show-options', '-v', '-t', `=${scoped}:`, '@ethlete_command'], {
      encoding: 'utf8',
    }).stdout;
    spawnSync('tmux', ['kill-session', '-t', `=dispatch-${process.pid}`]);
    spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);

    expect(result.status).toBe(0);
    expect(stored).toContain("CLAUDE_CONFIG_DIR='/mine'");
  });

  it.skipIf(!hasTmux)(
    'refuses restart --process when the stored command sets another CLAUDE_CONFIG_DIR than the caller',
    () => {
      const agent = `claude-cfgr-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'cat']);
      spawnSync('tmux', [
        'set-option',
        '-t',
        `=${scoped}:`,
        '@ethlete_command',
        "'env' 'CLAUDE_CONFIG_DIR=/second' 'claude'",
      ]);
      try {
        const result = run(['restart', agent, '--now', '--after', '0', '--process', 'resume'], undefined, {
          TMUX_PANE: paneOf(scoped),
          CLAUDE_CONFIG_DIR: '/first',
        });

        expect(result.status).toBe(1);
        expect(readFileSync(join(dir, 'restart.log'), 'utf8')).toContain('sets another CLAUDE_CONFIG_DIR');
        expect(spawnSync('tmux', ['has-session', '-t', `=${scoped}`]).status).toBe(0);
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)(
    'moves a paired builder with restart --process --config and keeps the config for later restarts',
    async () => {
      const agent = `claude-move-${process.pid}`;
      const target = `${agent}@${basename(dir)}`;
      const caller = `claude-doc-${process.pid}@${basename(dir)}`;
      const firstConfig = join(dir, 'claude');
      const nextConfig = join(dir, ".claude second's");
      const started = join(dir, 'started.log');
      const claude = fakeAgentPath();
      const prompt = '/handoff resume builder-move';
      writeFileSync(
        claude,
        `#!/bin/sh\nprintf '%s\\n' "$CLAUDE_CONFIG_DIR" "$ETHLETE_AGENT_ROLE" "$@" > '${started}'\necho "$@"\nread line\n`,
        { mode: 0o755 },
      );
      spawnSync('tmux', ['new-session', '-d', '-s', caller, 'cat']);
      spawnSync('tmux', ['new-session', '-d', '-s', target, 'read line']);
      spawnSync('tmux', ['set-option', '-t', `=${target}:`, '@ethlete_role', 'builder']);
      spawnSync('tmux', [
        'set-option',
        '-t',
        `=${target}:`,
        '@ethlete_command',
        `'env' 'CLAUDE_CONFIG_DIR=${firstConfig}' '${claude}' '--verbose'`,
      ]);
      const readStart = () => (existsSync(started) ? readFileSync(started, 'utf8') : '');

      try {
        const result = run(
          ['restart', agent, '--after', '0', '--process', '--config', "~/.claude second's", prompt],
          undefined,
          {
            TMUX_PANE: paneOf(caller),
            SHELL: 'sh',
            HOME: dir,
            CLAUDE_CONFIG_DIR: join(dir, 'caller-config'),
            AGENT_RESTART_RESUME_WAIT_MS: '10000',
          },
        );
        expect(result.status, result.stderr).toBe(0);
        await expect.poll(readStart, { timeout: 5_000 }).toContain(`${nextConfig}\nbuilder\n--verbose\n`);
        expect(readStart()).toContain(`${prompt} [typed by agent-sessions]\n`);
        const stored = spawnSync('tmux', ['show-options', '-v', '-t', `=${target}:`, '@ethlete_command'], {
          encoding: 'utf8',
        }).stdout;
        expect(stored).toContain(`'CLAUDE_CONFIG_DIR=${dir}/.claude second'\\''s'`);
        expect(stored).not.toContain(firstConfig);
        expect(stored).not.toContain(prompt);

        await expect.poll(() => existsSync(join(dir, `restart.lock.${target}`)), { timeout: 15_000 }).toBe(false);
        const later = run(['restart', agent, '--now', '--after', '0', '--process', prompt + '-again'], undefined, {
          TMUX_PANE: paneOf(target),
          SHELL: 'sh',
          HOME: dir,
          CLAUDE_CONFIG_DIR: nextConfig,
          AGENT_RESTART_RESUME_WAIT_MS: '10000',
        });
        const restartLog = existsSync(join(dir, 'restart.log')) ? readFileSync(join(dir, 'restart.log'), 'utf8') : '';
        expect(later.status, `${later.stderr}\n${restartLog}`).toBe(0);
        expect(readStart()).toContain(`${nextConfig}\nbuilder\n--verbose\n`);
        expect(readStart()).toContain(`${prompt}-again [typed by agent-sessions]\n`);
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${target}`]);
        spawnSync('tmux', ['kill-session', '-t', `=${caller}`]);
      }
    },
    30_000,
  );
});
