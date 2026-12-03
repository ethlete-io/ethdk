import { registerHooks } from 'node:module';
import { expect, it, vi } from 'vitest';

vi.mock('typescript', () => {
  throw new Error('design --help imported TypeScript');
});

it('prints design help without loading TypeScript', async () => {
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'typescript') throw new Error('design --help loaded TypeScript');

      return nextResolve(specifier, context);
    },
  });
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

  try {
    const { designCommand } = await import('./design-command.js');

    await expect(designCommand({ root: __dirname, argv: ['--help'], invocation: 'et design' })).resolves.toBe(0);
    expect(log.mock.calls.flat().join('\n')).toContain('et design sketch new');
  } finally {
    log.mockRestore();
    hooks.deregister();
  }
});
