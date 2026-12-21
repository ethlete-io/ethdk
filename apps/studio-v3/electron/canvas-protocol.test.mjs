import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CANVAS_ORIGIN, CANVAS_URL, canvasPageOf, canvasTargetOf, navigationAllowed } from './canvas-protocol.mjs';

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

test('navigation stays on the shell origin and the canvas origin', () => {
  const shell = 'http://127.0.0.1:4520';
  assert.equal(navigationAllowed('http://127.0.0.1:4520/index.html', shell), true);
  assert.equal(navigationAllowed(CANVAS_URL, shell), true);
  assert.equal(navigationAllowed(`${CANVAS_ORIGIN}/other.html`, shell), true);
  assert.equal(navigationAllowed('studio-canvas://elsewhere/canvas.html', shell), false);
  assert.equal(navigationAllowed('http://127.0.0.1:4521/', shell), false);
  assert.equal(navigationAllowed('https://example.com/', shell), false);
});

test('the preload hands the shell the canvas URL the protocol serves', () => {
  const preload = readFileSync(new URL('./preload.cjs', import.meta.url), 'utf8');
  assert.ok(preload.includes(`canvasUrl: '${CANVAS_URL}'`), 'preload exposes CANVAS_URL');
});

test('the canvas page names the shell origin it may serve in its head', () => {
  const html =
    '<!doctype html>\n<html lang="de">\n  <head>\n    <meta charset="utf-8" />\n  </head><body></body></html>';
  const page = canvasPageOf(html, 'http://127.0.0.1:4520');
  assert.ok(page.includes('<head><meta name="studio-shell-origin" content="http://127.0.0.1:4520" />'), page);
  assert.ok(canvasPageOf(html, 'http://a"b<c').includes('content="http://a&quot;b&lt;c"'));
  assert.equal(canvasPageOf('<body></body>', 'http://127.0.0.1:4520'), '<body></body>');
});
