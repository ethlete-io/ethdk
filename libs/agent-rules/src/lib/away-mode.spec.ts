import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { describe, expect, it } from 'vitest';

const hookPath = resolve(__dirname, '../../content/hooks/away-mode.py');
const gitEnv = { ...process.env, GIT_DIR: undefined, GIT_INDEX_FILE: undefined, GIT_WORK_TREE: undefined };
const SESSION = 'session-1';
const SUFFIX = ' [typed by agent-sessions]';
const config = { awayMode: { skills: ['doc-agent'], thresholdMinutes: 15 } };

type State = { active: boolean; lastHumanInput: string | null; away: boolean };

const setup = (options: { config?: Record<string, unknown>; localConfig?: Record<string, unknown>; git?: boolean }) => {
  const { git = true } = options;
  const root = mkdtempSync(join(tmpdir(), 'agent-rules-away-mode-'));

  if (git) execFileSync('git', ['init', '-q', '-b', 'main', root], { env: gitEnv });
  if (options.config) writeFileSync(join(root, 'ethlete-agents.config.json'), JSON.stringify(options.config), 'utf8');
  if (options.localConfig) {
    writeFileSync(join(root, 'ethlete-agents.config.local.json'), JSON.stringify(options.localConfig), 'utf8');
  }

  const statePath = join(root, '.git', 'ethlete', 'away', `${SESSION}.json`);

  return {
    root,
    statePath,
    state: () => (existsSync(statePath) ? (JSON.parse(readFileSync(statePath, 'utf8')) as State) : null),
    writeState: (state: State) => {
      mkdirSync(join(root, '.git', 'ethlete', 'away'), { recursive: true });
      writeFileSync(statePath, JSON.stringify(state), 'utf8');
    },
    loadSkill: (skill: string) => {
      execFileSync('python3', [hookPath, '--agent', 'claude'], {
        encoding: 'utf8',
        env: { ...process.env, CLAUDE_PROJECT_DIR: root },
        input: JSON.stringify({
          cwd: root,
          hook_event_name: 'PostToolUse',
          session_id: SESSION,
          tool_name: 'Skill',
          tool_input: { skill },
        }),
      });
    },
    createCron: (prompt: string) => {
      execFileSync('python3', [hookPath, '--agent', 'claude'], {
        encoding: 'utf8',
        env: { ...process.env, CLAUDE_PROJECT_DIR: root },
        input: JSON.stringify({
          cwd: root,
          hook_event_name: 'PostToolUse',
          session_id: SESSION,
          tool_name: 'CronCreate',
          tool_input: { cron: '*/30 * * * *', prompt },
        }),
      });
    },
    send: (prompt: string, transcriptPath?: string) => {
      const output = execFileSync('python3', [hookPath, '--agent', 'claude'], {
        encoding: 'utf8',
        env: { ...process.env, CLAUDE_PROJECT_DIR: root },
        input: JSON.stringify({
          cwd: root,
          hook_event_name: 'UserPromptSubmit',
          session_id: SESSION,
          prompt,
          transcript_path: transcriptPath,
        }),
      });

      if (!output.trim()) return null;

      const parsed = JSON.parse(output) as { hookSpecificOutput: { additionalContext: string } };

      return parsed.hookSpecificOutput.additionalContext;
    },
  };
};

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const MAILBOX = 'Mailbox message from builder: question';

const cronTranscript = resolve(__dirname, 'fixtures/away-mode-cron-transcript.jsonl');
const cronPrompt = (
  JSON.parse(readFileSync(cronTranscript, 'utf8').split('\n')[1] ?? '') as { message: { content: string } }
).message.content;

const resumedTranscript = resolve(__dirname, 'fixtures/away-mode-resumed-cron-transcript.jsonl');
const resumedPrompt = readFileSync(resolve(__dirname, 'fixtures/away-mode-resumed-cron-prompt.txt'), 'utf8');

const carriedTranscript = resolve(__dirname, 'fixtures/away-mode-carried-cron-transcript.jsonl');
const carriedPrompt = readFileSync(resolve(__dirname, 'fixtures/away-mode-carried-cron-prompt.txt'), 'utf8');

const DOC_WAKEUP =
  'Doc-session wake-up: read the builder pane (tmux capture-pane on the builder from ListAgents); wake it if idle with open rows; `gh run list --branch next -L 5`, add a QUEUE row for a new red; one German status line.';
const transcriptBeforeFire = () => {
  const dir = mkdtempSync(join(tmpdir(), 'agent-rules-away-mode-transcript-'));
  const path = join(dir, 'session.jsonl');
  const lines = [
    { type: 'user', message: { role: 'user', content: 'check the queue' }, uuid: 'u1' },
    { type: 'assistant', message: { role: 'assistant', content: 'done' }, uuid: 'a1' },
    { type: 'system', subtype: 'stop_hook_summary', uuid: 's1' },
    { type: 'system', subtype: 'turn_duration', uuid: 's2' },
  ];

  writeFileSync(path, lines.map((line) => JSON.stringify(line)).join('\n') + '\n', 'utf8');

  return path;
};

describe('away-mode', () => {
  it('treats a recorded CronCreate prompt as not typed when the transcript has no fire entry yet', () => {
    const session = setup({ config });
    session.writeState({ active: true, lastHumanInput: minutesAgo(30), away: true });
    session.createCron(DOC_WAKEUP);

    const output = session.send(DOC_WAKEUP, transcriptBeforeFire());

    expect(output).not.toContain('The user is back');
    expect(output).toContain('The user is still away');
    expect(session.state()).toMatchObject({ away: true });
  });

  it('still counts a typed prompt after a CronCreate as human', () => {
    const session = setup({ config });
    session.writeState({ active: true, lastHumanInput: minutesAgo(30), away: true });
    session.createCron(DOC_WAKEUP);

    expect(session.send('what is the status?', transcriptBeforeFire())).toContain('The user is back');
  });

  it('keeps the session away and adds no report for a scheduled-task prompt after 30 min away', () => {
    const session = setup({ config });
    session.writeState({ active: true, lastHumanInput: minutesAgo(30), away: true });

    expect(session.send(cronPrompt, cronTranscript)).toContain('The user is still away');
    expect(session.state()).toMatchObject({ away: true });
    expect(session.state()?.lastHumanInput).not.toBeNull();
    expect(Date.now() - Date.parse(session.state()?.lastHumanInput ?? '')).toBeGreaterThan(29 * 60_000);
  });

  it('keeps a resumed session away on a cron fire that its state never recorded', () => {
    const session = setup({ config });
    session.writeState({ active: true, lastHumanInput: minutesAgo(30), away: true });

    const output = session.send(resumedPrompt, resumedTranscript);

    expect(output).not.toContain('The user is back');
    expect(output).toContain('The user is still away');
    expect(session.state()).toMatchObject({ away: true });
  });

  it('still counts a typed prompt in a resumed session as human', () => {
    const session = setup({ config });
    session.writeState({ active: true, lastHumanInput: minutesAgo(30), away: true });

    expect(session.send('what is the status?', resumedTranscript)).toContain('The user is back');
  });

  it('keeps a cleared session away on the first fire of a cron carried over from the old session', () => {
    const session = setup({ config });
    session.writeState({ active: true, lastHumanInput: minutesAgo(30), away: true });

    const output = session.send(carriedPrompt, carriedTranscript);

    expect(output).not.toContain('The user is back');
    expect(output).toContain('The user is still away');
    expect(session.state()).toMatchObject({ away: true });
  });

  it('still counts a typed prompt in a cleared session with carried crons as human', () => {
    const session = setup({ config });
    session.writeState({ active: true, lastHumanInput: minutesAgo(30), away: true });

    expect(session.send('what is the status?', carriedTranscript)).toContain('The user is back');
  });

  it('does nothing without config', () => {
    const session = setup({});

    expect(session.send('/doc-agent')).toBeNull();
    expect(session.state()).toBeNull();
  });

  it('activates on a prompt that invokes a configured skill', () => {
    const session = setup({ config });

    expect(session.send('hello')).toBeNull();
    expect(session.state()).toBeNull();
    expect(session.send('/doc-agent')).toBeNull();
    expect(session.state()).toMatchObject({ active: true, away: false });
    expect(session.state()?.lastHumanInput).toBeTruthy();
  });

  it('activates when the skill loads after a restart prompt with another handoff name', () => {
    const session = setup({ config });

    session.send(`/handoff resume doc-night-2026-11-26${SUFFIX}`);
    expect(session.state()).toBeNull();
    session.loadSkill('doc-agent');
    expect(session.state()).toMatchObject({ active: true, away: false, lastHumanInput: null });
    session.send('afk');
    expect(session.state()).toMatchObject({ active: true, away: true });
  });

  it('ignores a loaded skill that is not configured', () => {
    const session = setup({ config });

    session.loadSkill('handoff');
    expect(session.state()).toBeNull();
  });

  it('activates on a restart prompt without counting it as typed input', () => {
    const session = setup({ config });

    session.send(`/handoff resume doc-agent-2026-11-18${SUFFIX}`);

    expect(session.state()).toMatchObject({ active: true, away: false, lastHumanInput: null });
  });

  it('stays quiet for a mailbox prompt before the threshold', () => {
    const session = setup({ config });
    session.writeState({ active: true, lastHumanInput: minutesAgo(5), away: false });

    expect(session.send(MAILBOX)).toBeNull();
    expect(session.state()?.away).toBe(false);
  });

  it.each([
    ['a bare mailbox prompt', MAILBOX],
    [
      'a mailbox prompt wrapped as pasted content',
      '\n\n<pasted_content id="54a1">\nMailbox message from fifagg-frontend-00 (tmux claude@fifagg-frontend): SDK finding\n</pasted_content id="54a1">\n',
    ],
    [
      'a native subagent hand-back',
      'Another Claude session sent a message:\n<agent-message from="a2d1aa2350aaf18fa">\n[Subagent hand-back] The text below is the final report of a subagent this session delegated to.\n</agent-message>',
    ],
  ])('keeps the session away on %s', (_source, prompt) => {
    const session = setup({ config });
    const awayState = { active: true, lastHumanInput: minutesAgo(30), away: true };
    session.writeState(awayState);

    expect(session.send(prompt)).toContain('The user is still away');
    expect(session.state()).toEqual(awayState);
  });

  it('goes away on a mailbox prompt after the threshold, then reminds once per prompt', () => {
    const session = setup({ config });
    session.writeState({ active: true, lastHumanInput: minutesAgo(20), away: false });

    expect(session.send(MAILBOX)).toContain('The user is away (no typed input for 20 min)');
    expect(session.state()?.away).toBe(true);
    expect(session.send('<task-notification>done</task-notification>')).toContain('The user is still away');
  });

  it('tells the agent the user is back on typed input', () => {
    const session = setup({ config });
    session.writeState({ active: true, lastHumanInput: minutesAgo(30), away: true });

    expect(session.send('ok, here')).toContain('The user is back (typed input after 30 min away)');
    expect(session.state()).toMatchObject({ away: false });
    expect(session.send('next')).toBeNull();
  });

  it('does not refresh the timestamp on a prompt typed by agent-sessions', () => {
    const session = setup({ config });
    const last = minutesAgo(20);
    session.writeState({ active: true, lastHumanInput: last, away: false });

    session.send(`/handoff resume doc-agent-x${SUFFIX}`);

    expect(session.state()?.lastHumanInput).toBe(last);
  });

  describe('report on return', () => {
    const stub = (root: string, body: string) => {
      const file = join(root, 'report-stub.py');
      writeFileSync(file, body, 'utf8');
      return `python3 ${file}`;
    };

    it('appends the table for the time away', () => {
      const session = setup({ config });
      const since = minutesAgo(30);
      const reportCommand = stub(session.root, 'import sys\nprint("TABLE " + " ".join(sys.argv[1:]))\n');
      writeFileSync(
        join(session.root, 'ethlete-agents.config.json'),
        JSON.stringify({ awayMode: { ...config.awayMode, reportCommand } }),
        'utf8',
      );
      session.writeState({ active: true, lastHumanInput: since, away: true });

      const text = session.send('ok, here');

      expect(text).toContain('The user is back (typed input after 30 min away)');
      expect(text).toContain(`TABLE --since ${since}`);
    });

    it('keeps only the back message when the command fails', () => {
      const session = setup({ config });
      const reportCommand = stub(session.root, 'import sys\nprint("TABLE")\nsys.exit(1)\n');
      writeFileSync(
        join(session.root, 'ethlete-agents.config.json'),
        JSON.stringify({ awayMode: { ...config.awayMode, reportCommand } }),
        'utf8',
      );
      session.writeState({ active: true, lastHumanInput: minutesAgo(30), away: true });

      const text = session.send('ok, here');

      expect(text).toContain('The user is back');
      expect(text).not.toContain('TABLE');
    });

    it('keeps only the back message when the command is missing', () => {
      const session = setup({ config: { awayMode: { ...config.awayMode, reportCommand: 'no-such-binary-b613' } } });
      session.writeState({ active: true, lastHumanInput: minutesAgo(30), away: true });

      expect(session.send('ok, here')).not.toContain('report');
    });
  });

  it('marks the session away at once on afk, and back on the next typed input', () => {
    const session = setup({ config });
    session.writeState({ active: true, lastHumanInput: minutesAgo(1), away: false });

    expect(session.send('  AFK ')).toBeNull();
    expect(session.state()?.away).toBe(true);
    expect(session.send('back')).toContain('The user is back');
  });

  it('does nothing when the hook is disabled locally', () => {
    const session = setup({ config, localConfig: { disableHooks: ['away-mode'] } });

    expect(session.send('/doc-agent')).toBeNull();
    expect(session.state()).toBeNull();
  });

  it('lets the local config override the shared one', () => {
    const session = setup({ config, localConfig: { awayMode: { skills: ['other'], thresholdMinutes: 1 } } });

    expect(session.send('/doc-agent')).toBeNull();
    expect(session.state()).toBeNull();
    session.send('/other');
    expect(session.state()?.active).toBe(true);
  });

  it('does nothing outside a git repo', () => {
    const session = setup({ config, git: false });

    expect(session.send('/doc-agent')).toBeNull();
    expect(existsSync(join(session.root, '.git'))).toBe(false);
  });
});
