import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { launchCanvasApp, studioDirOf, waitFor } from './fixtures/canvas-app.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';

const FAKE_AGENT = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const PRODUCTS = [{ id: 'tischlerei' }, { id: 'lagerleitstand', base: '@ethlete/components' }];

const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 24"><path d="M0 0h90v24H0z" fill="#8a5a2b"/></svg>';

const useAgent = async (t, dir, env) => {
  const [bin, script] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGENT}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(script, JSON.stringify([{ when: 'bernommen', say: 'Gut.', files: {} }]));
  const previous = { ...process.env };
  t.after(() => (process.env = previous));
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: join(dir, 'project'),
    FAKE_AGENT_SCRIPT: script,
    FAKE_AGENT_TURN_LOG: join(dir, 'turns.log'),
    STUDIO_V3_RECORD: '',
    ...env,
  });
};

const studioOf = async (t, one, env = {}) => {
  const dir = await studioDirOf(t, 'studio-first-looks-');
  const project = join(dir, 'project');
  const design = join(project, '.ethlete/design');
  const folder = join(design, one.id);
  await mkdir(design, { recursive: true });
  await writeFile(
    join(design, 'config.json'),
    JSON.stringify({ products: { [one.id]: one.base ? { base: one.base } : {} } }),
  );
  await writeFiles(folder, {
    'product.json': JSON.stringify({ name: one.id }),
    'start/logo-round-1.json': JSON.stringify({
      replies: ['Ruhiger'],
      logos: ['a', 'b', 'c'].map((id) => ({
        id,
        name: `Zeichen ${id}`,
        why: 'Passt.',
        colors: { primary: '#8a5a2b', background: '#ffffff', text: '#1a1a1a' },
        recommended: id === 'a',
      })),
    }),
    ...Object.fromEntries(
      ['a', 'b', 'c'].flatMap((id) => ['', '-small'].map((size) => [`start/logo-round-1-${id}${size}.svg`, LOGO])),
    ),
  });
  assert.equal((await adoptOption(folder, { step: 'logo', round: 1, id: 'a' })).refusal, undefined);
  assert.deepEqual((await startStateOf(folder)).errors, []);
  await useAgent(t, dir, env);
  const { page } = await launchCanvasApp(t, { dir, project });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page.locator('et-select-option').filter({ hasText: one.id }).click();

  return { page, folder, root: page.frameLocator('iframe').first() };
};

const shotDir = process.env['STUDIO_SHOT_DIR'];
const rgbOf = (hex) => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;

const seenIn = (host) =>
  host.evaluate((element) => {
    const styleOf = (selector) => getComputedStyle(element.querySelector(selector));
    const fontOf = (selector) => styleOf(selector).fontFamily.split(',')[0].replaceAll(/["']/gu, '');

    return {
      background: styleOf('main').backgroundColor,
      level: styleOf('.stufe').backgroundColor,
      heading: fontOf('h1'),
      body: fontOf('p'),
    };
  });

const zoomToWhole = async (page, target) => {
  await page.getByRole('button', { name: 'Einpassen' }).click();
  await page.waitForTimeout(500);
  const { x, y, height } = await target.boundingBox();
  await page.mouse.move(x + 1, y + height / 2);
  const percent = async () => parseInt(await page.getByText(/^\d+%$/u).innerText(), 10);
  await page.keyboard.down('Control');
  await waitFor(
    async () => {
      const now = await percent();
      if (now === 100) return true;
      await page.mouse.wheel(0, Math.log(now / 100) / 0.002);
      await page.waitForTimeout(200);

      return false;
    },
    'the canvas at 100 %',
    10_000,
  );
  await page.keyboard.up('Control');
  await page.waitForTimeout(1_000);
};

for (const one of PRODUCTS) {
  test(
    `${one.id}: a message on the start page opens the first round, three pages in three looks`,
    { timeout: 300_000 },
    async (t) => {
      const { page, folder, root } = await studioOf(t, one);
      // The explorer locks „Startseite“ until a page brings a look, so the message goes in over the bridge.
      await page.evaluate(
        (id) => window.studioV3.send({ key: id, productId: id, step: 'startseite', text: 'Zeichne die Startseite.' }),
        one.id,
      );
      await waitFor(async () => existsSync(join(folder, 'pages/start/layouts-round-1/c.json')), 'the round', 60_000);
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      const hostOf = (id) => root.locator(`[data-design-host="r1:${id}:desktop"]`);
      for (const id of 'abc')
        await waitFor(async () => (await hostOf(id).locator('.stufe').count()) === 1, `the page ${id}`, 90_000);
      await page.waitForTimeout(2_000);
      if (shotDir) {
        await mkdir(shotDir, { recursive: true });
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await page.waitForTimeout(1_500);
        await page.screenshot({ path: join(shotDir, `${one.id}-fitted.png`) });
      }
      const seen = [];
      for (const id of 'abc') {
        const { foundations } = JSON.parse(
          await readFile(join(folder, `pages/start/layouts-round-1/${id}.json`), 'utf8'),
        );
        const { colors, typography } = foundations;
        seen.push(await seenIn(hostOf(id)));
        assert.deepEqual(seen.at(-1), {
          background: rgbOf(colors.background),
          level: rgbOf(colors.surface),
          heading: typography.heading.font,
          body: typography.body.font,
        });
      }
      assert.equal(new Set(seen.map(({ body }) => body)).size, 3);
      assert.equal(new Set(seen.map(({ background }) => background)).size, 3);
      if (shotDir)
        for (const id of 'abc') {
          await zoomToWhole(page, hostOf(id).locator('h1'));
          await page.screenshot({ path: join(shotDir, `${one.id}-100-${id}.png`) });
        }
    },
  );
}

test(
  'pages whose surface is the page background all show with the SDK base and cause no repair turn',
  { timeout: 300_000 },
  async (t) => {
    const { page, folder, root } = await studioOf(t, PRODUCTS[1], { FAKE_AGENT_FLAT_LOOKS: '1' });
    await page.evaluate(
      (id) => window.studioV3.send({ key: id, productId: id, step: 'startseite', text: 'Zeichne die Startseite.' }),
      PRODUCTS[1].id,
    );
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    for (const id of 'abc') {
      const host = root.locator(`[data-design-host="r1:${id}:desktop"]`);
      await waitFor(async () => (await host.locator('.stufe').count()) === 1, `the page ${id}`, 120_000);
      const file = join(folder, `pages/start/layouts-round-1/${id}.json`);
      const { colors } = JSON.parse(await readFile(file, 'utf8')).foundations;
      assert.equal(colors.surface, colors.background);
      assert.equal((await seenIn(host)).background, rgbOf(colors.background));
    }
    await page.waitForTimeout(8_000);
    const log = await readFile(join(folder, '../../../../turns.log'), 'utf8');
    const isPlainLook = (turn) =>
      turn.includes('So sieht deine Variante gerendert aus') && !turn.includes('Befunde oben');
    const turns = log
      .trim()
      .split('\n')
      .filter((turn) => !isPlainLook(turn));
    assert.equal(
      turns.length,
      4,
      `one turn for the brief and one per page: ${turns.map((turn) => turn.slice(0, 300)).join('\n')}`,
    );
    assert.equal(await page.getByText('nicht behoben').count(), 0);
  },
);
