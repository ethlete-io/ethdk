import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { sizeOf } from '../vitest.temp-size.ts';

const enoent = (path: string) =>
  Object.assign(new Error(`ENOENT: no such file or directory, stat '${path}'`), { code: 'ENOENT' });

describe('sizeOf', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'temp-size-'));
    mkdirSync(join(dir, 'objects'));
    writeFileSync(join(dir, 'kept'), 'abc');
    writeFileSync(join(dir, 'objects', 'maintenance.lock'), 'lock');
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('skips a file that vanishes between the listing and its stat', () => {
    const stat = ((path: string) => {
      if (path.endsWith('maintenance.lock')) throw enoent(path);

      return statSync(path);
    }) as typeof statSync;

    expect(sizeOf(dir, { readdir: readdirSync, stat })).toBe(3);
  });

  it('skips a folder that vanishes before it is listed', () => {
    const readdir = ((path: string, options: never) => {
      if (path.endsWith('objects')) throw enoent(path);

      return readdirSync(path, options);
    }) as typeof readdirSync;

    expect(sizeOf(dir, { readdir, stat: statSync })).toBe(3);
  });

  it('throws an error other than a vanished entry', () => {
    const stat = (() => {
      throw Object.assign(new Error('EACCES'), { code: 'EACCES' });
    }) as typeof statSync;

    expect(() => sizeOf(dir, { readdir: readdirSync, stat })).toThrow('EACCES');
  });
});
