import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { copyOf, element, openProduct, roundShown, writeRound } from './fixtures/split-canvas.mjs';

const MENU = `<div etMenu class="menue"><button et-button etMenuTrigger type="button">Mehr</button><ng-template etMenuSurface><et-menu><a et-menu-item href="/hilfe">Hilfe</a><a et-menu-item href="https://example.com/">Partner</a></et-menu></ng-template></div>`;

const SHEET = `import { Component } from '@angular/core';
import { BUTTON_IMPORTS, createOverlayOpener, defineOverlay, injectBottomSheetStrategy, injectRightSheetStrategy, OVERLAY_CONTENT_IMPORTS } from '@ethlete/components';

@Component({
  selector: 'app-navigation',
  template: '<et-overlay-main><et-overlay-body><a et-button href="/konto">Konto</a><form action="/finden"><input name="q" class="feld" /><button class="senden">Finden</button></form></et-overlay-body></et-overlay-main>',
  imports: [BUTTON_IMPORTS, OVERLAY_CONTENT_IMPORTS],
})
class Navigation {}
`;
const OPENER = `navigation = createOverlayOpener(defineOverlay({
    component: Navigation,
    strategies: () => [{ strategy: injectBottomSheetStrategy().build() }, { breakpoint: 'md', strategy: injectRightSheetStrategy().build() }],
  }));`;
const DIALOG = SHEET.replaceAll('injectBottomSheetStrategy, injectRightSheetStrategy', 'injectDialogStrategy');
const DIALOG_OPENER = `navigation = createOverlayOpener(defineOverlay({ component: Navigation, strategies: () => [{ strategy: injectDialogStrategy().build() }] }));`;

const LINKS = `<a class="fest" href="/angebote">Angebote</a> <a class="sprung" href="#unten">Unten</a> <a class="leer" href="">Oben</a> <a class="still" href="/still" (click)="$event.stopPropagation()">Still</a> <a class="neu" href="/neu" target="_blank">Neu</a> <a class="mail" href="mailto:post@example.com">Mail</a>
<button et-button type="button" class="oeffnen" (click)="navigation.open()">Bereiche</button>${MENU}
<form action="/suche" class="suche"><input name="q" class="feld" /><button class="senden">Suchen</button></form>`;
const HEAD_CSS = 'display: block; padding: 24px; font-size: 20px; min-height: 420px;';

/** A shop on a split page, its header also in a round. */
const SHOP = {
  'pages/start/page.html': `<header studio-element-kopf data-section="kopf" data-name="Kopf"></header>
<section studio-element-ware data-section="ware" data-name="Ware"></section>`,
  'pages/start/page.css': 'body { background: rgb(250, 244, 232); color: rgb(38, 30, 24); }',
  ...element('kopf', {
    name: 'Kopf',
    tag: 'header',
    html: `<h1>Hofladen</h1>${LINKS}`,
    css: `:host { ${HEAD_CSS} }`,
    source: `${SHEET}export class Kopf { protected ${OPENER} }`,
  }),
  ...element('ware', {
    name: 'Ware',
    tag: 'section',
    html: '<h2 id="unten">Honig</h2>',
    css: ':host { display: block; padding: 24px; min-height: 600px; }',
  }),
};

/** An internal tool in one page file. */
const TOOL = {
  'pages/start/page.html': `<section data-section="schichten" data-name="Schichten"><h1>Schichten</h1>${LINKS}</section>
<section data-section="lager" data-name="Lager"><h2 id="unten">Lager</h2></section>`,
  'pages/start/page.css': `[data-section='schichten'] { ${HEAD_CSS} } [data-section='lager'] { min-height: 600px; }`,
  'pages/start/page.component.ts': `${DIALOG}export class Seite { protected ${DIALOG_OPENER} }`,
};

/** Playwright scrolls the document to reach a target that still moves in; Studio scrolls it back, and the click misses. */
const isAtRest = (locator) =>
  locator.evaluate((element) => {
    const around = [];
    for (let at = element; at && !at.dataset.frameBox; at = at.parentElement) around.push(at);

    return around.every(
      (at) =>
        getComputedStyle(at).opacity === '1' &&
        at
          .getAnimations()
          .every(({ playState, timeline }) => playState === 'finished' || timeline !== document.timeline),
    );
  });

/**
 * The addresses of all windows but the hidden one in which Studio draws its pictures: that one opens at any time.
 * Asks the browser: `pages()` leaves out a window whose first navigation was stopped.
 */
const windowsOf = async (page) => {
  const pictures = new URL('canvas.html', page.url()).href;
  const session = await page.context().browser().newBrowserCDPSession();
  const urls = async () => {
    const { targetInfos } = await session.send('Target.getTargets');

    return targetInfos.filter(({ type }) => type === 'page').map(({ url }) => url);
  };
  const isLoading = (url) => !url || url === 'about:blank';
  await waitFor(async () => !(await urls()).some(isLoading), 'the addresses', 5_000).catch(() => undefined);
  const found = await urls();
  await session.detach();

  return found.filter((url) => url !== pictures);
};

const useEveryLink = async (app, device, chosen) => {
  const { page, canvas } = app;
  if (chosen) await page.locator(`[data-chip="${chosen}"] [role="button"]`).click();
  const box = await openPrototype({ page, canvas: canvas() }, device);
  const place = `${chosen ?? 'page'} ${device}`;
  const menuLinks = canvas().locator('et-menu a');
  const overlay = canvas().locator('et-overlay-body');
  const openMenu = async () => {
    await box.locator('.menue button').click();
    await waitFor(async () => (await menuLinks.count()) === 2 && (await isAtRest(menuLinks.first())), 'the menu');
  };
  const openOverlay = async () => {
    if (await overlay.count()) return;
    await box.locator('.oeffnen').click();
    await waitFor(
      async () => (await overlay.locator('a').isVisible()) && (await isAtRest(overlay.locator('a'))),
      'the overlay',
    );
  };
  const enterOn = async (locator) => {
    await locator.focus();
    await page.keyboard.press('Enter');
  };
  const steps = {
    'a link': () => box.locator('.fest').click(),
    'a link with Enter': () => enterOn(box.locator('.fest')),
    'a link with Ctrl': () => box.locator('.fest').click({ modifiers: ['Control'] }),
    'a link with the middle button': () => box.locator('.fest').click({ button: 'middle' }),
    'a link to a place on the page': () => box.locator('.sprung').click(),
    'a link without a target': () => box.locator('.leer').click(),
    'a link whose click the page keeps': () => box.locator('.still').click(),
    'a link to a new window': () => box.locator('.neu').click(),
    'a mail link': () => box.locator('.mail').click(),
    'a form': () => box.locator('.suche .senden').click(),
    'a form with Enter': () => enterOn(box.locator('.suche .feld')),
    'a menu link': async () => {
      await openMenu();
      await menuLinks.first().click();
      await waitFor(async () => (await menuLinks.count()) === 0, 'the link closes its menu', 10_000);
    },
    'a menu link with Enter': async () => {
      await openMenu();
      await enterOn(menuLinks.first());
      await waitFor(async () => (await menuLinks.count()) === 0, 'Enter on the link closes its menu', 10_000);
    },
    'a menu link to another site': async () => {
      await openMenu();
      await menuLinks.nth(1).click();
      await waitFor(async () => (await menuLinks.count()) === 0, 'the link to another site closes its menu', 10_000);
    },
    'an overlay link': async () => {
      await openOverlay();
      await overlay.locator('a').click();
    },
    'an overlay link with Enter': async () => {
      await openOverlay();
      await enterOn(overlay.locator('a'));
    },
    'an overlay link with the middle button': async () => {
      await openOverlay();
      await overlay.locator('a').click({ button: 'middle' });
    },
    'a form in an overlay': async () => {
      await openOverlay();
      await overlay.locator('.senden').click();
    },
  };
  await canvas().evaluate(() => (window.sameDocument = true));
  const url = canvas().url();
  const windows = await windowsOf(page);
  for (const [what, step] of Object.entries(steps)) {
    const failed = await step().then(
      () => null,
      (error) => error.message,
    );
    await page.waitForTimeout(300);
    const after = page.frames().find((frame) => frame.parentFrame() === page.mainFrame());
    assert.deepEqual(
      {
        url: after?.url(),
        same: await after?.evaluate(() => window.sameDocument ?? false),
        windows: await windowsOf(page),
        failed,
      },
      { url, same: true, windows, failed: null },
      `${place}: ${what} leaves the canvas as it is`,
    );
  }
  await app.shot(`links-${place.replaceAll(/[: ]/gu, '-')}`);
  await page.keyboard.press('Escape');
  await waitFor(async () => (await overlay.count()) === 0, 'the overlay closes');
  await leavePrototype({ page, canvas: canvas() });
};

test('no link or form takes the canvas away: a split page and its round', { timeout: 300_000 }, async (t) => {
  const app = await openProduct(t, SHOP);
  await waitFor(async () => (await app.canvas().locator('.menue').count()) === 2, 'the page');
  for (const device of ['desktop', 'phone']) await useEveryLink(app, device);

  const copy = copyOf(SHOP, 'kopf');
  await writeRound(app.product, 'kopf-round-1', { a: { ...copy, recommended: true }, b: copy });
  await app.pick('Kopf');
  await roundShown(app, { id: 'kopf', alternatives: ['a', 'b'], devices: ['desktop', 'phone'] });
  for (const device of ['desktop', 'phone']) await useEveryLink(app, device, `section:kopf:r1:b:${device}`);
});

test('no link or form takes the canvas away: a page in one file', { timeout: 300_000 }, async (t) => {
  const app = await openProduct(t, TOOL);
  await waitFor(async () => (await app.canvas().locator('.menue').count()) === 2, 'the page');
  for (const device of ['desktop', 'phone']) await useEveryLink(app, device);
});
