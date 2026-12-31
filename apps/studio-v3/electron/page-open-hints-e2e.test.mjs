import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const PRODUCTS = {
  shop: {
    ...SHOP,
    'components/sorte/sorte.html':
      '<b>{{ name() }}</b><button etToggletip="Frisch geröstet" [etToggletipOpen]="true">{{ preis() }} Euro</button>',
  },
  club: {
    ...CLUB,
    'components/spiel/spiel.html':
      '<b>Gegen {{ gast() }}</b><button etToggletip="Anpfiff um 18 Uhr" [etToggletipOpen]="true" placement="bottom">Info</button>',
  },
};

const readIn = () =>
  [...document.querySelectorAll('[data-frame-box]')].map((frame) => {
    const edge = frame.getBoundingClientRect();
    const zoom = edge.width / frame.offsetWidth;
    const triggers = [...frame.querySelectorAll('[aria-haspopup="dialog"]')].map((one) => one.getBoundingClientRect());
    const panes = [...frame.querySelectorAll('.et-overlay-runtime-pane')]
      .filter((one) => one.checkVisibility({ visibilityProperty: true }))
      .map((one) => one.getBoundingClientRect());
    const gapTo = (pane) => (trigger) =>
      Math.max(
        trigger.top - pane.bottom,
        pane.top - trigger.bottom,
        trigger.left - pane.right,
        pane.left - trigger.right,
      ) / zoom;

    return {
      frame: frame.dataset.frameBox,
      triggers: triggers.length,
      open: panes.length,
      atTheirTrigger: panes.filter((pane) => triggers.some((trigger) => Math.abs(gapTo(pane)(trigger)) < 20)).length,
      inTheFrame: panes.filter((pane) => pane.left >= edge.left - 1 && pane.right <= edge.right + 1).length,
    };
  });

for (const [name, files] of Object.entries(PRODUCTS))
  test(
    `${name}: what a page has open from the start is open in each frame, also in one outside the view`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, shot } = await openProduct(t, files);
      const wanted = BOTH.map((device) => ({
        frame: `page:${device}`,
        triggers: 2,
        open: 2,
        atTheirTrigger: 2,
        inTheFrame: 2,
      }));
      const read = () => canvas().evaluate(readIn);
      const isOpen = async () => JSON.stringify(await read().catch(() => [])) === JSON.stringify(wanted);
      await waitFor(isOpen, 'every hint is open', 45_000).catch(() => undefined);
      await shot(`page-hints-${name}`);
      assert.deepEqual(await read(), wanted);

      const moveBy = (x) =>
        page.evaluate((by) => {
          const canvasView = window.ng.getComponent(document.querySelector('et-canvas'));
          canvasView.tx.update((tx) => tx + by);
        }, x);
      await moveBy(-5000);
      await page.waitForTimeout(1500);
      await moveBy(5000);
      await waitFor(isOpen, 'every hint is open once the frames are back in view', 15_000).catch(() => undefined);
      assert.deepEqual(await read(), wanted);
    },
  );
