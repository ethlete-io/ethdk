import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { launchCanvasApp, studioDirOf, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { openPrototype } from './fixtures/prototype.mjs';
import { sdkTagsPromptOf } from './sdk-parts-prompt.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_SHOT_DIR'];
const FIXTURES = { tischlerei: 'phone' };

const projectOf = async (dir, id, section) => {
  const design = join(dir, 'project/.ethlete/design');
  const product = join(design, id);
  const source = join(checkedInCase, '.ethlete/design/tomflix');
  await cp(join(PAGES, id), product, { recursive: true });
  await rm(join(product, 'pages'), { recursive: true });
  for (const shared of ['start', 'assets/fonts'])
    await cp(join(source, shared), join(product, shared), { recursive: true });
  const start = join(product, 'pages/start');
  await mkdir(start, { recursive: true });
  await writeFile(join(start, 'page.json'), '{ "free": true }');
  await writeFile(join(start, 'page.html'), section);
  await writeFile(
    join(start, 'page.css'),
    'section{padding:32px;min-height:320px}.zeile{display:flex;flex-wrap:wrap;gap:32px}',
  );
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: { [id]: { base: '@ethlete/components' } } }));

  return join(dir, 'project');
};

const iconButtonsOf = (id, button) => {
  const named = button.replace(/name="[^"]*"/u, `name="${FIXTURES[id]}"`);
  const larger = named.replace('<button ', '<button data-larger style="--et-icon-button-size: 8rem" ');
  const onPurpose = [
    named.replace('<button ', '<button style="--studio-icon-size: 30px" '),
    named.replace('<studio-icon ', '<studio-icon class="size-[12px]" '),
  ].join('');
  const trigger = named.replace('<button ', '<button etMenuTrigger ');

  return `<section data-section="werkzeuge" data-name="Werkzeuge"><h2>Werkzeuge</h2><div class="zeile">${named}${larger}<div etMenu>${trigger}<ng-template etMenuSurface><et-menu><a et-menu-item href="#"><studio-icon name="${FIXTURES[id]}" />First</a></et-menu></ng-template></div>${onPurpose}</div></section>`;
};

const offsetsOf = (buttons) =>
  buttons.evaluateAll((all) =>
    all.map((button) => {
      const outer = button.getBoundingClientRect();
      const inner = button.querySelector('studio-icon').getBoundingClientRect();

      return {
        size: Math.round(button.offsetWidth),
        icon: button.querySelector('studio-icon').offsetWidth,
        ofButton: Math.round(parseFloat(getComputedStyle(button).getPropertyValue('--et-icon-button-icon-size'))),
        x: inner.x + inner.width / 2 - (outer.x + outer.width / 2),
        y: inner.y + inner.height / 2 - (outer.y + outer.height / 2),
      };
    }),
  );

test('the SDK list names the icon button', () => {
  assert.match(sdkTagsPromptOf(), /<button et-icon-button [^`]*aria-label=[^`]*<studio-icon name=/u);
});

for (const id of Object.keys(FIXTURES))
  test(`the icon button of the SDK list draws its icon centred in ${id}`, { timeout: 240_000 }, async (t) => {
    const [button] = sdkTagsPromptOf().match(/<button et-icon-button [^`]*?<\/button>/u) ?? [];
    assert.ok(button, 'the SDK list shows an icon button');
    const dir = await mkdtemp(join(tmpdir(), 'studio-icon-button-'));
    const { page } = await launchCanvasApp(t, { dir, project: await projectOf(dir, id, iconButtonsOf(id, button)) });
    t.after(() => rm(dir, { recursive: true, force: true }));
    const errors = [];
    page.on('console', (message) => {
      if (message.type() === 'error' || message.text().includes('[et-icon-button]')) errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 90_000 });
    const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
    await waitFor(canvas, 'the canvas', 60_000);
    for (const device of ['desktop', 'phone']) {
      const frame = () => canvas().locator(`[data-frame-id="page:${device}"][data-ready]`);
      await waitFor(
        async () => (await frame().locator('.zeile button[et-icon-button]').count()) === 5,
        `${id} ${device}`,
        60_000,
      );
    }
    await page.waitForTimeout(1500);
    if (shotDir) await page.screenshot({ path: join(shotDir, `${id}.png`) });
    for (const device of ['desktop', 'phone']) {
      const offsets = await offsetsOf(
        canvas().locator(`[data-frame-id="page:${device}"] .zeile button[et-icon-button]`),
      );
      t.diagnostic(`${device} ${JSON.stringify(offsets)}`);
      assert.notEqual(offsets[0].size, offsets[1].size, 'the public size variable takes');
      const [plain, larger, trigger, ...onPurpose] = offsets;
      for (const { icon, ofButton } of [plain, larger, trigger]) assert.equal(icon, ofButton, `${device} icon size`);
      assert.deepEqual(
        onPurpose.map(({ icon }) => icon),
        [30, 12],
        `${device} a size set on purpose`,
      );
      for (const { icon, x, y } of offsets) {
        assert.ok(icon > 0, `${device} no icon`);
        assert.ok(Math.abs(x) <= 1 && Math.abs(y) <= 1, `${device} icon off centre by ${x}/${y}`);
      }
    }
    const centre = async (locator) => {
      const box = await locator.boundingBox();

      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    const desktop = await openPrototype({ page, canvas: canvas() });
    await page.mouse.click(...(await centre(desktop.locator('button[etmenutrigger]'))));
    await waitFor(async () => (await canvas().locator('et-menu a').count()) === 1, `${id} menu`, 10_000);
    if (shotDir) await page.screenshot({ path: join(shotDir, `${id}-menu.png`) });
    assert.equal(await canvas().locator('et-menu a .et-menu-item-icon studio-icon').count(), 1, 'the menu item slot');
    assert.deepEqual(errors, []);
  });

const SLOTTED = {
  tischlerei: {
    part: 'Button',
    html: (icon) => `
<button et-button type="button" data-probe="start">${icon} Termin anfragen</button>
<button et-button type="button" data-probe="end" iconAlignment="end">${icon} Termin anfragen</button>
<button et-button type="button" data-probe="end" variant="outline">Termin anfragen ${icon}</button>
<button et-button type="button" data-probe="start" variant="outline" iconAlignment="start">Termin anfragen ${icon}</button>
<button et-text-button type="button" data-probe="start">@if (true) {${icon}} Anrufen</button>
<button et-button type="button" data-probe="own" variant="tonal"><span class="eigen">${icon}</span> Werkstatt</button>`,
  },
  lagerleitstand: {
    part: 'Badge',
    html: (icon) => `
<et-badge data-probe="end">Tor 4 ${icon}</et-badge>
<et-badge data-probe="start" iconAlignment="start">Tor 4 ${icon}</et-badge>
<a et-button href="#" data-probe="end">{{ 'Zur Rampe' }} ${icon}</a>
<button et-fab type="button" data-probe="start">${icon}Palette</button>
<et-empty-state data-probe="above" heading="Keine Lieferung">${icon}</et-empty-state>
<et-banner data-probe="start" heading="Tor 4 ist zu">${icon}</et-banner>`,
  },
};
const ICONS = { tischlerei: 'phone', lagerleitstand: 'arrow-right' };

/** Where the icon of each `hosts` element stands beside its text, as seen. */
const sidesOf = (hosts) =>
  hosts.evaluateAll((all) =>
    all.map((host) => {
      const icon = host.querySelector('studio-icon')?.getBoundingClientRect();
      const words = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      let text;
      while (!text && words.nextNode()) {
        if (!words.currentNode.data.trim() || !words.currentNode.parentElement.checkVisibility()) continue;
        const range = document.createRange();
        range.selectNodeContents(words.currentNode);
        text = range.getBoundingClientRect();
      }
      const side = () => {
        if (!icon?.width) return 'none';
        if (host.querySelector('.eigen studio-icon')) return 'own';
        if (icon.bottom <= text.top) return 'above';

        return icon.left + icon.width / 2 < text.left + text.width / 2 ? 'start' : 'end';
      };

      return { side: side(), size: host.querySelector('studio-icon')?.offsetWidth };
    }),
  );

for (const [id, { part, html }] of Object.entries(SLOTTED))
  test(`an icon of ${id} stands in the icon place of the SDK part around it`, { timeout: 240_000 }, async (t) => {
    const dir = await studioDirOf(t, 'studio-icon-slot-');
    const section = `<section data-section="probe" data-name="Probe"><h2>Probe</h2><div class="zeile">${html(`<studio-icon name="${ICONS[id]}" />`)}</div></section>`;
    const { page } = await launchCanvasApp(t, { dir, project: await projectOf(dir, id, section) });
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 90_000 });
    const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
    await waitFor(canvas, 'the canvas', 60_000);
    const wanted = [...section.matchAll(/data-probe="(\w+)"/gu)].map(([, side]) => side);
    const seen = {};
    for (const device of ['desktop', 'phone']) {
      const probes = canvas().locator(`[data-frame-id="page:${device}"][data-ready] [data-probe]`);
      await waitFor(async () => (await probes.count()) === wanted.length, `${id} ${device}`, 60_000);
      await page.waitForTimeout(1500);
      seen[device] = await sidesOf(probes);
      t.diagnostic(`${device} ${JSON.stringify(seen[device])}`);
    }
    if (shotDir) await page.screenshot({ path: join(shotDir, `${id}-slots.png`) });

    await page
      .locator('nav[aria-label="Explorer"] .et-tree-node-label')
      .filter({ has: page.locator(`[title="${part}"]`) })
      .first()
      .click({ timeout: 60_000 });
    const columns = ['rest', 'iconAlignment=end'];
    const cellOf = (column) =>
      canvas()
        .locator('[data-frame-id^="drawing-"] table:has(th[data-use-column="iconAlignment=end"])')
        .locator(`td[data-use-column="${column}"]:has(studio-icon)`)
        .first();
    for (const column of columns) await cellOf(column).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(1500);
    if (shotDir) await page.screenshot({ path: join(shotDir, `${id}-view.png`) });
    const view = [];
    for (const column of columns)
      view.push(...(await sidesOf(cellOf(column).locator(':scope > :not([data-use-cell-title])'))));
    t.diagnostic(`view ${JSON.stringify(view)}`);

    for (const device of ['desktop', 'phone'])
      assert.deepEqual(
        seen[device].map(({ side }) => side),
        wanted,
        device,
      );
    assert.deepEqual(
      view.map(({ side }) => side),
      ['start', 'end'],
      'Start and End of Icon alignment in the view of the part',
    );
  });

/** Where the icon of each `hosts` element stands beside its text, and how much of it a clipping box takes away. */
const inTextOf = (hosts) =>
  hosts.evaluateAll((all) =>
    all.map((host) => {
      const icon = host.querySelector('studio-icon');
      const words = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      let text;
      while (!text && words.nextNode()) if (words.currentNode.data.trim()) text = words.currentNode;
      const baseline = document.createElement('span');
      baseline.style.cssText = 'display:inline-block;width:0;height:0';
      text.after(baseline);
      const box = icon.getBoundingClientRect();
      const scale = box.width / icon.offsetWidth;
      const font = getComputedStyle(text.parentElement);
      const pen = document.createElement('canvas').getContext('2d');
      pen.font = `${font.fontWeight} ${font.fontSize} ${font.fontFamily}`;
      const cap = pen.measureText('H').actualBoundingBoxAscent;
      const y = (box.top + box.height / 2 - baseline.getBoundingClientRect().bottom) / scale + cap / 2;
      baseline.remove();
      let cut = 0;
      for (let at = icon.parentElement; at !== host.parentElement; at = at.parentElement) {
        const style = getComputedStyle(at);
        if (style.overflowY === 'visible') continue;
        const outer = at.getBoundingClientRect();
        const margin = style.overflowY === 'clip' ? parseFloat(style.overflowClipMargin) || 0 : 0;
        cut = Math.max(cut, (outer.top - box.top) / scale - margin, (box.bottom - outer.bottom) / scale - margin);
      }

      return { size: icon.offsetWidth, y: Math.round(y * 10) / 10, cut: Math.round(cut * 10) / 10 };
    }),
  );

test('an icon stays whole and centred on the text of an SDK part', { timeout: 240_000 }, async (t) => {
  const dir = await studioDirOf(t, 'studio-icon-text-');
  const icon = '<studio-icon name="phone" />';
  const section = `<section data-section="probe" data-name="Probe"><h2>Probe</h2><div class="zeile">
<et-chip>${icon} Holztisch</et-chip>
<et-chip>Holztisch ${icon}</et-chip>
<et-chip removable>${icon} Holztisch</et-chip>
<et-form-field><et-label>Suche</et-label><studio-icon etInputPrefix name="phone" /><input etInput /></et-form-field>
<div etMenu><button et-button type="button" etMenuTrigger>Mehr</button><ng-template etMenuSurface><et-menu><a et-menu-item href="#">${icon} Anrufen</a><a et-menu-item href="#">Anrufen ${icon}</a></et-menu></ng-template></div></div></section>`;
  const { page } = await launchCanvasApp(t, { dir, project: await projectOf(dir, 'tischlerei', section) });
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 90_000 });
  const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
  await waitFor(canvas, 'the canvas', 60_000);
  for (const device of ['desktop', 'phone']) {
    const chips = () => canvas().locator(`[data-frame-id="page:${device}"][data-ready] et-chip`);
    await waitFor(async () => (await chips().count()) === 3, `${device} chips`, 60_000);
  }
  await page.waitForTimeout(1500);
  const chips = await inTextOf(canvas().locator('[data-frame-id="page:desktop"] et-chip'));
  const prefixGap = await canvas()
    .locator('[data-frame-id="page:desktop"] et-form-field')
    .evaluate((field) => {
      const icon = field.querySelector('studio-icon').getBoundingClientRect();
      const input = field.querySelector('input').getBoundingClientRect();
      const scale = field.getBoundingClientRect().width / field.offsetWidth;

      return Math.round((input.left - icon.right) / scale);
    });
  if (shotDir)
    await canvas()
      .locator('[data-frame-id="page:desktop"] et-form-field')
      .screenshot({ path: join(shotDir, 'text-field.png') });
  const desktop = await openPrototype({ page, canvas: canvas() });
  const trigger = await desktop.locator('button[etmenutrigger]').boundingBox();
  await page.mouse.click(trigger.x + trigger.width / 2, trigger.y + trigger.height / 2);
  await waitFor(async () => (await canvas().locator('et-menu a').count()) === 2, 'the menu', 10_000);
  await page.waitForTimeout(500);
  if (shotDir) {
    await desktop.locator('.zeile').screenshot({ path: join(shotDir, 'text-chips.png') });
    await canvas()
      .locator('et-menu')
      .screenshot({ path: join(shotDir, 'text-menu.png') });
  }
  const items = await inTextOf(canvas().locator('et-menu a'));
  t.diagnostic(`chips ${JSON.stringify(chips)}`);
  t.diagnostic(`menu ${JSON.stringify(items)}`);
  t.diagnostic(`prefix gap ${prefixGap}`);

  for (const { size, y, cut } of [...chips, ...items]) {
    assert.ok(size > 0, 'no icon');
    assert.equal(cut, 0, 'the icon is cut');
    assert.ok(Math.abs(y) <= 1, `the icon is off the text by ${y}`);
  }
  assert.deepEqual(
    items.map(({ size }) => size),
    [16, 16],
    'the menu icon size of the SDK',
  );
  assert.equal(prefixGap, 8, 'the prefix icon has the gap of a text');
});
