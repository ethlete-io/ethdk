export type CodexRun = {
  id: string;
  name: string;
  cwd: string;
  owner: string;
  startedAt: number;
  endedAt: number | null;
  state: 'running' | 'waiting for input' | 'ended';
  tail: string[];
};

export type AgentRun = {
  id: string;
  log: string;
  session: string;
  cwd: string;
  label: string;
  prompt: string;
  startedAt: number;
  endedAt: number | null;
  state: 'running' | 'done' | 'failed';
  error: string;
  progress: string;
  trace: { kind: 'command' | 'files' | 'message' | 'error'; text: string }[];
};

declare module 'claude-code' {
  interface PluginState {
    'codex-runs': {
      runs: CodexRun[];
      selected: string | null;
      agentRuns: AgentRun[];
      toolRuns: Record<string, string>;
      waitingCalls: { toolUseId: string; at: number }[];
    };
  }
}
