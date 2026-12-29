import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const LINES = 600;
const page = {
  'pages/start/page.html': `<section data-section="probe" data-name="Probe">${'<p>Holz und Maß</p>'.repeat(LINES)}<button et-button type="button">Senden</button></section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
};

test('the first drawn SDK component leaves the layout and the styles of the page as they are', async (t) => {
  const { canvas, page: window, pick } = await openProduct(t, page);
  await waitFor(() => canvas().locator('[data-frame-box] [data-section="probe"]').count(), 'the page');
  await window.waitForTimeout(2500);
  const browser = window.context().browser();
  await canvas().evaluate(() => {
    window.brought = [];
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes)
        for (const node of addedNodes) if (node.nodeName === 'STYLE') window.brought.push(node.textContent);
    }).observe(document.head, { childList: true });
  });
  await browser.startTracing(window, { categories: ['devtools.timeline'] });
  await pick('Button');
  await waitFor(() => canvas().locator('[data-frame-box^="drawing-"]').count(), 'the drawings');
  const { traceEvents } = JSON.parse((await browser.stopTracing()).toString());
  const brought = await canvas().evaluate(() => window.brought);
  const full = traceEvents
    .filter(({ name, args }) => name === 'Layout' && args?.beginData)
    .map(({ args }) => args.beginData)
    .filter(({ dirtyObjects, totalObjects }) => totalObjects > LINES * 2 && dirtyObjects > totalObjects / 2);

  assert.ok(
    brought.some((css) => css.includes('@layer components.sdk')),
    'the opening brings styles of the SDK',
  );
  assert.deepEqual(full, [], 'no layout of the whole canvas');
  assert.deepEqual(
    brought.filter((css) => /@property\s+--/u.test(css)),
    [],
    'no @property comes with a component',
  );
  const size = await canvas().evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--et-spinner-size'),
  );
  assert.notEqual(size, '', 'the properties of the SDK are registered');
});
