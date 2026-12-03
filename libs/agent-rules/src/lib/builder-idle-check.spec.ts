import { execFileSync } from 'child_process';
import {
  appendFileSync,
  chmodSync,
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { describe, expect, it } from 'vitest';

const hookPath = resolve(__dirname, '../../content/hooks/builder-idle-check.py');
const fixture = (name: string) => resolve(__dirname, 'fixtures/builder-idle-check', `${name}.jsonl`);
const CODEX_WRAPPER = 'node .agents/skills/ethlete-codex-subagent/codex-agent.mjs --write --prompt-file /tmp/b1177.md';

const QUEUE = [
  '# Warteschlange',
  '',
  '| ID | Zeile | Ziel | Stand | Wer |',
  '| --- | --- | --- | --- | --- |',
  '| B1 | Offene Arbeit | Ziel | Gebaut: Teil 1. Offen: Teil 2. | Builder |',
  '| B2 | Wartende Arbeit | Ziel | Gebaut. Wartet auf den Merge durch den Menschen. | Builder |',
  '| B3 | Nur Merge | Ziel | Offen nur: Merge durch den Menschen. | Builder |',
  '| B4 | Menschen-Zeile | Ziel | Offen: Entscheidung. | Mensch |',
  '',
].join('\n');

type RunOptions = {
  transcript: string;
  transcriptPath?: string;
  stopHookActive?: boolean;
  queue?: string;
  localConfig?: Record<string, unknown>;
  consumerPlan?: boolean;
  tmuxPanes?: string;
  codexUsedPercent?: number;
  codexWrapperRunning?: boolean;
};

const codexRolloutLine = (usedPercent: number) => {
  const resetsAt = Math.floor(Date.now() / 1000) + 3600;

  return `{"timestamp":"${new Date().toISOString()}","ordinal":140,"type":"event_msg","payload":{"type":"token_count","info":null,"rate_limits":{"limit_id":"codex","limit_name":null,"primary":{"used_percent":${usedPercent},"window_minutes":300,"resets_at":${resetsAt}},"secondary":{"used_percent":28.0,"window_minutes":10080,"resets_at":${resetsAt + 86400}},"credits":{"has_credits":false,"unlimited":false,"balance":null},"plan_type":"team"}}}`;
};

const runHook = (options: RunOptions) => {
  const {
    transcript,
    transcriptPath = fixture(transcript),
    stopHookActive = false,
    queue = QUEUE,
    localConfig,
    consumerPlan = false,
    tmuxPanes = '',
    codexUsedPercent,
    codexWrapperRunning = false,
  } = options;
  const parent = mkdtempSync(join(tmpdir(), 'agent-rules-builder-idle-'));
  const root = join(parent, 'ethlete-sdk');

  mkdirSync(join(root, 'plans'), { recursive: true });
  writeFileSync(join(root, 'plans', 'QUEUE.md'), queue, 'utf8');

  if (consumerPlan) {
    mkdirSync(join(parent, 'specs', 'tracks', 'track'), { recursive: true });
    copyFileSync(
      resolve(__dirname, 'fixtures/builder-idle-check/plans/checkbox-plan.md'),
      join(parent, 'specs', 'tracks', 'track', 'plan.md'),
    );
  }

  if (localConfig) {
    writeFileSync(join(root, 'ethlete-agents.config.local.json'), JSON.stringify(localConfig), 'utf8');
  }

  const codexHome = join(parent, 'codex');

  mkdirSync(join(codexHome, 'sessions', '2026', '11', '30'), { recursive: true });

  if (codexUsedPercent !== undefined) {
    writeFileSync(
      join(codexHome, 'sessions', '2026', '11', '30', 'rollout.jsonl'),
      `${codexRolloutLine(codexUsedPercent)}\n`,
      'utf8',
    );
  }

  const bin = join(parent, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'panes'), tmuxPanes.split('/home/tom/dev/ethlete-sdk').join(root), 'utf8');
  writeFileSync(
    join(bin, 'tmux'),
    `#!/bin/sh
case "$1" in
  list-sessions) cut -d '|' -f1 "\${0%/*}/panes" ;;
  list-panes)
    [ "$*" = 'list-panes -a -f #{==:#{pane_dead},0} -F #{session_name}|#{pane_current_command}|#{pane_current_path}' ] || exit 1
    cat "\${0%/*}/panes"
    ;;
  *) exit 1 ;;
esac
`,
    'utf8',
  );
  chmodSync(join(bin, 'tmux'), 0o755);

  if (codexWrapperRunning) {
    const runs = join(parent, 'codex-agent');
    mkdirSync(runs);
    writeFileSync(
      join(runs, '2026-12-03T14-14-34-567Z.run.json'),
      JSON.stringify({
        pid: 2251423,
        session: '52f856e0-5e2e-452a-9a4d-533826b07e45',
        cwd: root,
        prompt: 'B1177 Codex follow-up',
        startedAt: 1796307274568,
      }),
    );
    writeFileSync(join(bin, 'ps'), `#!/bin/sh\n[ "$*" = "-p 2251423 -o args=" ] || exit 1\necho "${CODEX_WRAPPER}"\n`, {
      mode: 0o755,
    });
  }

  const output = execFileSync('python3', [hookPath, '--agent', 'claude'], {
    encoding: 'utf8',
    env: {
      ...process.env,
      CLAUDE_PROJECT_DIR: root,
      CODEX_HOME: codexHome,
      PATH: `${bin}:${process.env['PATH']}`,
      TMPDIR: parent,
    },
    input: JSON.stringify({
      cwd: root,
      hook_event_name: 'Stop',
      transcript_path: transcriptPath,
      stop_hook_active: stopHookActive,
    }),
  });

  return output.trim() ? (JSON.parse(output) as { decision: string; reason: string }) : null;
};

describe('builder-idle-check', () => {
  it('blocks an idle builder stop with every task done, and names only the open Builder rows', () => {
    const result = runHook({ transcript: 'idle-all-done' });

    expect(result?.decision).toBe('block');
    expect(result?.reason).toContain('B1 (Offene Arbeit)');
    expect(result?.reason).not.toContain('B2');
    expect(result?.reason).not.toContain('B3');
    expect(result?.reason).not.toContain('B4');
    expect(result?.reason).toContain('"wartet auf" or "Offen nur:"');
  });

  it('stays silent while a subagent still runs', () => {
    expect(runHook({ transcript: 'subagent-running', localConfig: { builderSlots: 1 } })).toBeNull();
  });

  it('stays silent while a subagent is waiting on its own background work', () => {
    expect(runHook({ transcript: 'subagent-waiting-on-background', localConfig: { builderSlots: 1 } })).toBeNull();
  });

  it('blocks when only a CI watcher still runs, and names the watcher', () => {
    const result = runHook({ transcript: 'watcher-only' });

    expect(result?.decision).toBe('block');
    expect(result?.reason).toContain('B1 (Offene Arbeit)');
    expect(result?.reason).toContain('still watching: Watch CI run 45579656348 until it ends');
  });

  it('counts a live Codex wrapper and a Claude subagent while a CI watcher runs', () => {
    const dir = mkdtempSync(join(tmpdir(), 'agent-rules-builder-idle-b1179-'));
    const transcriptPath = join(dir, 'current.jsonl');
    const subagents = join(dir, 'current', 'subagents');
    copyFileSync(fixture('watcher-only'), transcriptPath);
    mkdirSync(subagents, { recursive: true });
    writeFileSync(
      join(subagents, 'agent-a1ce63083f494610c.meta.json'),
      JSON.stringify({
        toolUseId: 'toolu_014AnpVSNCibK8ztE4dAjER4',
        description: 'B1177 perf: et design system CLI',
      }),
    );
    const options = { transcript: 'watcher-only', transcriptPath, codexWrapperRunning: true };
    const result = runHook({ ...options, localConfig: { builderSlots: 3 } });

    expect(result?.reason).toContain('2 of 3 slots in use');
    expect(result?.reason).toContain('still watching: Watch CI run 45579656348 until it ends)');
    expect(result?.reason).toContain('working: B1177 perf: et design system CLI, B1177 Codex follow-up');
    expect(runHook(options)).toBeNull();

    const launch = {
      type: 'assistant',
      message: {
        content: [
          { type: 'tool_use', name: 'Bash', id: 'toolu_01Nza2sHFfB2Mh4ustrcaLd4', input: { command: CODEX_WRAPPER } },
        ],
      },
    };
    const launched = {
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_01Nza2sHFfB2Mh4ustrcaLd4' }] },
      toolUseResult: { backgroundTaskId: 'bnrlfaukt' },
    };
    appendFileSync(transcriptPath, `\n${JSON.stringify(launch)}\n${JSON.stringify(launched)}\n`);

    expect(runHook({ ...options, localConfig: { builderSlots: 3 } })?.reason).toContain('2 of 3 slots in use');
  });

  it('stays silent in a session that is not the builder', () => {
    expect(runHook({ transcript: 'non-builder' })).toBeNull();
  });

  it('fires once per idle stop chain', () => {
    expect(runHook({ transcript: 'idle-all-done', stopHookActive: true })).toBeNull();
  });

  it('stays silent when every Builder row waits', () => {
    const queue = QUEUE.split('\n')
      .filter((line) => !line.startsWith('| B1 '))
      .join('\n');

    expect(runHook({ transcript: 'idle-all-done', queue })).toBeNull();
  });

  it('can be disabled per machine', () => {
    expect(runHook({ transcript: 'idle-all-done', localConfig: { disableHooks: ['builder-idle-check'] } })).toBeNull();
  });

  it('blocks while fewer agents run than the slot limit and a Builder row is free', () => {
    const result = runHook({ transcript: 'two-agents-running', localConfig: { builderSlots: 4 } });

    expect(result?.decision).toBe('block');
    expect(result?.reason).toContain('B1 (Offene Arbeit)');
    expect(result?.reason).toContain('2 of 4');
  });

  it('treats a row as taken when a running agent description names its ID as a whole token', () => {
    expect(runHook({ transcript: 'agent-names-row' })).toBeNull();

    const result = runHook({ transcript: 'agent-names-other-row', localConfig: { builderSlots: 4 } });

    expect(result?.reason).toContain('B1 (Offene Arbeit)');
  });

  describe('a builder running its own slice while Codex is exhausted (B1072, captured 30.11.)', () => {
    const queue = [
      '| ID | Zeile | Ziel | Stand | Wer |',
      '| --- | --- | --- | --- | --- |',
      '| B1067 | Logo-Busy | Ziel | Gebaut: q. Offen: Schnee. | Builder |',
      '| B1068 | Sketch im Aufbau | Ziel | Offen: Zoom-Fall. | Builder |',
      '',
    ].join('\n');

    it('uses one slot while Codex has 20% or less of its 5h window left', () => {
      expect(runHook({ transcript: 'builder-running-own-slice', queue, codexUsedPercent: 100 })).toBeNull();
      expect(runHook({ transcript: 'builder-running-own-slice', queue, codexUsedPercent: 80 })).toBeNull();
    });

    it('keeps the slot limit while Codex has more than 20% left', () => {
      expect(
        runHook({
          transcript: 'builder-running-own-slice',
          queue,
          codexUsedPercent: 79,
          localConfig: { builderSlots: 4 },
        })?.reason,
      ).toContain('1 of 4');
    });

    it('treats a row as taken when a running command names its ID in any case', () => {
      const reason = runHook({ transcript: 'builder-running-own-slice', queue })?.reason;

      expect(reason).toContain('B1068 (Sketch im Aufbau)');
      expect(reason).not.toContain('B1067 (Logo-Busy)');
    });
  });

  it('counts agents from before a /clear that are unfinished in the session subagents dir', () => {
    const result = runHook({ transcript: 'cleared-session', localConfig: { builderSlots: 4 } });

    expect(result?.reason).toContain('3 of 4');
    expect(result?.reason).toContain('B832 sample-aware matching');
    expect(result?.reason).not.toContain('B700');
    expect(runHook({ transcript: 'cleared-session', localConfig: { builderSlots: 3 } })).toBeNull();
  });

  it('counts an agent from before a /clear whose meta says finished while it waits on its own background work', () => {
    expect(runHook({ transcript: 'cleared-waiting-agent', localConfig: { builderSlots: 1 } })).toBeNull();
  });

  it('counts a finished agent from before a /clear whose waiting notice sits in the earlier transcript file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'agent-rules-builder-idle-transcripts-'));
    cpSync(resolve(__dirname, 'fixtures/builder-idle-check/cleared-new-transcript'), dir, { recursive: true });
    utimesSync(join(dir, 'earlier.jsonl'), new Date('2026-11-29T05:00:00Z'), new Date('2026-11-29T05:00:00Z'));
    utimesSync(join(dir, 'current.jsonl'), new Date('2026-11-29T06:00:00Z'), new Date('2026-11-29T06:00:00Z'));
    const transcriptPath = join(dir, 'current.jsonl');

    expect(runHook({ transcript: 'unused', transcriptPath, localConfig: { builderSlots: 1 } })).toBeNull();
    expect(runHook({ transcript: 'unused', transcriptPath, localConfig: { builderSlots: 2 } })?.reason).toContain(
      '1 of 2',
    );
  });

  it('stays silent once the running agents fill the slot limit', () => {
    expect(runHook({ transcript: 'two-agents-running', localConfig: { builderSlots: 2 } })).toBeNull();
  });

  it('counts a Codex run in a tmux session of this repo as a running subagent', () => {
    const tmuxPanes = [
      'codex-b1@ethlete-sdk|codex|/home/tom/dev/ethlete-sdk',
      'codex-b1@ethlete-sdk|codex|/home/tom/dev/ethlete-sdk/libs',
      'codex-b2@ethlete-sdk|codex|/home/tom/dev/ethlete-sdk/libs',
      'codex-b3@ethlete-sdk|codex|/other/checkout/ethlete-sdk',
      'codex-b4@ethlete-sdk|zsh|/home/tom/dev/ethlete-sdk',
      'codex-b9@other-repo|codex|/home/tom/dev/other-repo',
      'claude@ethlete-sdk|claude|/home/tom/dev/ethlete-sdk',
      'claude-2@ethlete-sdk|codex|/home/tom/dev/ethlete-sdk',
      'mailbox-dispatch@ethlete-sdk|codex|/home/tom/dev/ethlete-sdk',
    ].join('\n');

    const reason = runHook({
      transcript: 'two-agents-running',
      tmuxPanes,
      localConfig: { builderSlots: 5 },
    })?.reason;

    expect(reason).toContain('4 of 5');
    expect(reason).toContain('codex-b1@ethlete-sdk');
    expect(reason).not.toContain('other-repo');
    expect(runHook({ transcript: 'two-agents-running', tmuxPanes })).toBeNull();
  });

  it('reports three occupied slots for the captured builder checkout Codex panes', () => {
    const tmuxPanes = readFileSync(resolve(__dirname, 'fixtures/builder-idle-check/tmux-panes.txt'), 'utf8');
    const result = runHook({ transcript: 'idle-all-done', tmuxPanes, localConfig: { builderSlots: 4 } });

    expect(result?.reason).toContain('3 of 4 slots in use');
    expect(result?.reason).toContain('b1000-2@ethlete-sdk, b1022@ethlete-sdk, b1041@ethlete-sdk');
    expect(runHook({ transcript: 'idle-all-done', tmuxPanes, localConfig: { builderSlots: 3 } })).toBeNull();
  });

  // One Claude subagent and one Codex agent at a time, as docs/process.md allows.
  it('uses 2 slots without a config', () => {
    expect(runHook({ transcript: 'subagent-running' })?.reason).toContain('1 of 2');
    expect(runHook({ transcript: 'two-agents-running' })).toBeNull();
    expect(runHook({ transcript: 'two-agents-running', localConfig: { builderSlots: 'many' } })).toBeNull();
  });

  it('stays silent with a free slot when no Builder row is free', () => {
    const queue = QUEUE.split('\n')
      .filter((line) => !line.startsWith('| B1 '))
      .join('\n');

    expect(runHook({ transcript: 'two-agents-running', queue })).toBeNull();
  });

  describe('in a consumer repo', () => {
    const consumerConfig = {
      builderIdle: {
        queues: [{ path: '../specs/tracks/track/plan.md', format: 'checkbox' }],
        waitPatterns: ['blockiert durch', 'wartet auf'],
      },
    };

    it('blocks a coordinator session at 0 of 4 agents while a checkbox plan has open rows', () => {
      const result = runHook({
        transcript: 'coordinator-idle',
        consumerPlan: true,
        localConfig: { ...consumerConfig, builderSlots: 4 },
      });

      expect(result?.decision).toBe('block');
      expect(result?.reason).toContain('0 of 4');
      expect(result?.reason).toContain('../specs/tracks/track/plan.md');
      expect(result?.reason).toContain('9.7 (Restliste');
      expect(result?.reason).not.toContain('7.13');
      expect(result?.reason).not.toContain('7.14');
      expect(result?.reason).not.toContain('8.1');
      expect(result?.reason).toContain('"blockiert durch" or "wartet auf"');
    });

    it('does not count a coordinator without the role configured away', () => {
      const localConfig = { builderIdle: { ...consumerConfig.builderIdle, roles: ['builder'] } };

      expect(runHook({ transcript: 'coordinator-idle', consumerPlan: true, localConfig })).toBeNull();
    });

    it('treats a row as open when it holds no configured wait pattern', () => {
      const localConfig = { builderIdle: { ...consumerConfig.builderIdle, waitPatterns: ['nichts'] } };
      const result = runHook({ transcript: 'coordinator-idle', consumerPlan: true, localConfig });

      expect(result?.reason).toContain('7.14');
      expect(result?.reason).toContain('8.1');
    });

    it('stays silent while enough agents run', () => {
      const localConfig = { ...consumerConfig, builderSlots: 1 };

      expect(runHook({ transcript: 'subagent-running', consumerPlan: true, localConfig })).toBeNull();
    });
  });
});
