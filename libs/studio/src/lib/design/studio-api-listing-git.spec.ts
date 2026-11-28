import { cpSync, mkdtempSync, writeFileSync } from 'fs';
import { IncomingMessage } from 'http';
import { tmpdir } from 'os';
import { join } from 'path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readConfig } from './design-config';
import { PictureOf } from './merge-compare';
import { sketchesAnswer } from './studio-api';
import { encodePng } from './system/part-compare';
import { initGitRepo } from './system/git-repo.fixtures';
import { resolveProduct } from './system/resolve-product';
import { openEditSketch } from './system/sketch/edit-sketch';
import { recordMerged } from './system/sketch/merged-parts';

const spawned = vi.hoisted(() => ({ commands: [] as string[] }));

vi.mock('child_process', async (original) => {
  const actual = await original<typeof import('child_process')>();
  const counted =
    <F extends (...args: never[]) => unknown>(run: F) =>
    (...args: Parameters<F>) => {
      const [file, argv] = args as unknown as [string, string[] | undefined];

      if (file === 'git' && Array.isArray(argv))
        spawned.commands.push(argv.filter((arg) => !arg.startsWith('--no-optional')).join(' '));

      return run(...args);
    };

  return {
    ...actual,
    execFile: counted(actual.execFile),
    execFileSync: counted(actual.execFileSync),
    spawn: counted(actual.spawn),
    spawnSync: counted(actual.spawnSync),
  };
});

const PARTS = ['elements/hero', 'components/button', 'pages/home'];

let target = '';

const listing = (query = '') =>
  sketchesAnswer({
    target,
    url: new URL(`http://localhost/__design/sketches?product=acme${query}`),
    request: { method: 'GET' } as IncomingMessage,
    load: async () => ({ default: { note: 'n', states: { one: {} }, render: () => ({ body: 'x' }) } }),
    pictureOf,
  });

const pictureOf: PictureOf = async () => ({
  png: encodePng({ width: 4, height: 4, data: Buffer.alloc(4 * 4 * 4, 255) }),
  marks: [],
});

const WORKTREE_READ = ['status --porcelain -z --untracked-files=all', 'ls-files -z'];

const worktreeReads = () =>
  spawned.commands.filter((command) => command.startsWith('status') || command.startsWith('ls-files'));

describe('the sketch listing of a product with edit sketches', () => {
  beforeAll(async () => {
    target = mkdtempSync(join(tmpdir(), 'cli-listing-git-'));
    cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });
    writeFileSync(join(target, '.prettierrc'), '{ "singleQuote": true }');

    const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });

    recordMerged({ product, parts: PARTS });
    initGitRepo(target, 'base');

    for (const part of PARTS) {
      writeFileSync(join(product.dir, part, 'edited.css'), '.edited { padding: 0; }\n');
      expect(await openEditSketch({ target, product, part })).toMatchObject({ status: 'ready' });
    }
  });

  it('reads the working tree once for all its edit sketches', async () => {
    spawned.commands = [];
    await listing();
    expect(worktreeReads()).toEqual(WORKTREE_READ);
  });

  it('reads the working tree once for three listings at the same time', async () => {
    spawned.commands = [];
    await Promise.all([listing('&unchanged=no&targets=no'), listing(`&sketch=${PARTS[0]}@edit`), listing()]);
    expect(worktreeReads()).toEqual(WORKTREE_READ);
  });

  it('reads the working tree again for a listing asked after the last one finished', async () => {
    spawned.commands = [];
    await listing('&unchanged=no&targets=no');
    await listing('&unchanged=no&targets=no');
    expect(worktreeReads()).toEqual([...WORKTREE_READ, ...WORKTREE_READ]);
  });
});
