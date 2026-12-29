import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { openPrototype } from './fixtures/prototype.mjs';
import { sdkTagsPromptOf } from './sdk-parts-prompt.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_SHOT_DIR'];
const FIXTURES = { tischlerei: 'phone', lagerleitstand: 'search' };

const projectOf = async (dir, id, button) => {
  const design = join(dir, 'project/.ethlete/design');
  const product = join(design, id);
  const source = join(checkedInCase, '.ethlete/design/tomflix');
  await cp(join(PAGES, id), product, { recursive: true });
  await rm(join(product, 'pages'), { recursive: true });
  for (const shared of ['start', 'assets/fonts'])
    await cp(join(source, shared), join(product, shared), { recursive: true });
  const named = button.replace(/name="[^"]*"/u, `name="${FIXTURES[id]}"`);
  const larger = named.replace('<button ', '<button data-larger style="--et-icon-button-size: 8rem" ');
  const onPurpose = [
    named.replace('<button ', '<button style="--studio-icon-size: 30px" '),
    named.replace('<studio-icon ', '<studio-icon class="size-[12px]" '),
  ].join('');
  const trigger = named.replace('<button ', '<button etMenuTrigger ');
  const start = join(product, 'pages/start');
  await mkdir(start, { recursive: true });
  await writeFile(join(start, 'page.json'), '{ "free": true }');
  await writeFile(
    join(start, 'page.html'),
    `<section data-section="werkzeuge" data-name="Werkzeuge"><h2>Werkzeuge</h2><div class="zeile">${named}${larger}<div etMenu>${trigger}<ng-template etMenuSurface><et-menu><a et-menu-item href="#">First</a></et-menu></ng-template></div>${onPurpose}</div></section>`,
  );
  await writeFile(join(start, 'page.css'), 'section{padding:32px;height:320px}.zeile{display:flex;gap:32px}');
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: { [id]: { base: '@ethlete/components' } } }));

  return join(dir, 'project');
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
    const { page } = await launchCanvasApp(t, { dir, project: await projectOf(dir, id, button) });
    t.after(() => rm(dir, { recursive: true, force: true }));
    const errors = [];
    page.on('console', (message) => {
      if (message.type() === 'error' || message.text().includes('[et-icon-button]')) errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 90_000 });
    const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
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
    assert.deepEqual(errors, []);
  });
