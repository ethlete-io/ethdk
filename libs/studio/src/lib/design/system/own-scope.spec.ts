import { execFileSync, spawn, spawnSync } from 'child_process';
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { designServerScopeArgs, enterDesignServerScope, inJobScope, OWN_SCOPE_ENV } from './own-scope';

const depsOf = (cgroups: string[], overrides: Partial<Parameters<typeof enterDesignServerScope>[0]> = {}) => {
  const calls: string[][] = [];
  const lines: string[] = [];
  let read = 0;

  return {
    calls,
    lines,
    deps: {
      env: {} as NodeJS.ProcessEnv,
      platform: 'linux' as NodeJS.Platform,
      pid: 42,
      busctl: (args: string[]) => void calls.push(args),
      readCgroup: () => `0::${cgroups[Math.min(read++, cgroups.length - 1)]}\n`,
      log: (line: string) => void lines.push(line),
      ...overrides,
    },
  };
};

describe('the design server scope', () => {
  it('moves the server into its own capped scope and marks it for its children', () => {
    const { deps, calls } = depsOf(['/app.slice/tmux-spawn-1.scope', '/app.slice/design-server-42.scope']);

    expect(enterDesignServerScope(deps)).toBe('design-server-42.scope');
    expect(calls).toEqual([designServerScopeArgs('design-server-42.scope', { pid: 42 })]);
    expect(deps.env[OWN_SCOPE_ENV]).toBe('design-server-42.scope');
  });

  it('caps memory, forbids swap and kills the whole server', () => {
    const args = designServerScopeArgs('design-server-1.scope', { pid: 1 });
    const valueOf = (name: string) => args[args.indexOf(name) + 2];

    expect(valueOf('MemoryMax')).toBe(String(12 * 1024 ** 3));
    expect(args).not.toContain('MemoryHigh');
    expect(valueOf('MemorySwapMax')).toBe('0');
    expect(valueOf('OOMPolicy')).toBe('kill');
  });

  it('stays in the scope of the e2e run that started it', () => {
    const { deps, calls } = depsOf(['/app.slice/studio-e2e-7.scope']);

    deps.env[OWN_SCOPE_ENV] = 'studio-e2e-7.scope';

    expect(enterDesignServerScope(deps)).toBe('studio-e2e-7.scope');
    expect(calls).toEqual([]);
  });

  it('runs where it was started without a systemd user manager', () => {
    const { deps, lines } = depsOf(['/'], {
      busctl: () => {
        throw Object.assign(new Error('failed'), { stderr: 'Failed to connect to bus: No medium found' });
      },
    });

    expect(enterDesignServerScope(deps)).toBeNull();
    expect(lines[0]).toContain('No medium found');
    expect(enterDesignServerScope({ ...deps, platform: 'darwin' })).toBeNull();
  });

  it('moves the jobs of a worker thread of the server out of the server scope', () => {
    const command = { command: 'vitest', args: ['run'], env: {} };
    const ofServer = (env: NodeJS.ProcessEnv) => inJobScope('spec', { command, pid: 42, env }).command;

    expect(ofServer({ [OWN_SCOPE_ENV]: 'design-server-42.scope' })).toBe('systemd-run');
    expect(ofServer({ [OWN_SCOPE_ENV]: 'design-server-7.scope' })).toBe('vitest');
    expect(ofServer({ [OWN_SCOPE_ENV]: 'e2e-run-42.scope' })).toBe('vitest');
  });
});

const userSystemd =
  process.platform === 'linux' &&
  spawnSync('systemd-run', ['--user', '--scope', '--quiet', '--collect', 'true'], { timeout: 10_000 }).status === 0;

const MB = 1024 ** 2;

describe.skipIf(!userSystemd)('the design server scope on the real kernel', () => {
  it('kills a server that grows past its cap instead of leaving it hung', async () => {
    const server = spawn(
      process.execPath,
      ['-e', `process.stdin.once('data', () => { const held = []; for (;;) held.push(Buffer.alloc(${8 * MB}, 1)); });`],
      { stdio: ['pipe', 'ignore', 'ignore'] },
    );
    const pid = server.pid ?? 0;
    const unit = `design-server-spec-${pid}.scope`;
    const exited = new Promise<NodeJS.Signals | null>((done) => server.once('exit', (_, signal) => done(signal)));

    execFileSync('busctl', designServerScopeArgs(unit, { pid, limits: { memoryMax: 192 * MB } }), { timeout: 10_000 });
    server.stdin.write('grow\n');

    const ended = await Promise.race([exited, new Promise((done) => setTimeout(() => done('hung'), 10_000))]);

    if (ended === 'hung') server.kill('SIGKILL');

    expect(ended).toBe('SIGKILL');
  }, 20_000);

  it('runs a job the server starts in a scope of its own, outside the server cap', async () => {
    const job = inJobScope('spec', {
      command: {
        command: process.execPath,
        args: ['-e', `process.stdout.write(require('fs').readFileSync('/proc/self/cgroup', 'utf8'))`],
        env: process.env,
      },
      unit: 'design-server-1.scope',
      pid: 7,
    });
    const child = spawn(job.command, job.args, { env: job.env, stdio: ['ignore', 'pipe', 'ignore'] });
    let cgroup = '';

    child.stdout.on('data', (chunk: Buffer) => (cgroup += chunk.toString()));
    await new Promise((done) => child.once('close', done));

    const path = cgroup.trim().replace(/^0::/, '');

    expect(path).toMatch(/\/design-spec-7-\d+-\d+\.scope$/);
    expect(path).not.toBe(readFileSync('/proc/self/cgroup', 'utf8').trim().replace(/^0::/, ''));
    expect(job.env[OWN_SCOPE_ENV]).toBe(path.split('/').at(-1));
  });
});
