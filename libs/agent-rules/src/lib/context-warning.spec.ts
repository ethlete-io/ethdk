import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { basename, join, resolve } from 'path';
import { randomUUID } from 'crypto';
import { describe, expect, it } from 'vitest';

type RunHookOptions = {
  model: string;
  prompt?: string;
  sessionId?: string;
  threadId?: string;
  threadSource?: 'subagent' | 'user';
  tokens: number;
  window: number;
};

const hookPath = resolve(__dirname, '../../content/hooks/context-warning.py');

const runHook = (options: RunHookOptions) => {
  const {
    model,
    prompt,
    sessionId = randomUUID(),
    threadId = randomUUID(),
    threadSource = 'user',
    tokens,
    window,
  } = options;
  const root = mkdtempSync(join(tmpdir(), 'agent-rules-context-warning-'));
  const transcriptPath = join(root, 'rollout.jsonl');
  const transcript = [
    {
      type: 'session_meta',
      payload: {
        id: threadId,
        session_id: sessionId,
        thread_source: threadSource,
        ...(threadSource === 'subagent'
          ? { source: { subagent: { thread_spawn: { parent_thread_id: sessionId } } } }
          : { source: 'cli' }),
      },
    },
    { payload: { model } },
    { payload: { last_token_usage: { total_tokens: tokens }, model_context_window: window } },
  ];

  writeFileSync(transcriptPath, transcript.map((entry) => JSON.stringify(entry)).join('\n'), 'utf8');

  return execFileSync('python3', [hookPath, '--agent', 'codex'], {
    encoding: 'utf8',
    input: JSON.stringify({ cwd: root, prompt, session_id: sessionId, transcript_path: transcriptPath }),
  });
};

type RunClaudeHookOptions = {
  agentId?: string;
  env?: Record<string, string>;
  event?: string;
  model?: string;
  permissionMode?: string;
  prompt?: string;
  sessionId?: string;
  setup?: (root: string) => Record<string, string>;
  tokens: number;
  turn?: object[];
  withTranscript?: boolean;
};

const runClaudeHook = (options: RunClaudeHookOptions) => {
  const {
    agentId,
    env = {},
    event,
    model = 'claude-opus-5',
    permissionMode = 'auto',
    prompt,
    sessionId = randomUUID(),
    setup,
    tokens,
    turn = [],
    withTranscript = true,
  } = options;
  const root = mkdtempSync(join(tmpdir(), 'agent-rules-context-warning-'));
  const transcriptPath = join(root, 'transcript.jsonl');
  const setupEnv = setup?.(root) ?? {};

  if (withTranscript) {
    writeFileSync(
      transcriptPath,
      [...turn, { type: 'assistant', message: { model, usage: { input_tokens: tokens } } }]
        .map((entry) => `${JSON.stringify(entry)}\n`)
        .join(''),
      'utf8',
    );
  }

  const output = execFileSync('python3', [hookPath, '--agent', 'claude'], {
    encoding: 'utf8',
    env: { ...process.env, TMUX: '', TMUX_PANE: '', ...env, ...setupEnv },
    input: JSON.stringify({
      cwd: root,
      ...(agentId ? { agent_id: agentId } : {}),
      ...(event ? { hook_event_name: event } : {}),
      permission_mode: permissionMode,
      ...(prompt ? { prompt } : {}),
      session_id: sessionId,
      transcript_path: transcriptPath,
    }),
  });

  return output ? (JSON.parse(output) as ClaudeHookOutput) : null;
};

type ClaudeHookOutput = {
  hookSpecificOutput: { additionalContext: string; hookEventName: string };
  systemMessage?: string;
};

describe('context-warning Codex limits', () => {
  it.each(['gpt-5.6-sol', 'gpt-5.5', 'gpt-5.4'])('uses the 272k pricing boundary for %s', (model) => {
    const output = runHook({ model, tokens: 200_000, window: 1_050_000 });

    expect(output).toContain('~200k/272k long-context pricing boundary');
  });

  it.each(['gpt-6.1-sol', 'gpt-6.1-terra'])('uses the 500k pricing boundary for %s', (model) => {
    const output = runHook({ model, tokens: 400_000, window: 1_050_000 });

    expect(output).toContain('~400k/500k long-context pricing boundary');
  });

  it('uses the reported window for GPT-5.4 mini', () => {
    const output = runHook({ model: 'gpt-5.4-mini', tokens: 200_000, window: 400_000 });

    expect(output).toBe('');
  });

  it('identifies sub-agent pressure without telling the main agent to hand off', () => {
    const output = runHook({
      model: 'gpt-5.6-sol',
      threadSource: 'subagent',
      tokens: 240_000,
      window: 1_050_000,
    });

    expect(output).toContain('Sub-agent');
    expect(output).toContain('Hand back now');
    expect(output).toContain('report to the parent');
    expect(output).not.toContain('Tell the user:');
  });

  it('tracks warning tiers independently for root and sub-agent threads in one session', () => {
    const sessionId = randomUUID();
    const subagentOutput = runHook({
      model: 'gpt-5.6-sol',
      sessionId,
      threadId: randomUUID(),
      threadSource: 'subagent',
      tokens: 240_000,
      window: 1_050_000,
    });
    const rootOutput = runHook({
      model: 'gpt-5.6-sol',
      sessionId,
      threadId: randomUUID(),
      tokens: 240_000,
      window: 1_050_000,
    });

    expect(subagentOutput).not.toBe('');
    expect(rootOutput).toContain('Tell the user:');
  });
});

describe('context-warning line length', () => {
  it.each([150_000, 175_000, 195_000])('keeps the %i-token line to one line of at most 200 chars', (tokens) => {
    const context = runClaudeHook({ permissionMode: 'default', tokens })?.hookSpecificOutput.additionalContext ?? '';

    expect(context).not.toContain('\n');
    expect(context.length).toBeLessThanOrEqual(200);
    expect(context.length).toBeGreaterThan(0);
  });
});

describe('context-warning handoff mode', () => {
  it('turns handoff mode on at the warn tier and says how to work under it', () => {
    const output = runClaudeHook({ tokens: 150_000 });

    expect(output?.hookSpecificOutput.additionalContext).toContain('~150k/200k');
    expect(output?.hookSpecificOutput.additionalContext).toContain('(75%)');
    expect(output?.hookSpecificOutput.additionalContext).toContain('Commit in slices');
    expect(output?.systemMessage).toBeUndefined();
  });

  it('offers the finish-first choice at the critical tier in auto mode', () => {
    const context = runClaudeHook({ tokens: 175_000 })?.hookSpecificOutput.additionalContext ?? '';

    expect(context).toContain('finish if every step fits, else run /');
    expect(context).toContain('save mode now');
  });

  it('offers the same choice at the critical tier without auto mode', () => {
    const context =
      runClaudeHook({ permissionMode: 'default', tokens: 175_000 })?.hookSpecificOutput.additionalContext ?? '';

    expect(context).toContain('Finish if every step fits, else hand off with /');
  });

  describe('in a tmux pane', () => {
    const run = (
      tokens: number,
      options: { session?: string; skill?: boolean; pane?: boolean; skillsDir?: string } = {},
    ) => {
      const { session = 'claude@<repo>', skill = true, pane = true, skillsDir = '.agents/skills' } = options;

      const output = runClaudeHook({
        env: pane ? { TMUX_PANE: '%7' } : {},
        permissionMode: 'default',
        setup: (root) => {
          const bin = join(root, 'bin');
          if (skill) {
            mkdirSync(join(root, skillsDir, 'ethlete-agent-sessions'), { recursive: true });
            writeFileSync(join(root, skillsDir, 'ethlete-agent-sessions/agent-sessions.mjs'), '');
          }
          mkdirSync(bin);
          writeFileSync(join(bin, 'tmux'), `#!/bin/sh\necho '${session.replace('<repo>', basename(root))}'\n`, {
            mode: 0o755,
          });
          return { PATH: `${bin}:${process.env['PATH']}` };
        },
        tokens,
      });

      return output?.hookSpecificOutput.additionalContext ?? '';
    };

    it('tells the agent to restart itself instead of asking the user to clear (recommend text)', () => {
      const context = run(175_000);

      expect(context).toContain(
        'node .agents/skills/ethlete-agent-sessions/agent-sessions.mjs restart claude "/ethlete-handoff resume <slug>"',
      );
      expect(context).toContain('never ask the user to clear');
      expect(context).not.toContain('hand off with /');
    });

    it('keeps a self-restart line to one line', () => {
      expect(run(175_000)).not.toContain('\n');
      expect(run(175_000).length).toBeLessThanOrEqual(250);
    });

    it('finds the agent-sessions script under .claude/skills', () => {
      expect(run(175_000, { skillsDir: '.claude/skills' })).toContain(
        'node .claude/skills/ethlete-agent-sessions/agent-sessions.mjs restart claude "/ethlete-handoff resume <slug>"',
      );
    });

    it('keeps the user-directed texts without the skill, without TMUX_PANE', () => {
      expect(run(175_000, { skill: false })).toContain('hand off with /');
      expect(run(175_000, { pane: false })).toContain('hand off with /');
      expect(run(175_000, { pane: false })).not.toContain('never ask the user to clear');
    });

    it('passes a session name that is not suffixed with the repo as the own name', () => {
      expect(run(175_000, { session: 'some-other-session' })).toContain(
        'restart some-other-session "/ethlete-handoff resume <slug>"',
      );
    });
  });

  it('takes the choice away at the final tier', () => {
    const context = runClaudeHook({ tokens: 195_000 })?.hookSpecificOutput.additionalContext ?? '';

    expect(context).toContain('withdrawn');
    expect(context).not.toContain('Finish if every step fits');
  });

  it('warns once per tier and stays silent on later prompts of the same tier', () => {
    const sessionId = randomUUID();

    runClaudeHook({ sessionId, tokens: 150_000 });

    expect(runClaudeHook({ sessionId, tokens: 155_000 })).toBeNull();
  });

  it('stays silent below the warn tier', () => {
    expect(runClaudeHook({ tokens: 100_000 })).toBeNull();
  });

  it('warns a sub-agent once per tier', () => {
    const sessionId = randomUUID();
    const threadId = randomUUID();
    const options = { model: 'gpt-5.6-sol', sessionId, threadId, threadSource: 'subagent', window: 1_050_000 } as const;

    runHook({ ...options, tokens: 200_000 });

    expect(runHook({ ...options, tokens: 205_000 })).toBe('');
  });
});

describe('context-warning mid-run delivery', () => {
  it('states the budget at session start, before a transcript exists', () => {
    const context =
      runClaudeHook({ event: 'SessionStart', tokens: 0, withTranscript: false })?.hookSpecificOutput
        .additionalContext ?? '';

    expect(context).toContain('Context budget 200k tokens');
    expect(context).toContain('Warnings at 70/85/95%');
    expect(context.length).toBeLessThanOrEqual(200);
  });

  it('says the same at session start once the model is known', () => {
    const context = runClaudeHook({ event: 'SessionStart', tokens: 1_000 })?.hookSpecificOutput.additionalContext ?? '';

    expect(context).toContain('Context budget 200k tokens');
  });

  it('warns on a tool batch, so a run with no user prompt still learns its token count', () => {
    const output = runClaudeHook({ event: 'PostToolBatch', tokens: 150_000 });

    expect(output?.hookSpecificOutput.hookEventName).toBe('PostToolBatch');
    expect(output?.hookSpecificOutput.additionalContext).toContain('Commit in slices');
  });

  it('warns once per tier on tool batches, not on every batch', () => {
    const sessionId = randomUUID();

    runClaudeHook({ event: 'PostToolBatch', sessionId, tokens: 150_000 });

    expect(runClaudeHook({ event: 'PostToolBatch', sessionId, tokens: 155_000 })).toBeNull();
  });
});

type RunSubagentHookOptions = {
  agentId?: string;
  event: string;
  explicitPath?: boolean;
  parentTokens?: number;
  sessionId?: string;
  tokens: number;
};

const sidechainUsage = (tokens: number) => ({
  type: 'assistant',
  isSidechain: true,
  message: { model: 'claude-opus-5-5', usage: { input_tokens: 2, cache_read_input_tokens: tokens - 2 } },
});

/** Writes the layout Claude Code uses: `<session>.jsonl` and `<session>/subagents/agent-<id>.jsonl`. */
const runSubagentHook = (options: RunSubagentHookOptions) => {
  const {
    agentId = 'a22eb5154231d1ae9',
    event,
    explicitPath = false,
    parentTokens = 20_000,
    sessionId = randomUUID(),
    tokens,
  } = options;
  const root = mkdtempSync(join(tmpdir(), 'agent-rules-context-warning-'));
  const transcriptPath = join(root, `${sessionId}.jsonl`);
  const subagentDir = join(root, sessionId, 'subagents');
  const agentTranscriptPath = join(subagentDir, `agent-${agentId}.jsonl`);

  mkdirSync(subagentDir, { recursive: true });
  writeFileSync(
    transcriptPath,
    `${JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-5-5', usage: { input_tokens: parentTokens } } })}\n`,
    'utf8',
  );
  writeFileSync(agentTranscriptPath, `${JSON.stringify(sidechainUsage(tokens))}\n`, 'utf8');

  const output = execFileSync('python3', [hookPath, '--agent', 'claude'], {
    encoding: 'utf8',
    input: JSON.stringify({
      cwd: root,
      agent_id: agentId,
      agent_type: 'general-purpose',
      hook_event_name: event,
      permission_mode: 'auto',
      session_id: sessionId,
      transcript_path: transcriptPath,
      ...(explicitPath ? { agent_transcript_path: agentTranscriptPath } : {}),
    }),
  });

  return output ? (JSON.parse(output) as ClaudeHookOutput & { decision?: string; reason?: string }) : null;
};

describe('context-warning inside a sub-agent', () => {
  it("warns on a tool batch from the sub-agent's own transcript, not the parent's", () => {
    const context =
      runSubagentHook({ event: 'PostToolBatch', parentTokens: 20_000, tokens: 150_000 })?.hookSpecificOutput
        .additionalContext ?? '';

    expect(context).toContain('Sub-agent ~150k/200k (75%)');
    expect(context).toContain('Hand back now');
  });

  it('a sub-agent over 150k gets the hand-back line', () => {
    const context =
      runSubagentHook({ event: 'PostToolBatch', tokens: 160_000 })?.hookSpecificOutput.additionalContext ?? '';

    expect(context).toContain('Hand back now');
    expect(context).toContain('Sub-agent ~160k/200k (80%)');
  });

  it('warns early at 120k and hands back at 150k', () => {
    expect(
      runSubagentHook({ event: 'PostToolBatch', tokens: 125_000 })?.hookSpecificOutput.additionalContext,
    ).toContain('Hand back at ~150k');
    expect(runSubagentHook({ event: 'PostToolBatch', tokens: 110_000 })).toBeNull();
  });

  it('blocks the end of a sub-agent run at 150k', () => {
    expect(runSubagentHook({ event: 'SubagentStop', explicitPath: true, tokens: 150_000 })?.decision).toBe('block');
  });

  it('stays silent while the sub-agent is small, however large the parent is', () => {
    expect(runSubagentHook({ event: 'PostToolBatch', parentTokens: 190_000, tokens: 40_000 })).toBeNull();
  });

  it('tells the sub-agent at the critical tier to commit and hand back its remaining steps', () => {
    const context =
      runSubagentHook({ event: 'PostToolBatch', tokens: 175_000 })?.hookSpecificOutput.additionalContext ?? '';

    expect(context).toContain('finish the atomic edit');
    expect(context).toContain('commit');
    expect(context).toContain('exact remaining steps');
    expect(context).not.toContain('/handoff');
  });

  it('warns once per tier per sub-agent', () => {
    const sessionId = randomUUID();

    runSubagentHook({ event: 'PostToolBatch', sessionId, tokens: 150_000 });

    expect(runSubagentHook({ event: 'PostToolBatch', sessionId, tokens: 155_000 })).toBeNull();
  });

  it('blocks the end of a sub-agent run over the critical tier with the hand-back instruction', () => {
    const output = runSubagentHook({ event: 'SubagentStop', explicitPath: true, tokens: 175_000 });

    expect(output?.decision).toBe('block');
    expect(output?.reason).toContain('Hand back: no more task work');
    expect(output?.reason).toContain('exact remaining steps');
  });

  it('blocks the end of a sub-agent run once per tier, so the run can still end', () => {
    const sessionId = randomUUID();

    runSubagentHook({ event: 'SubagentStop', sessionId, tokens: 175_000 });

    expect(runSubagentHook({ event: 'SubagentStop', sessionId, tokens: 176_000 })).toBeNull();
  });

  it('lets a sub-agent run end below the critical tier', () => {
    expect(runSubagentHook({ event: 'SubagentStop', tokens: 140_000 })).toBeNull();
  });

  it('ignores SubagentStop in the main thread', () => {
    expect(runClaudeHook({ event: 'SubagentStop', tokens: 195_000 })).toBeNull();
  });
});

describe('context-warning end of turn', () => {
  it('lets a turn end below the critical tier', () => {
    expect(runClaudeHook({ event: 'Stop', tokens: 150_000 })).toBeNull();
  });

  it('emits no systemMessage for Claude', () => {
    expect(runClaudeHook({ event: 'Stop', tokens: 175_000 })?.systemMessage).toBeUndefined();
  });

  it('demands a named choice of three when a turn ends over the critical tier', () => {
    const output = runClaudeHook({ event: 'Stop', tokens: 175_000 });
    const context = output?.hookSpecificOutput.additionalContext ?? '';

    expect(output?.hookSpecificOutput.hookEventName).toBe('Stop');
    expect(context).toContain('finish the task, hand off with /');
    expect(context).toContain('cross the limit on purpose');
    expect(context.length).toBeLessThanOrEqual(200);
  });

  it('withdraws the finish option at the final tier but keeps the deliberate crossing', () => {
    const context = runClaudeHook({ event: 'Stop', tokens: 195_000 })?.hookSpecificOutput.additionalContext ?? '';

    expect(context).toContain('finish withdrawn');
    expect(context).not.toContain('finish the task');
    expect(context).toContain('cross the limit on purpose');
  });

  it('demands the choice once per tier, so a turn can still end', () => {
    const sessionId = randomUUID();

    runClaudeHook({ event: 'Stop', sessionId, tokens: 175_000 });

    expect(runClaudeHook({ event: 'Stop', sessionId, tokens: 176_000 })).toBeNull();
  });

  it('demands the choice again once the next tier is crossed', () => {
    const sessionId = randomUUID();

    runClaudeHook({ event: 'Stop', sessionId, tokens: 175_000 });

    expect(runClaudeHook({ event: 'Stop', sessionId, tokens: 195_000 })).not.toBeNull();
  });

  it('still demands a choice at the end of a turn that a tool batch already warned about', () => {
    const sessionId = randomUUID();

    runClaudeHook({ event: 'PostToolBatch', permissionMode: 'default', sessionId, tokens: 175_000 });

    expect(runClaudeHook({ event: 'Stop', permissionMode: 'default', sessionId, tokens: 176_000 })).not.toBeNull();
  });
});

const humanPrompt = (content: string) => ({
  type: 'user',
  origin: { kind: 'human' },
  message: { role: 'user', content },
});
const toolUse = (name: string, input: object) => ({
  type: 'assistant',
  message: { content: [{ type: 'tool_use', name, input }] },
});
const slashCommand = (args: string) =>
  humanPrompt(
    `<command-message>handoff</command-message>\n<command-name>/handoff</command-name>\n<command-args>${args}</command-args>`,
  );

describe('context-warning during a handoff', () => {
  it('stays silent on the prompt and at the end of a turn that requested a handoff', () => {
    const sessionId = randomUUID();

    expect(
      runClaudeHook({ event: 'UserPromptSubmit', prompt: '/handoff my-task', sessionId, tokens: 175_000 }),
    ).toBeNull();
    expect(runClaudeHook({ event: 'PostToolBatch', sessionId, tokens: 176_000 })).toBeNull();
    expect(runClaudeHook({ event: 'Stop', sessionId, tokens: 195_000 })).toBeNull();
  });

  it('re-arms on the next prompt', () => {
    const sessionId = randomUUID();
    const permissionMode = 'default';

    runClaudeHook({ event: 'UserPromptSubmit', prompt: '/handoff', permissionMode, sessionId, tokens: 175_000 });
    runClaudeHook({ event: 'UserPromptSubmit', prompt: 'next task', permissionMode, sessionId, tokens: 176_000 });

    expect(runClaudeHook({ event: 'Stop', permissionMode, sessionId, tokens: 177_000 })).not.toBeNull();
  });

  it('keeps warning a session that resumes from a handoff', () => {
    const sessionId = randomUUID();
    const permissionMode = 'default';

    expect(
      runClaudeHook({
        event: 'UserPromptSubmit',
        prompt: '/handoff resume my-task',
        permissionMode,
        sessionId,
        tokens: 175_000,
      }),
    ).not.toBeNull();
    expect(
      runClaudeHook({
        event: 'Stop',
        permissionMode,
        sessionId,
        tokens: 176_000,
        turn: [slashCommand('resume my-task')],
      }),
    ).not.toBeNull();
  });

  it('reads the handoff request from the transcript', () => {
    expect(runClaudeHook({ event: 'Stop', tokens: 175_000, turn: [slashCommand('my-task')] })).toBeNull();
  });

  it('stays silent for the rest of a turn that invoked the skill or wrote a handoff file', () => {
    const skill = toolUse('Skill', { skill: 'handoff', args: 'my-task' });
    const write = toolUse('Write', { file_path: '/repo/.claude/handoffs/my-task.md', content: '' });

    expect(runClaudeHook({ event: 'Stop', tokens: 175_000, turn: [humanPrompt('fix it'), skill] })).toBeNull();
    expect(runClaudeHook({ event: 'Stop', tokens: 175_000, turn: [humanPrompt('fix it'), write] })).toBeNull();
    expect(
      runClaudeHook({ event: 'Stop', tokens: 175_000, turn: [humanPrompt('fix it'), write, humanPrompt('go on')] }),
    ).not.toBeNull();
  });

  it('stays silent at the end of a turn whose auto-mode save it ordered', () => {
    const sessionId = randomUUID();

    expect(
      runClaudeHook({ event: 'PostToolBatch', sessionId, tokens: 175_000 })?.hookSpecificOutput.additionalContext,
    ).toContain('save mode now');
    expect(runClaudeHook({ event: 'Stop', sessionId, tokens: 195_000 })).toBeNull();
  });

  it('stays silent on a Codex handoff prompt', () => {
    const options = { model: 'gpt-5.6-sol', tokens: 240_000, window: 1_050_000 } as const;

    expect(runHook({ ...options, prompt: 'handoff my-task' })).toBe('');
    expect(runHook({ ...options, prompt: 'handoff resume my-task' })).toContain('Tell the user:');
  });
});
