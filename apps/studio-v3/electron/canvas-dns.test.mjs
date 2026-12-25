import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { canvasProductOf, launchCanvasApp, openCanvas } from './fixtures/canvas-app.mjs';

const RESOLVING = /^(DNS_TRANSACTION|HOST_RESOLVER_DNS_TASK|HOST_RESOLVER_SYSTEM_TASK)/u;

// Electron ends the log only when it shuts down by itself: after a kill the last bracket pair is missing.
const netLogOf = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return JSON.parse(`${text.trimEnd().replace(/,$/u, '')}]}`);
  }
};

/** Names of the resolver steps that ran for `host`: the event types of every net log source that mentions it. */
const resolvingStepsOf = (log, host) => {
  const typeName = Object.fromEntries(Object.entries(log.constants.logEventTypes).map(([name, id]) => [id, name]));
  const sources = new Set(
    log.events.filter((event) => JSON.stringify(event.params ?? {}).includes(host)).map((event) => event.source.id),
  );

  return [
    ...new Set(log.events.filter((event) => sources.has(event.source.id)).map((event) => typeName[event.type])),
  ].filter((name) => RESOLVING.test(name));
};

test('a dns-prefetch link in the canvas starts no DNS lookup', { timeout: 300_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-canvas-dns-'));
  const { project } = await canvasProductOf(dir);
  const netLog = join(dir, 'net-log.json');
  const { page, stop } = await launchCanvasApp(t, {
    dir,
    project,
    args: [`--log-net-log=${netLog}`, '--net-log-capture-mode=Everything'],
  });
  t.after(() => rm(dir, { recursive: true, force: true }));
  const canvas = await openCanvas(page);
  const shellOrigin = new URL(page.url()).origin;
  const host = `dns-${Date.now().toString(36)}.example.com`;
  await canvas.evaluate((name) => {
    const link = document.createElement('link');
    link.rel = 'dns-prefetch';
    link.href = `https://${name}/`;
    document.head.append(link);
  }, host);
  await page.waitForTimeout(3_000);
  await stop();

  const text = await readFile(netLog, 'utf8');
  assert.ok(text.includes(shellOrigin), 'the net log records the run');
  assert.deepEqual(resolvingStepsOf(netLogOf(text), host), [], 'no resolver step ran for the prefetched host');
});
