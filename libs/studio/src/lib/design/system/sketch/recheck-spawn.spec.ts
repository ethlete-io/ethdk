import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OWN_SCOPE_ENV } from '../own-scope.js';

const spawned = vi.hoisted(() => [] as { command: string; args: string[] }[]);

vi.mock('child_process', async (original) => ({
  ...(await original<typeof import('child_process')>()),
  spawn: (command: string, args: string[]) => {
    spawned.push({ command, args });
    const child = Object.assign(new EventEmitter(), {
      pid: undefined,
      stdout: new PassThrough(),
      stderr: new PassThrough(),
    });

    return child;
  },
}));

describe('the re-check of ready sketches', () => {
  const before = process.env[OWN_SCOPE_ENV];

  afterEach(() => {
    if (before === undefined) delete process.env[OWN_SCOPE_ENV];
    else process.env[OWN_SCOPE_ENV] = before;
  });

  it('runs outside the memory cap of the design server that starts it', async () => {
    process.env[OWN_SCOPE_ENV] = `design-server-${process.pid}.scope`;
    const { enableReadyRecheck, startReadyRecheck } = await import('./recheck-spawn.js');

    enableReadyRecheck();
    startReadyRecheck({ target: '/checkout', log: () => undefined });

    expect(spawned[0]?.command).toBe('systemd-run');
    expect(spawned[0]?.args.slice(-3)).toEqual(['design', 'status', '--recheck']);
  });
});
