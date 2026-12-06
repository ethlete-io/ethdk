import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { readConfig } from './design-config';
import { createTestDesignServer } from './design-server.fixtures';
import { installSdkBase } from './system/check-system.fixtures';
import { reachableBaseOf } from './system/served-cache';

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const checkout = () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'cli-design-shot-font-history-')));
  const target = join(root, 'app');

  dirs.push(root);
  mkdirSync(target);
  installSdkBase(root);
  cpSync(join(__dirname, '__fixtures__/b1226-colors'), target, { recursive: true });
  symlinkSync(resolve(__dirname, '../../../../../node_modules'), join(target, 'node_modules'), 'dir');

  return { target, config: readConfig(target) ?? {} };
};

const shotsOn = async (target: string, config: ReturnType<typeof readConfig>, states: string[]) => {
  const server = await createTestDesignServer({ target, config: config ?? {}, listen: true, port: 0 });
  const pngs: (Buffer | string)[] = [];

  try {
    await server.listen();

    const address = server.httpServer?.address();

    if (!address || typeof address === 'string') throw new Error('the design server has no address');

    for (const state of states) {
      const query = new URLSearchParams({ product: 'tomflix', part: 'foundations/colors', state, scheme: 'dark' });
      const answer = await fetch(new URL(`/__design/shot?${query}`, reachableBaseOf(address)));

      pngs.push(answer.ok ? Buffer.from(await answer.arrayBuffer()) : `${answer.status} ${await answer.text()}`);
    }
  } finally {
    await server.close();
  }

  return pngs;
};

describe('a shot after another state', () => {
  it('draws the mono text of the token sheet as on a page that drew nothing before', async (context) => {
    const { target, config } = checkout();
    const [fresh] = await shotsOn(target, config, ['surface-dark']);
    const [, after] = await shotsOn(target, config, ['contrast-dark', 'surface-dark']);

    for (const png of [fresh, after]) {
      if (typeof png === 'string' && /chromium|playwright/i.test(png)) return context.skip(png);
      if (typeof png === 'string') throw new Error(png);
    }

    expect((after as Buffer).equals(fresh as Buffer)).toBe(true);
  }, 240_000);
});
