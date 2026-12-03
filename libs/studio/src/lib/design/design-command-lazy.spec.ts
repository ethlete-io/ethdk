import { describe, expect, it, vi } from 'vitest';
import { designCommand } from './design-command';

vi.mock('./sketch-command', () => {
  throw new Error('sketch-command was loaded');
});
vi.mock('./check', () => {
  throw new Error('check was loaded');
});
vi.mock('./shot-command', () => {
  throw new Error('shot-command was loaded');
});
vi.mock('./motion-command', () => {
  throw new Error('motion-command was loaded');
});

describe('designCommand start', () => {
  it('prints --help without loading a command module', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    await expect(designCommand({ root: '/repo', argv: ['--help'], invocation: 'et design' })).resolves.toBe(0);
    expect(log.mock.calls.flat().join('\n')).toContain('et design sketch new');
    log.mockRestore();
  });

  it('prints the help of one sketch subcommand without loading sketch-command', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    await expect(
      designCommand({ root: '/repo', argv: ['sketch', 'report', '--help'], invocation: 'et design' }),
    ).resolves.toBe(0);
    expect(log.mock.calls.flat().join('\n')).toContain('usage: et design sketch report');
    log.mockRestore();
  });

  it('answers a sketch usage error without loading sketch-command', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(
      designCommand({ root: '/repo', argv: ['sketch', 'check', '--bogus'], invocation: 'et design' }),
    ).resolves.toBe(2);
    expect(error.mock.calls.flat().join('\n')).toContain('usage: et design sketch check');
    error.mockRestore();
  });
});
