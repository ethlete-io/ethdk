import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  CANVAS_ORIGIN,
  CANVAS_URL,
  canvasPageOf,
  canvasTargetOf,
  navigationAllowed,
  SHELL_ENTRY_ARGUMENT,
} from './canvas-protocol.mjs';

test('a canvas request goes to the same path and query on the local Vite server', () => {
  assert.equal(
    canvasTargetOf('studio-canvas://canvas/@fs/home/a%20b/page.component.ts?t=12', 4520),
    'http://127.0.0.1:4520/@fs/home/a%20b/page.component.ts?t=12',
  );
  assert.equal(canvasTargetOf(CANVAS_URL, 4520), 'http://127.0.0.1:4520/canvas.html');
});

test('a request to another host of the canvas scheme is refused', () => {
  assert.equal(canvasTargetOf('studio-canvas://elsewhere/canvas.html', 4520), null);
  assert.equal(canvasTargetOf('studio-canvas://canvas:99/canvas.html', 4520), null);
});

const shellEntry = 'http://127.0.0.1:4520/';

test('a subframe navigation stays on the canvas origin', () => {
  const allowed = (url) => navigationAllowed({ url, isMainFrame: false, byShell: false }, shellEntry);
  assert.equal(allowed(shellEntry), false);
  assert.equal(allowed('http://127.0.0.1:4520/canvas.html'), false);
  assert.equal(allowed('data:text/html,x'), false);
  assert.equal(allowed(CANVAS_URL), true);
  assert.equal(allowed(`${CANVAS_ORIGIN}/other.html`), true);
  assert.equal(allowed('studio-canvas://elsewhere/canvas.html'), false);
  assert.equal(allowed('http://127.0.0.1:4521/'), false);
  assert.equal(allowed('https://example.com/'), false);
});

test('the main frame only reloads the shell entry, and only when the shell itself asks', () => {
  const allowed = (url, byShell) => navigationAllowed({ url, isMainFrame: true, byShell }, shellEntry);
  assert.equal(allowed(shellEntry, true), true);
  assert.equal(allowed(`${shellEntry}#frame`, true), true);
  assert.equal(allowed(shellEntry, false), false, 'a frame other than the shell asked');
  assert.equal(allowed('http://127.0.0.1:4520/canvas.html', true), false);
  assert.equal(allowed(`${shellEntry}?other`, true), false);
  assert.equal(allowed(CANVAS_URL, true), false);
  assert.equal(allowed('https://example.com/', true), false);
});

const preloadSource = readFileSync(new URL('./preload.cjs', import.meta.url), 'utf8');

const studioApiOn = (href, argv) => {
  const exposed = {};
  runInNewContext(preloadSource, {
    require: () => ({ contextBridge: { exposeInMainWorld: (name, api) => (exposed[name] = api) }, ipcRenderer: {} }),
    process: { argv },
    location: { href },
  });

  return exposed.studioV3;
};

test('only the shell entry document gets the Studio API', () => {
  const argv = ['electron', `${SHELL_ENTRY_ARGUMENT}${shellEntry}`];
  assert.equal(typeof studioApiOn(shellEntry, argv), 'object');
  assert.equal(typeof studioApiOn(`${shellEntry}#frame`, argv), 'object');
  assert.equal(studioApiOn('http://127.0.0.1:4520/canvas.html', argv), undefined);
  assert.equal(studioApiOn(`${shellEntry}?other`, argv), undefined);
  assert.equal(studioApiOn(CANVAS_URL, argv), undefined);
  assert.equal(studioApiOn(shellEntry, ['electron']), undefined, 'a window without a shell entry');
});

test('the preload hands the shell the canvas URL the protocol serves', () => {
  assert.ok(preloadSource.includes(`canvasUrl: '${CANVAS_URL}'`), 'preload exposes CANVAS_URL');
  assert.ok(preloadSource.includes(`'${SHELL_ENTRY_ARGUMENT}'`), 'preload reads the shell entry main passes');
});

test('the canvas page names the shell origin it may serve in its head', () => {
  const html =
    '<!doctype html>\n<html lang="de">\n  <head>\n    <meta charset="utf-8" />\n  </head><body></body></html>';
  const page = canvasPageOf(html, 'http://127.0.0.1:4520');
  assert.ok(page.includes('<head><meta name="studio-shell-origin" content="http://127.0.0.1:4520" />'), page);
  assert.ok(canvasPageOf(html, 'http://a"b<c').includes('content="http://a&quot;b&lt;c"'));
  assert.equal(canvasPageOf('<body></body>', 'http://127.0.0.1:4520'), '<body></body>');
});
