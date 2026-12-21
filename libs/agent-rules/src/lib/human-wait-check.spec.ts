import { execFileSync } from 'child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { describe, expect, it } from 'vitest';

const hookPath = resolve(__dirname, '../../content/hooks/human-wait-check.py');
const fixtureDir = resolve(__dirname, 'fixtures/human-wait-check');

const QUEUE = [
  '| ID | Zeile | Ziel | Stand | Wer |',
  '| --- | --- | --- | --- | --- |',
  '| B1 | Freie Scheibe | Ziel | Offen: alles. | Builder |',
  '| B2 | Wartende Scheibe | Ziel | Wartet auf den Merge. | Builder |',
  '',
].join('\n');

type RunOptions = {
  transcript: string;
  handoff?: boolean;
  queue?: string;
  localConfig?: Record<string, unknown>;
  stopHookActive?: boolean;
  tmuxSessions?: string[];
  input?: Record<string, unknown>;
};

const runHook = (options: RunOptions) => {
  const {
    transcript,
    handoff = false,
    queue,
    localConfig,
    stopHookActive = false,
    tmuxSessions = [],
    input = {},
  } = options;
  const parent = mkdtempSync(join(tmpdir(), 'agent-rules-human-wait-'));
  const root = join(parent, 'repo');

  mkdirSync(root);

  if (queue) {
    mkdirSync(join(root, 'plans'));
    writeFileSync(join(root, 'plans', 'QUEUE.md'), queue, 'utf8');
  }

  if (handoff) {
    mkdirSync(join(root, '.claude', 'handoffs'), { recursive: true });
    copyFileSync(
      join(fixtureDir, 'handoffs', 'coordinator-1.md'),
      join(root, '.claude', 'handoffs', 'coordinator-1.md'),
    );
  }

  if (localConfig) {
    writeFileSync(join(root, 'ethlete-agents.config.local.json'), JSON.stringify(localConfig), 'utf8');
  }

  const bin = join(parent, 'bin');
  mkdirSync(bin);
  writeFileSync(
    join(bin, 'tmux'),
    `#!/bin/sh\nprintf '%s\\n' ${tmuxSessions.map((name) => `'${name}|codex|${root}'`).join(' ')}\n`,
    'utf8',
  );
  chmodSync(join(bin, 'tmux'), 0o755);

  const output = execFileSync('python3', [hookPath, '--agent', 'claude'], {
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: root, PATH: `${bin}:${process.env['PATH']}` },
    input: JSON.stringify({
      cwd: root,
      hook_event_name: 'Stop',
      transcript_path: resolve(fixtureDir, `${transcript}.jsonl`),
      stop_hook_active: stopHookActive,
      ...input,
    }),
  });

  return output.trim() ? (JSON.parse(output) as { decision: string; reason: string }) : null;
};

type TranscriptLine = Record<string, unknown>;

const variantOf = (fixture: string, edit: (lines: TranscriptLine[]) => TranscriptLine[]) => {
  const lines = readFileSync(join(fixtureDir, `${fixture}.jsonl`), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as TranscriptLine);
  const path = join(mkdtempSync(join(tmpdir(), 'agent-rules-human-wait-variant-')), 'variant');

  writeFileSync(
    `${path}.jsonl`,
    edit(lines)
      .map((line) => `${JSON.stringify(line)}\n`)
      .join(''),
    'utf8',
  );

  return path;
};

const typedAt = (timestamp: string) =>
  variantOf('grill-question', (lines) => lines.map((line) => (line['origin'] ? { ...line, timestamp } : line)));

const stopFeedback = (text: string) => ({
  type: 'user',
  isMeta: true,
  message: { role: 'user', content: `Stop hook feedback:\n${text}` },
});

describe('human-wait-check', () => {
  it('blocks a coordinator turn that ends with a `!` command for the human while its handoff lists a next slice', () => {
    const result = runHook({ transcript: 'asks-command', handoff: true });

    expect(result?.decision).toBe('block');
    expect(result?.reason).toContain('.claude/handoffs/coordinator-1.md');
    expect(result?.reason).toContain('2. Spawn slice 3 (libs/shared)');
    expect(result?.reason).toContain('0 of 2 slots');
    expect(result?.reason).toContain('propose a permission rule');
  });

  it('blocks a turn that ends with a question while the queue has a free row, and names only that row', () => {
    const result = runHook({ transcript: 'asks-question', queue: QUEUE });

    expect(result?.decision).toBe('block');
    expect(result?.reason).toContain('B1 (Freie Scheibe)');
    expect(result?.reason).not.toContain('B2');
  });

  it('stays silent when the turn asks the human nothing, even with free work', () => {
    expect(runHook({ transcript: 'no-question', handoff: true, queue: QUEUE })).toBeNull();
  });

  it('stays silent when no queue and no resumed handoff list free work', () => {
    expect(runHook({ transcript: 'asks-command' })).toBeNull();
  });

  it('stays silent when every queue row waits and there is no handoff', () => {
    const waiting = QUEUE.split('\n')
      .filter((line) => !line.startsWith('| B1'))
      .join('\n');

    expect(runHook({ transcript: 'asks-question', queue: waiting })).toBeNull();
  });

  it('stays silent when the running work fills the slot limit', () => {
    expect(
      runHook({
        transcript: 'asks-command',
        handoff: true,
        localConfig: { builderSlots: 1 },
        tmuxSessions: ['codex-slice-3@repo'],
      }),
    ).toBeNull();
  });

  it('stays silent in a session whose role is not configured', () => {
    expect(
      runHook({ transcript: 'asks-command', handoff: true, localConfig: { builderIdle: { roles: ['builder'] } } }),
    ).toBeNull();
  });

  it('fires once per stop chain', () => {
    expect(runHook({ transcript: 'asks-command', handoff: true, stopHookActive: true })).toBeNull();
  });

  it('can be disabled per machine', () => {
    expect(
      runHook({ transcript: 'asks-command', handoff: true, localConfig: { disableHooks: ['human-wait-check'] } }),
    ).toBeNull();
  });

  describe('a question without a push', () => {
    it('blocks once with one line that names ToolSearch for the deferred tool', () => {
      const result = runHook({ transcript: 'grill-question' });

      expect(result?.decision).toBe('block');
      expect(result?.reason).toContain('without a PushNotification');
      expect(result?.reason).toContain('ToolSearch "select:PushNotification"');
      expect(result?.reason).not.toContain('\n');
    });

    it('joins the push line and the free work into one block', () => {
      const launch = {
        type: 'user',
        message: { role: 'user', content: '<command-name>/builder-agent</command-name>' },
      };
      const transcript = variantOf('grill-question', (lines) => [
        ...lines.slice(0, -1),
        launch,
        lines[lines.length - 1]!,
      ]);
      const reason = runHook({ transcript, queue: QUEUE })?.reason;

      expect(reason).toContain('without a PushNotification');
      expect(reason).toContain('B1 (Freie Scheibe)');
    });

    it('passes a turn that called PushNotification, also when the push was not sent', () => {
      expect(runHook({ transcript: 'grill-question-pushed' })).toBeNull();
    });

    it('does not count a push of an earlier turn', () => {
      const transcript = variantOf('grill-question-pushed', (lines) => [...lines, lines[1]!, lines[lines.length - 1]!]);

      expect(runHook({ transcript })?.decision).toBe('block');
    });

    it('passes the second stop of the turn', () => {
      expect(runHook({ transcript: 'grill-question', stopHookActive: true })).toBeNull();

      const transcript = variantOf('grill-question', (lines) => [
        ...lines,
        stopFeedback('[human-wait-check hook] A question to the human without a PushNotification: send it.'),
        lines[lines.length - 1]!,
      ]);

      expect(runHook({ transcript, stopHookActive: true })).toBeNull();
    });

    it('still blocks a question asked after another Stop hook continued the turn', () => {
      const transcript = variantOf('grill-question', (lines) => [
        ...lines.slice(0, -1),
        stopFeedback('[builder-idle-check hook] This turn ends with a free slot.'),
        lines[lines.length - 1]!,
      ]);

      expect(runHook({ transcript, stopHookActive: true })?.decision).toBe('block');
    });

    it('passes a question asked 1 minute after the human typed', () => {
      expect(runHook({ transcript: typedAt('2026-12-21T23:13:40.088Z') })).toBeNull();
    });

    it('passes a question asked 1 minute after the human sent a queued message into the turn', () => {
      const queued = {
        type: 'attachment',
        attachment: { type: 'queued_command', origin: { kind: 'human' } },
        timestamp: '2026-12-21T23:13:40.088Z',
      };
      const transcript = variantOf('grill-question', (lines) => [
        ...lines.slice(0, -1),
        queued,
        lines[lines.length - 1]!,
      ]);

      expect(runHook({ transcript })).toBeNull();
    });

    it('blocks a question asked 10 minutes after the human typed', () => {
      expect(runHook({ transcript: typedAt('2026-12-21T23:04:40.088Z') })?.decision).toBe('block');
    });

    it('does not count a task notification as the human writing', () => {
      expect(runHook({ transcript: 'grill-question-notified' })?.decision).toBe('block');
    });

    it('passes a headless run', () => {
      const transcript = variantOf('grill-question', (lines) =>
        lines.map((line) => ({ ...line, entrypoint: 'sdk-cli' })),
      );

      expect(runHook({ transcript })).toBeNull();
    });

    it('passes a session whose tool list has no PushNotification', () => {
      const transcript = variantOf('grill-question', (lines) => lines.slice(1));

      expect(runHook({ transcript })).toBeNull();
    });

    it('passes a subagent', () => {
      expect(runHook({ transcript: 'grill-question', input: { agent_id: 'a1' } })).toBeNull();
    });
  });
});
