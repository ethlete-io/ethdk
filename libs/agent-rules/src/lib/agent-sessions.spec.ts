import { spawn, spawnSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { basename, join } from 'path';
import { describe, expect, it } from 'vitest';
import { DENIED_TOOLS, SCRIPT, hasTmux, useAgentSessionsSpec } from './agent-sessions.fixtures';

describe('agent-sessions', () => {
  let dir: string;
  const { run, paneOf, fakeAgentPath } = useAgentSessionsSpec((value) => {
    dir = value;
  });

  it('sends a message from the arguments and reads it back', () => {
    run(['send', 'codex', 'hello', 'there']);

    expect(run(['read']).stdout).toMatch(/codex: hello there\n$/);
  });

  it('sends a multi-line message from stdin', () => {
    run(['send', 'codex'], 'line one\nline two\n');

    expect(run(['read']).stdout).toContain('codex: line one\nline two');
  });

  it('limits read to the last messages unless --all is given', () => {
    for (const n of [1, 2, 3]) run(['send', 'codex', `m${n}`]);

    expect(run(['read', '--last', '1']).stdout).toMatch(/m3/);
    expect(run(['read', '--last', '1']).stdout).not.toMatch(/m2/);
    expect(run(['read', '--all']).stdout).toMatch(/m1/);
  });

  it('lists a claim and refuses an overlapping claim from another sender', () => {
    run(['claim', 'codex', 'src/a']);

    expect(run(['claims']).stdout).toContain('src/a  codex');

    const conflict = run(['claim', 'claude', 'src/a/file.ts']);

    expect(conflict.status).toBe(2);
    expect(conflict.stderr).toContain('Claimed by codex');
    expect(run(['claim', 'claude', 'src/a/file.ts', '--force']).status).toBe(0);
  });

  it('drops a claim after release and after expiry', () => {
    run(['claim', 'codex', 'src/a']);
    run(['release', 'codex', 'src/a']);

    expect(run(['claims']).stdout).toBe('No active claims.\n');

    run(['claim', 'codex', 'src/b', '--ttl', '0']);

    expect(run(['claims']).stdout).toBe('No active claims.\n');
  });

  it('releases every claim of a sender when no path is given', () => {
    run(['claim', 'codex', 'src/a', 'src/b']);
    run(['release', 'codex']);

    expect(run(['claims']).stdout).toBe('No active claims.\n');
  });

  it('shows each message in the inbox once and skips the own messages', () => {
    run(['send', 'codex', 'first']);
    run(['send', 'gemini', 'mine']);

    expect(run(['inbox', 'gemini']).stdout).toMatch(/codex: first\n$/);
    expect(run(['inbox', 'gemini']).stdout).toBe('No new messages.\n');

    run(['send', 'codex', 'second']);

    const next = run(['inbox', 'gemini']).stdout;

    expect(next).toContain('second');
    expect(next).not.toContain('first');
  });

  it('keeps a separate cursor for each sender', () => {
    run(['send', 'codex', 'hello']);
    run(['inbox', 'gemini']);

    expect(run(['inbox', 'claude']).stdout).toContain('codex: hello');
  });

  it('prints the unread messages when a claim is made', () => {
    run(['send', 'codex', 'please wait']);

    expect(run(['claim', 'gemini', 'src/a']).stdout).toContain('codex: please wait');
  });

  it('returns from inbox --wait when a message arrives', async () => {
    const waiting = new Promise<string>((resolve) => {
      const child = spawn('node', [SCRIPT, 'inbox', 'gemini', '--wait', '20'], {
        cwd: dir,
        env: { ...process.env, AGENT_MAILBOX: join(dir, 'mailbox.jsonl') },
      });
      let out = '';
      child.stdout.on('data', (chunk) => (out += chunk));
      child.on('close', () => resolve(out));
    });

    await new Promise((resolve) => setTimeout(resolve, 1500));
    run(['send', 'codex', 'ping']);

    expect(await waiting).toContain('codex: ping');
  });

  it('gives up inbox --wait when no message arrives', () => {
    expect(run(['inbox', 'gemini', '--wait', '1']).stdout).toBe('No new messages.\n');
  });

  it.skipIf(!hasTmux)('names the tmux session of the sender in each message', () => {
    const session = `mailbox-spec-sender-${process.pid}@${basename(dir)}`;
    spawnSync('tmux', ['new-session', '-d', '-s', session, 'sleep 30']);

    try {
      const pane = spawnSync('tmux', ['display-message', '-p', '-t', `=${session}:`, '#{pane_id}'], {
        encoding: 'utf8',
      }).stdout.trim();
      run(['send', 'codex', 'from tmux'], undefined, { TMUX_PANE: pane });
      run(['send', 'gemini', 'no tmux']);

      expect(run(['read']).stdout).toContain(`codex (tmux ${session}): from tmux`);
      expect(run(['read']).stdout).toContain('gemini: no tmux');
    } finally {
      spawnSync('tmux', ['kill-session', '-t', `=${session}`]);
    }
  });

  it.skipIf(!hasTmux)(
    'wakes the tmux session of the recipient for a message sent --to it',
    async () => {
      const agent = `mailbox-spec-${process.pid}`;
      const session = `${agent}@${basename(dir)}`;
      const log = join(dir, 'pane.log');

      spawnSync('tmux', ['new-session', '-d', '-s', session, `cat > ${log}`]);

      const dispatch = spawn('node', [SCRIPT, 'dispatch'], {
        cwd: dir,
        env: { ...process.env, AGENT_MAILBOX: join(dir, 'mailbox.jsonl') },
      });

      try {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        run(['send', 'codex', '--to', agent], 'line one\nline two\n');
        run(['send', 'gemini', '--to', agent, 'hello']);
        await new Promise((resolve) => setTimeout(resolve, 4500));

        expect(readFileSync(log, 'utf8')).toBe(
          'Mailbox message from codex: line one line two\nMailbox message from gemini: hello\n',
        );
        expect(run(['inbox', agent]).stdout).toContain('gemini: hello');
      } finally {
        dispatch.kill();
        spawnSync('tmux', ['kill-session', '-t', `=${session}`]);
      }
    },
    10000,
  );

  it.skipIf(!hasTmux)(
    'keeps the messages unread while a restart of the session is pending',
    async () => {
      const agent = `mailbox-spec-restart-${process.pid}`;
      const session = `${agent}@${basename(dir)}`;
      const log = join(dir, 'pane.log');
      const lock = join(dir, `restart.lock.${session}`);

      spawnSync('tmux', ['new-session', '-d', '-s', session, `cat > ${log}`]);
      writeFileSync(lock, JSON.stringify({ pid: process.pid, since: Date.now() }));

      const dispatch = spawn('node', [SCRIPT, 'dispatch'], {
        cwd: dir,
        env: { ...process.env, AGENT_MAILBOX: join(dir, 'mailbox.jsonl') },
      });

      try {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        run(['send', 'codex', '--to', agent, 'hello']);
        await new Promise((resolve) => setTimeout(resolve, 4500));

        expect(readFileSync(log, 'utf8')).toBe('');

        rmSync(lock);

        await expect
          .poll(() => readFileSync(log, 'utf8'), { timeout: 5_000, interval: 250 })
          .toBe('Mailbox message from codex: hello\n');
      } finally {
        dispatch.kill();
        spawnSync('tmux', ['kill-session', '-t', `=${session}`]);
      }
    },
    20_000,
  );

  it.skipIf(!hasTmux)(
    'does not wake a session whose inbox already holds the message',
    async () => {
      const agent = `mailbox-spec-read-${process.pid}`;
      const session = `${agent}@${basename(dir)}`;
      const log = join(dir, 'pane.log');

      spawnSync('tmux', ['new-session', '-d', '-s', session, `cat > ${log}`]);

      const dispatch = spawn('node', [SCRIPT, 'dispatch'], {
        cwd: dir,
        env: { ...process.env, AGENT_MAILBOX: join(dir, 'mailbox.jsonl') },
      });

      try {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        run(['send', 'codex', '--to', agent, 'hello']);
        expect(run(['inbox', agent]).stdout).toContain('hello');
        await new Promise((resolve) => setTimeout(resolve, 4500));

        expect(readFileSync(log, 'utf8')).toBe('');
      } finally {
        dispatch.kill();
        spawnSync('tmux', ['kill-session', '-t', `=${session}`]);
      }
    },
    10000,
  );

  const seedHistory = () =>
    writeFileSync(
      join(dir, 'mailbox.jsonl'),
      [
        { sender: 'claude2', to: 'claude2-2', message: 'old one' },
        { sender: 'claude2-2', to: 'claude2', message: 'old two' },
        { sender: 'claude2', message: 'old broadcast' },
      ]
        .map((entry) => JSON.stringify({ timestamp: new Date().toISOString(), ...entry }))
        .join('\n') + '\n',
    );

  it.skipIf(!hasTmux)(
    'refuses send --to a session of another checkout and types nothing into it',
    async () => {
      const foreign = `fifa-${process.pid}`;
      const otherCheckout = join(dir, 'fifagg');
      const log = join(dir, 'pane.log');
      mkdirSync(otherCheckout);
      spawnSync('git', ['init', '-q'], { cwd: otherCheckout });
      writeFileSync(log, '');
      seedHistory();

      spawnSync('tmux', ['new-session', '-d', '-s', foreign, '-c', otherCheckout, `cat > ${log}`]);

      const dispatch = spawn('node', [SCRIPT, 'dispatch'], {
        cwd: dir,
        env: { ...process.env, AGENT_MAILBOX: join(dir, 'mailbox.jsonl') },
      });

      try {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        const sent = run(['send', 'claude2', '--to', foreign, 'hello']);
        await new Promise((resolve) => setTimeout(resolve, 4500));

        expect(sent.status).not.toBe(0);
        expect(sent.stderr).toContain(foreign);
        expect(sent.stderr).toContain('fifagg');
        expect(run(['read']).stdout).not.toContain('hello');
        expect(readFileSync(log, 'utf8')).toBe('');
      } finally {
        dispatch.kill();
        spawnSync('tmux', ['kill-session', '-t', `=${foreign}`]);
      }
    },
    10000,
  );

  it.skipIf(!hasTmux)(
    'accepts and wakes a plain-named session whose pane runs in this checkout',
    async () => {
      const agent = `mailbox-plain-${process.pid}`;
      const log = join(dir, 'pane.log');
      spawnSync('git', ['init', '-q'], { cwd: dir });

      spawnSync('tmux', ['new-session', '-d', '-s', agent, '-c', dir, `cat > ${log}`]);

      const dispatch = spawn('node', [SCRIPT, 'dispatch'], {
        cwd: dir,
        env: { ...process.env, AGENT_MAILBOX: join(dir, 'mailbox.jsonl') },
      });

      try {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        expect(run(['send', 'codex', '--to', agent, 'hello']).status).toBe(0);
        await new Promise((resolve) => setTimeout(resolve, 4500));

        expect(readFileSync(log, 'utf8')).toBe('Mailbox message from codex: hello\n');
      } finally {
        dispatch.kill();
        spawnSync('tmux', ['kill-session', '-t', `=${agent}`]);
      }
    },
    10000,
  );

  it.skipIf(!hasTmux)(
    'types no message from before the dispatcher started on the first wake of an agent',
    async () => {
      const agent = `mailbox-first-wake-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const log = join(dir, 'pane.log');
      writeFileSync(
        join(dir, 'mailbox.jsonl'),
        `${JSON.stringify({ timestamp: new Date().toISOString(), sender: 'claude2', to: agent, message: 'old addressed' })}\n`,
      );

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, `cat > ${log}`]);

      const dispatch = spawn('node', [SCRIPT, 'dispatch'], {
        cwd: dir,
        env: { ...process.env, AGENT_MAILBOX: join(dir, 'mailbox.jsonl') },
      });

      try {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        run(['send', 'codex', '--to', agent, 'new']);
        await new Promise((resolve) => setTimeout(resolve, 4500));

        expect(readFileSync(log, 'utf8')).toBe('Mailbox message from codex: new\n');
        expect(run(['inbox', agent]).stdout).toContain('claude2: old addressed');
      } finally {
        dispatch.kill();
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    10000,
  );

  it.skipIf(!hasTmux)(
    'wakes an agent with only the messages addressed to it',
    async () => {
      const agent = `mailbox-addressed-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const log = join(dir, 'pane.log');
      seedHistory();

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, `cat > ${log}`]);

      const dispatch = spawn('node', [SCRIPT, 'dispatch'], {
        cwd: dir,
        env: { ...process.env, AGENT_MAILBOX: join(dir, 'mailbox.jsonl') },
      });

      try {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        expect(run(['send', 'codex', '--to', agent, 'hello']).status).toBe(0);
        await new Promise((resolve) => setTimeout(resolve, 4500));

        expect(readFileSync(log, 'utf8')).toBe('Mailbox message from codex: hello\n');
      } finally {
        dispatch.kill();
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    10000,
  );

  it('adds no builder flags to a claude run without the builder role', () => {
    const result = run(['run', 'claude', 'claude', '--dry-run'], undefined, { HOME: dir });

    expect(result.stdout).not.toMatch(/mcp-config|disallowedTools|append-system-prompt/);
  });

  it('builds a builder run with the role env and a quoted system prompt for claude', () => {
    const result = run(['run', 'claude', 'claude', '--role', 'builder', '--dry-run'], undefined, { HOME: dir });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      `CLAUDE_CODE_TMPDIR='${dir}/.cache/claude-tmp' CLAUDE_CONFIG_DIR='${dir}/claude' ETHLETE_AGENT_ROLE=builder CLAUDE_CODE_SILENT_TURN_REMINDER=0 'claude' '--append-system-prompt' 'The user does not read this chat. Write no text between tool calls; end each turn with at most one line. Reports go to the grill session via SendMessage.' '--strict-mcp-config' '--mcp-config=${realpathSync(dir)}/.mcp.json' '--disallowedTools=${DENIED_TOOLS}'\n`,
    );
    expect(existsSync(join(dir, '.cache/claude-tmp'))).toBe(true);
  });

  it('runs a one-shot command outside tmux with the temp dir under the home folder', () => {
    const printer = join(dir, 'printer');
    writeFileSync(printer, `#!/bin/sh\nprintf '%s' "$CLAUDE_CODE_TMPDIR"\n`, { mode: 0o755 });

    const result = run(['run', 'claude', printer, '--version'], undefined, { HOME: dir });

    expect(result.stdout).toBe(`${dir}/.cache/claude-tmp`);
  });

  const SSH_ENV = {
    SSH_CONNECTION: '10.0.0.2 5000 10.0.0.1 22',
    SSH_CLIENT: '10.0.0.2 5000 22',
    SSH_TTY: '/dev/pts/9',
  };

  it.skipIf(!hasTmux)('starts the agent without the SSH variables of the launching process', async () => {
    const agent = `claude-ssh-${process.pid}`;
    const scoped = `${agent}@${basename(dir)}`;
    const dispatch = `dispatch-ssh-${process.pid}`;
    const started = join(dir, 'started.log');
    const fakeAgent = join(dir, 'fake-agent.sh');
    writeFileSync(
      fakeAgent,
      `env | grep -E '^SSH_(CONNECTION|CLIENT|TTY)=' > ${started}; echo done >> ${started}; exec cat\n`,
    );

    try {
      const result = run(['run', agent, 'sh', fakeAgent], undefined, {
        HOME: dir,
        AGENT_MAILBOX_DISPATCH_SESSION: dispatch,
        ...SSH_ENV,
      });

      expect(result.status).toBe(0);
      await expect
        .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
        .toBe('done\n');
    } finally {
      [scoped, dispatch].forEach((name) => spawnSync('tmux', ['kill-session', '-t', `=${name}`]));
    }
  });

  it.skipIf(!hasTmux)(
    'restarts the agent without the SSH variables of the restarting process',
    async () => {
      const agent = `claude-sshr-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const started = join(dir, 'started.log');
      const fakeAgent = fakeAgentPath();
      writeFileSync(
        fakeAgent,
        `#!/bin/sh\nenv | grep -E '^SSH_(CONNECTION|CLIENT|TTY)=' > ${started}; echo done >> ${started}; exec cat\n`,
        {
          mode: 0o755,
        },
      );

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'read line']);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', fakeAgent]);

      try {
        run(['restart', agent, '--now', '--after', '0', '--process', 'resume'], undefined, {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
          HOME: dir,
          ...SSH_ENV,
        });

        await expect
          .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
          .toBe('done\n');
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    30_000,
  );

  const GUI_ENV = { WAYLAND_DISPLAY: 'wayland-fake', DISPLAY: ':fake', XDG_SESSION_TYPE: 'wayland' };
  const callerWithoutGui = { WAYLAND_DISPLAY: '', DISPLAY: '', XDG_SESSION_TYPE: 'tty' };
  const grepGui = (started: string) =>
    `env | grep -E '^(WAYLAND_DISPLAY|DISPLAY|XDG_SESSION_TYPE)=' | sort > ${started}; echo done >> ${started}; exec cat`;
  const expectedGui = 'DISPLAY=:fake\nWAYLAND_DISPLAY=wayland-fake\nXDG_SESSION_TYPE=wayland\ndone\n';
  const setTmuxGui = () =>
    Object.entries(GUI_ENV).forEach(([name, value]) => spawnSync('tmux', ['set-environment', '-g', name, value]));
  const unsetTmuxGui = () =>
    Object.keys(GUI_ENV).forEach((name) => spawnSync('tmux', ['set-environment', '-g', '-u', name]));

  it.skipIf(!hasTmux)('starts the agent with the GUI variables of the tmux global environment', async () => {
    const agent = `claude-gui-${process.pid}`;
    const scoped = `${agent}@${basename(dir)}`;
    const dispatch = `dispatch-gui-${process.pid}`;
    const started = join(dir, 'started.log');
    const fakeAgent = join(dir, 'fake-agent.sh');
    writeFileSync(fakeAgent, `${grepGui(started)}\n`);
    setTmuxGui();

    try {
      const result = run(['run', agent, 'sh', fakeAgent], undefined, {
        HOME: dir,
        AGENT_MAILBOX_DISPATCH_SESSION: dispatch,
        ...callerWithoutGui,
      });

      expect(result.status).toBe(0);
      await expect
        .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
        .toBe(expectedGui);
    } finally {
      [scoped, dispatch].forEach((name) => spawnSync('tmux', ['kill-session', '-t', `=${name}`]));
      unsetTmuxGui();
    }
  });

  it.skipIf(!hasTmux)(
    'restarts the agent with the GUI variables of the tmux global environment',
    async () => {
      const agent = `claude-guir-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const started = join(dir, 'started.log');
      const fakeAgent = fakeAgentPath();
      writeFileSync(fakeAgent, `#!/bin/sh\n${grepGui(started)}\n`, { mode: 0o755 });
      setTmuxGui();

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, 'read line']);
      spawnSync('tmux', ['set-option', '-t', `=${scoped}:`, '@ethlete_command', fakeAgent]);

      try {
        run(['restart', agent, '--now', '--after', '0', '--process', 'resume'], undefined, {
          TMUX_PANE: paneOf(scoped),
          SHELL: 'sh',
          HOME: dir,
          ...callerWithoutGui,
        });

        await expect
          .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
          .toBe(expectedGui);
      } finally {
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
        unsetTmuxGui();
      }
    },
    30_000,
  );

  it.skipIf(!hasTmux)('starts the agent in a detached tmux session when run has no terminal', async () => {
    const agent = `claude-notty-${process.pid}`;
    const scoped = `${agent}@${basename(dir)}`;
    const dispatch = `dispatch-notty-${process.pid}`;
    const started = join(dir, 'started.log');
    const fakeAgent = join(dir, 'fake-agent.sh');
    writeFileSync(fakeAgent, `printf '%s\\n' "$*" > ${started}; exec cat\n`);

    try {
      const result = run(['run', agent, 'sh', fakeAgent, 'do it'], undefined, {
        HOME: dir,
        AGENT_MAILBOX_DISPATCH_SESSION: dispatch,
      });

      expect(result.status).toBe(0);
      expect(result.stdout).toContain(`Started ${scoped}`);
      await expect
        .poll(() => (existsSync(started) ? readFileSync(started, 'utf8') : ''), { timeout: 5_000, interval: 250 })
        .toBe('do it\n');
      expect(spawnSync('tmux', ['has-session', '-t', `=${scoped}`]).status).toBe(0);
    } finally {
      [scoped, dispatch].forEach((name) => spawnSync('tmux', ['kill-session', '-t', `=${name}`]));
    }
  });

  it('adds no system prompt for another program and rejects an unknown role', () => {
    expect(run(['run', 'codex', 'codex', '--role', 'builder', '--dry-run'], undefined, { HOME: dir }).stdout).toBe(
      `CLAUDE_CODE_TMPDIR='${dir}/.cache/claude-tmp' CLAUDE_CONFIG_DIR='${dir}/claude' ETHLETE_AGENT_ROLE=builder CLAUDE_CODE_SILENT_TURN_REMINDER=0 'codex'\n`,
    );
    expect(run(['run', 'claude', 'claude', '--role', 'x', '--dry-run']).status).toBe(1);
  });

  it.skipIf(!hasTmux)('starts and stops the tmux sessions for up and down', () => {
    const suffix = process.pid;
    const dispatchSession = `mailbox-dispatch-${suffix}`;
    const agent = `mailbox-agent-${suffix}`;
    const scoped = `${agent}@${basename(dir)}`;
    const env = {
      ...process.env,
      AGENT_MAILBOX: join(dir, 'mailbox.jsonl'),
      AGENT_MAILBOX_DISPATCH_SESSION: dispatchSession,
    };
    const has = (name: string) => spawnSync('tmux', ['has-session', '-t', `=${name}`]).status === 0;
    const mailbox = (...args: string[]) => spawnSync('node', [SCRIPT, ...args], { cwd: dir, env, encoding: 'utf8' });

    try {
      expect(mailbox('up', `${agent}=cat`).stdout).toContain(`Started ${scoped}`);
      expect(has(scoped)).toBe(true);
      expect(has(dispatchSession)).toBe(true);
      expect(mailbox('up', `${agent}=cat`).stdout).toContain(`Session ${scoped} already runs.`);

      mailbox('down', agent);

      expect(has(scoped)).toBe(false);
      expect(has(dispatchSession)).toBe(false);
    } finally {
      spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      spawnSync('tmux', ['kill-session', '-t', `=${dispatchSession}`]);
    }
  });

  it.skipIf(!hasTmux)(
    'wakes the repo-scoped session of the recipient',
    async () => {
      const agent = `mailbox-scoped-${process.pid}`;
      const scoped = `${agent}@${basename(dir)}`;
      const log = join(dir, 'pane.log');

      spawnSync('tmux', ['new-session', '-d', '-s', scoped, `cat > ${log}`]);

      const dispatch = spawn('node', [SCRIPT, 'dispatch'], {
        cwd: dir,
        env: { ...process.env, AGENT_MAILBOX: join(dir, 'mailbox.jsonl') },
      });

      try {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        run(['send', 'codex', '--to', agent, 'hello']);
        await new Promise((resolve) => setTimeout(resolve, 4500));

        expect(readFileSync(log, 'utf8')).toBe('Mailbox message from codex: hello\n');
      } finally {
        dispatch.kill();
        spawnSync('tmux', ['kill-session', '-t', `=${scoped}`]);
      }
    },
    10000,
  );
});
