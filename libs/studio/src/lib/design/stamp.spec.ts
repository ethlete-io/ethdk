import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildStampOf, serverProblemOf, STAMP_PATH } from './stamp';

let running: Server | null = null;

const serve = async (body: string) => {
  running = createServer((request, response) =>
    response.end(request.url === STAMP_PATH ? body : '<!doctype html><html></html>'),
  );
  await new Promise<void>((done) => running?.listen(0, '127.0.0.1', done));

  return `http://127.0.0.1:${(running.address() as AddressInfo).port}`;
};

describe('serverProblemOf', () => {
  afterEach(() => {
    running?.close();
    running = null;
  });

  it('accepts a server started from this build', async () => {
    const own = buildStampOf();

    expect(await serverProblemOf({ base: await serve(JSON.stringify(own)), own })).toBeNull();
  });

  it('calls a server from another build stale', async () => {
    const own = buildStampOf();
    const base = await serve(JSON.stringify({ ...own, build: 'old' }));

    expect(await serverProblemOf({ base, own })).toMatch(/^STALE SERVER .*build old\).*Restart it\.$/);
  });

  it('calls a server without a stamp stale', async () => {
    const own = buildStampOf();
    const base = await serve('<!doctype html><html></html>');

    expect(await serverProblemOf({ base, own })).toMatch(/^STALE SERVER .*reports no build stamp/);
  });

  it('names an unreachable server', async () => {
    const base = await serve('');
    running?.close();

    expect(await serverProblemOf({ base, own: buildStampOf() })).toMatch(
      /^NO SERVER - nothing answers at .*ECONNREFUSED/,
    );
  });
});

describe('buildStampOf', () => {
  const dirs: string[] = [];

  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('keeps the stamp of unchanged assets and moves it on an added file or a rewrite of the same size', () => {
    const assets = mkdtempSync(join(tmpdir(), 'stamp-assets-'));

    dirs.push(assets);
    writeFileSync(join(assets, 'frame.css'), 'a {}', 'utf8');

    const first = buildStampOf(assets).build;

    expect(buildStampOf(assets).build).toBe(first);

    writeFileSync(join(assets, 'frame.css'), 'b {}', 'utf8');
    const rewritten = buildStampOf(assets).build;

    expect(rewritten).not.toBe(first);

    writeFileSync(join(assets, 'extra.css'), '', 'utf8');
    expect(buildStampOf(assets).build).not.toBe(rewritten);

    rmSync(join(assets, 'extra.css'));
    expect(buildStampOf(assets).build).toBe(rewritten);
  });
});
