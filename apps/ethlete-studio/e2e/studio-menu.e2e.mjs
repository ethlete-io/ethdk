#!/usr/bin/env node
import { resolve } from 'node:path';
import { withStudio } from '../../../tools/scripts/verify-studio-headless.mjs';

const root = resolve(import.meta.dirname, '../../..');
const args = process.argv.slice(2);
const built = args.includes('--built') ? resolve(args[args.indexOf('--built') + 1]) : undefined;
const shot = args.includes('--shot') ? resolve(args[args.indexOf('--shot') + 1]) : undefined;

process.env['DE_PORT'] ??= '4474';

const TRIGGER = 'ethlete-studio-menu button[aria-label="Studio-Menü"]';

const radii = (page) =>
  page.evaluate((selector) => {
    const button = document.querySelector(selector);
    const svg = button.querySelector('svg');
    const rect = svg.querySelector('rect');
    const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    const style = getComputedStyle(button);

    return {
      button: parseFloat(style.borderTopLeftRadius),
      outline: style.outlineStyle,
      mark: Number(rect.getAttribute('rx')) * scale,
    };
  }, TRIGGER);

const tileChroma = (page) =>
  page.evaluate((selector) => {
    const button = document.querySelector(selector);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const toRgba = (color) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);

      return [...context.getImageData(0, 0, 1, 1).data];
    };
    const fills = [getComputedStyle(button).backgroundColor, getComputedStyle(button.querySelector('svg rect')).fill];

    return fills
      .map(toRgba)
      .filter(([, , , alpha]) => alpha > 0)
      .map(([red, green, blue]) => (Math.max(red, green, blue) - Math.min(red, green, blue)) / 255);
  }, TRIGGER);

const STATES = [
  { name: 'rest', enter: async () => undefined },
  { name: 'hover', enter: (page) => page.hover(TRIGGER) },
  {
    name: 'focus-visible',
    enter: async (page) => {
      await page.keyboard.press('Shift');
      await page.focus(TRIGGER);
    },
  },
  {
    name: 'open',
    enter: async (page) => {
      await page.click(TRIGGER);
      await page.waitForSelector('et-menu[aria-label="Studio"]');
      await page.mouse.move(800, 800);
    },
  },
];

const results = await withStudio(
  async ({ page, studioUrl }) => {
    const rows = [];

    for (const state of STATES) {
      await page.goto(studioUrl);
      await page.evaluate((checkout) => {
        localStorage.clear();
        localStorage.setItem(
          'ethlete-studio.call-view',
          JSON.stringify({ checkout, systemProduct: 'studio', systemEntry: 'pages/system' }),
        );
      }, root);
      await page.goto(studioUrl);
      await page.waitForSelector(TRIGGER, { timeout: 60000 });
      await page.waitForTimeout(1500);
      await state.enter(page);
      await page.waitForTimeout(400);

      const measured = await radii(page);
      const ok = Math.abs(measured.button - measured.mark) < 0.01;

      rows.push({ state: state.name, ok });
      console.log(
        `${ok ? 'PASS' : 'FAIL'}  trigger ${state.name.padEnd(14)} button radius ${measured.button}px, mark radius ${measured.mark}px`,
      );

      if (state.name === 'hover' || state.name === 'open') {
        const chroma = await tileChroma(page);
        const grey = chroma.length > 0 && chroma.every((value) => value < 0.12);

        rows.push({ state: `${state.name} tile`, ok: grey });
        console.log(
          `${grey ? 'PASS' : 'FAIL'}  trigger ${state.name.padEnd(14)} tile stays grey, chroma ${chroma.map((value) => value.toFixed(3)).join('/')}`,
        );
      }
    }

    await page.goto(studioUrl);
    await page.waitForSelector(TRIGGER, { timeout: 60000 });
    await page.evaluate(() => {
      const internals = window.__TAURI_INTERNALS__;
      const invoke = internals.invoke;

      window.__hostCalls = [];
      internals.invoke = (command, args) => {
        window.__hostCalls.push(command);
        if (command === 'help_open') return Promise.resolve(null);
        if (command === 'plugin:app|version') return Promise.resolve('0.2.0-e2e.1');
        if (command === 'design_mcp_entry') return Promise.resolve('/opt/ethlete-studio/design/cli.mjs');
        if (command === 'design_claude_plugin') return Promise.resolve(null);

        return invoke(command, args);
      };
    });
    await page.waitForTimeout(1500);

    const check = (name, ok, detail = '') => {
      rows.push({ state: name, ok });
      console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` - ${detail}` : ''}`);
    };
    const pick = async (label, submenu) => {
      await page.click(TRIGGER);
      await page.waitForSelector('et-menu[aria-label="Studio"]');

      if (submenu) {
        await page.getByRole('menuitem', { name: submenu }).click();
        await page.waitForSelector('et-menu[aria-label="Design-Server"]');
      }

      await page.getByRole('menuitem', { name: label, exact: true }).click();
      await page.waitForTimeout(400);
    };
    const scrollEndInset = (selector) =>
      page.evaluate(async (selector) => {
        const host = document.querySelector(selector);
        const header = host.querySelector('.et-overlay-header');
        const body = host.querySelector('.et-overlay-body');
        const content = body.querySelectorAll(
          '.et-overlay-body-container *:not(.et-overlay-body-start-element, .et-overlay-body-end-element)',
        );

        body.scrollTop = body.scrollHeight;
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        const lastBottom = Math.max(...[...content].map((element) => element.getBoundingClientRect().bottom));

        return {
          scrolls: body.scrollHeight > body.clientHeight,
          top:
            header.getBoundingClientRect().top -
            host.getBoundingClientRect().top +
            parseFloat(getComputedStyle(header).paddingTop),
          bottom: body.getBoundingClientRect().bottom - lastBottom,
        };
      }, selector);
    const closeWithEscape = async (selector) => {
      await page.keyboard.press('Escape');
      await page.waitForSelector(selector, { state: 'detached', timeout: 5000 });
      await page.waitForTimeout(300);

      return page.evaluate(
        ({ selector, trigger }) => ({
          gone: !document.querySelector(selector),
          focusOnTrigger: document.activeElement === document.querySelector(trigger),
        }),
        { selector, trigger: TRIGGER },
      );
    };

    await pick('Tastenkürzel');
    const shortcutRows = await page.locator('ethlete-shortcuts-dialog dt').count();
    check('row Tastenkürzel opens the dialog', shortcutRows === 7, `${shortcutRows} shortcut rows`);
    await page.setViewportSize({ width: 1440, height: 360 });
    await page.waitForTimeout(300);
    const shortcutsEnd = await scrollEndInset('ethlete-shortcuts-dialog');
    check(
      'Tastenkürzel scrolled to the end keeps the top inset below its last row',
      shortcutsEnd.scrolls && Math.abs(shortcutsEnd.bottom - shortcutsEnd.top) < 1,
      JSON.stringify(shortcutsEnd),
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    const shortcutsClosed = await closeWithEscape('ethlete-shortcuts-dialog');
    check(
      'Tastenkürzel closes on Escape, focus on the tile',
      shortcutsClosed.gone && shortcutsClosed.focusOnTrigger,
      JSON.stringify(shortcutsClosed),
    );

    await pick('Über Studio');
    const about = (await page.locator('ethlete-about-dialog').textContent())?.replace(/\s+/g, ' ') ?? '';
    check(
      'row Über Studio shows the host version',
      about.includes('Version 0.2.0-e2e.1') && about.includes('MIT-Lizenz'),
      about.trim(),
    );
    const aboutClosed = await closeWithEscape('ethlete-about-dialog');
    check(
      'Über Studio closes on Escape, focus on the tile',
      aboutClosed.gone && aboutClosed.focusOnTrigger,
      JSON.stringify(aboutClosed),
    );

    await pick('Agent verbinden (MCP)');
    await page.waitForSelector('ethlete-agent-connect-dialog section button[aria-label="Kopieren"]');

    for (let tab = 0; tab < 6; tab++) {
      const onCopy = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Kopieren');

      if (onCopy) break;
      await page.keyboard.press('Tab');
    }

    await page.waitForTimeout(300);
    const copyRing = await page.evaluate(() => {
      const button = document.activeElement;
      const style = getComputedStyle(button);
      const reach = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
      const box = button.getBoundingClientRect();
      const ring = {
        top: box.top - reach,
        right: box.right + reach,
        bottom: box.bottom + reach,
        left: box.left - reach,
      };
      const clipped = [];

      for (let element = button.parentElement; element; element = element.parentElement) {
        if (getComputedStyle(element).overflow === 'visible') continue;
        const clip = element.getBoundingClientRect();

        if (ring.top < clip.top || ring.right > clip.right || ring.bottom > clip.bottom || ring.left < clip.left) {
          clipped.push(element.tagName.toLowerCase());
        }
        if (element.tagName === 'ETHLETE-AGENT-CONNECT-DIALOG') break;
      }

      return { label: button.getAttribute('aria-label'), outline: style.outlineStyle, reach, clipped };
    });
    check(
      'Agent verbinden: the focused copy button ring is clipped by no block',
      copyRing.label === 'Kopieren' && copyRing.outline !== 'none' && copyRing.clipped.length === 0,
      JSON.stringify(copyRing),
    );
    if (shot) await page.locator('ethlete-agent-connect-dialog section').first().screenshot({ path: shot });
    await page.setViewportSize({ width: 900, height: 600 });
    await page.waitForTimeout(300);
    const agentEnd = await scrollEndInset('ethlete-agent-connect-dialog');
    check(
      'Agent verbinden in the 900x600 minimum window scrolled to the end keeps the top inset below the Cursor block',
      agentEnd.scrolls && Math.abs(agentEnd.bottom - agentEnd.top) < 1,
      JSON.stringify(agentEnd),
    );
    const endShot = args.includes('--end-shot') ? resolve(args[args.indexOf('--end-shot') + 1]) : undefined;

    if (endShot) await page.screenshot({ path: endShot });
    await page.setViewportSize({ width: 1440, height: 900 });
    await closeWithEscape('ethlete-agent-connect-dialog');

    await pick('Hilfe');
    const calls = await page.evaluate(() => window.__hostCalls);
    check('row Hilfe asks the host to open the docs', calls.includes('help_open'), calls.join(','));

    await page.evaluate(() => {
      window.__hostCalls = [];
    });
    await pick('Neu laden', /^Design-Server · (läuft|veraltet)$/);
    const reloadCalls = await page.evaluate(() => window.__hostCalls);
    check(
      'row Neu laden reads the project and the server again',
      reloadCalls.includes('design_project'),
      reloadCalls.join(','),
    );

    await page.click(TRIGGER);
    await page.waitForSelector('et-menu[aria-label="Studio"]');
    const menuRows = await page.getByRole('menuitem').allTextContents();
    check(
      'the menu names the server state and offers Checkouts suchen…',
      menuRows.some((label) => label.trim() === 'Checkouts suchen…') &&
        menuRows.some((label) => /^Design-Server · (läuft|veraltet)$/.test(label.trim())),
      menuRows.join('|'),
    );
    await page.keyboard.press('Escape');

    await page.mouse.click(600, 400);
    await page.keyboard.press('Control+/');
    await page.waitForTimeout(400);
    const byKey = await page.locator('ethlete-shortcuts-dialog').count();
    check('Ctrl+/ opens Tastenkürzel', byKey === 1, `${byKey} dialogs`);
    await page.keyboard.press('Escape');

    return rows;
  },
  { built },
);

const failed = results.filter((row) => !row.ok);

console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length || !results.length ? 1 : 0);
