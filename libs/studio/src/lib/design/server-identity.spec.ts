import { mkdtempSync, realpathSync, rmSync, symlinkSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { serverIdentityOf, STUDIO_API_LEVEL } from './server-identity';

const roots: string[] = [];

const project = () => {
  const dir = mkdtempSync(join(tmpdir(), 'identity-'));

  roots.push(dir);

  return dir;
};

afterEach(() => {
  while (roots.length) rmSync(roots.pop() as string, { recursive: true, force: true });
});

describe('serverIdentityOf', () => {
  it('reports the running build, the api level and the project', () => {
    const root = project();
    const identity = serverIdentityOf(root)();

    expect(identity.apiLevel).toBe(STUDIO_API_LEVEL);
    expect(identity.projectRoot).toBe(root);
    expect(identity.pid).toBe(process.pid);
    expect(identity.owner).toBe('terminal');
    expect(identity.cliRoot).toBe(__dirname);
    expect(identity.stamp.build).toMatch(/^[0-9a-f]{12}$/);
    expect(identity.builtAt).toBeGreaterThan(0);
    expect(identity).not.toHaveProperty('installed');
    expect(identity).not.toHaveProperty('runsInstalledCli');
  });
});

describe('rootMatches', () => {
  it('matches a root that reaches the project through a symlink, and no other folder', () => {
    const real = project();
    const other = project();
    const link = `${real}-link`;

    roots.push(link);
    symlinkSync(real, link);
    const identityOf = serverIdentityOf(realpathSync(real));

    expect(identityOf(link).rootMatches).toBe(true);
    expect(identityOf(other).rootMatches).toBe(false);
    expect(identityOf().rootMatches).toBeUndefined();
  });
});
