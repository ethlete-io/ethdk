import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { editorAssetRootOf, snapshotPackage } from './package-root';

describe('editorAssetRootOf', () => {
  const dirs: string[] = [];

  afterEach(() => {
    vi.unstubAllEnvs();
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('treats a missing running root under a symlinked parent of the checkout tmp folder as transient', () => {
    const real = realpathSync(mkdtempSync(join(tmpdir(), 'cli-package-root-')));
    const link = `${real}-link`;

    dirs.push(real, link);
    mkdirSync(join(real, 'checkout'));
    symlinkSync(real, link);
    vi.stubEnv('TMPDIR', join(real, 'elsewhere'));

    expect(editorAssetRootOf(join(real, 'checkout'), join(link, 'checkout/tmp/cli-build/design'))).toBeNull();
  });

  it('keeps a running root outside every transient folder', () => {
    const real = realpathSync(mkdtempSync(join(tmpdir(), 'cli-package-root-')));

    dirs.push(real);
    mkdirSync(join(real, 'checkout'));

    expect(editorAssetRootOf(join(real, 'checkout'), '/opt/ethlete/cli/design')).toBe('/opt/ethlete/cli/design');
  });
});

describe('snapshotPackage', () => {
  const dirs: string[] = [];
  const realPid = process.pid;
  const checkout = () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cli-snapshot-')));

    dirs.push(dir);
    mkdirSync(join(dir, 'node_modules'));

    return dir;
  };
  const build = (text: string) => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cli-build-')));

    dirs.push(dir);
    mkdirSync(join(dir, 'src'));
    mkdirSync(join(dir, 'design'));
    writeFileSync(join(dir, 'package.json'), '{}');
    writeFileSync(join(dir, 'src/index.js'), text);
    writeFileSync(join(dir, 'design/frame.html'), '<html></html>');

    return dir;
  };

  afterEach(() => {
    Object.defineProperty(process, 'pid', { value: realPid, configurable: true, writable: true });
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('skips a package file that is gone between its listing and its read, as a parallel rebuild leaves it', () => {
    const from = build('a');

    symlinkSync(join(from, 'deleted.txt'), join(from, 'design/rebuild-probe-1.txt'));

    const dir = snapshotPackage(checkout(), { from });

    expect(readFileSync(join(dir, 'src/index.js'), 'utf8')).toBe('a');
    expect(existsSync(join(dir, 'design/rebuild-probe-1.txt'))).toBe(false);
  });

  it('gives two server processes of one build the same folder, so Vite keeps its optimized deps', () => {
    const target = checkout();
    const first = snapshotPackage(target);

    Object.defineProperty(process, 'pid', { value: realPid + 1, configurable: true, writable: true });

    expect(snapshotPackage(target)).toBe(first);
    expect(existsSync(join(first, 'design'))).toBe(true);
  });

  it('gives another build its own folder and removes an old one no running server uses', () => {
    const target = checkout();
    const now = Date.now() + 120_000;
    const old = snapshotPackage(target, { from: build('a'), pid: 2 ** 22 + 7, now: Date.now() });
    const fresh = snapshotPackage(target, { from: build('b'), pid: realPid, now });

    expect(fresh).not.toBe(old);
    expect(existsSync(old)).toBe(false);
    expect(existsSync(join(fresh, 'src/index.js'))).toBe(true);
  });

  it('keeps an old build folder while a running server reads it', () => {
    const target = checkout();
    const old = snapshotPackage(target, { from: build('a'), pid: realPid, now: Date.now() });

    snapshotPackage(target, { from: build('b'), pid: realPid, now: Date.now() + 120_000 });

    expect(existsSync(join(old, 'src/index.js'))).toBe(true);
  });
});
