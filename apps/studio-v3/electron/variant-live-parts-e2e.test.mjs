import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { launchCanvasApp, studioDirOf, waitFor } from './fixtures/canvas-app.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';

const FIXTURES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_SHOT_DIR'];
const ROUND = 'pages/start/layouts-round-2';

for (const name of ['tischlerei', 'lagerleitstand']) {
  test(`${name}: the parts a page variant places stand in it with text and height`, { timeout: 240_000 }, async (t) => {
    const dir = await studioDirOf(t, 'studio-variant-parts-');
    const project = join(dir, 'project');
    const folder = join(project, '.ethlete/design', name);
    await cp(join(FIXTURES, name), folder, { recursive: true });
    await writeFiles(folder, { 'product.json': JSON.stringify({ name }) });
    await adoptOption(folder, { step: 'startseite', round: 1, id: 'seite' });
    const html = await readFile(join(folder, 'pages/start/page.html'), 'utf8');
    const ids = [...html.matchAll(/\sstudio-element-([\w-]+)/gu)].map(([, id]) => id);
    assert.ok(ids.length > 2);
    await writeFiles(
      folder,
      Object.assign(
        {},
        ...['a', 'b'].map((id) => ({
          [`${ROUND}/${id}.json`]: JSON.stringify({ name: `Entwurf ${id}`, why: 'Weil.', recommended: id === 'a' }),
          [`${ROUND}/${id}.html`]: html,
        })),
      ),
    );
    const { page } = await launchCanvasApp(t, { dir, project });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page.locator('et-select-option').filter({ hasText: name }).click();
    const canvas = page.frameLocator('iframe').first();
    const variant = `[data-frame-box] [data-ready] studio-design-${name}-start-layouts-round-2-a`;
    const host = canvas.locator(variant).first();
    await host.waitFor({ state: 'attached', timeout: 90_000 });
    // Ordering: Studio still splits the parts of a project it just opened and draws the frame anew for each. A frame
    // found in one call and read in the next can be gone in between, and a removed one has no height.
    const seen = () =>
      canvas.locator('body').evaluate(
        (body, { variant, ids }) => {
          const element = body.querySelector(variant);

          return ids.map((id) => {
            const part = element?.querySelector(`[studio-element-${id}]`);

            return [id, !!part?.textContent.trim() && part.offsetHeight > 10];
          });
        },
        { variant, ids },
      );
    const whole = ids.map((id) => [id, true]);
    await waitFor(async () => JSON.stringify(await seen()) === JSON.stringify(whole)).catch(() => null);
    if (shotDir) {
      await page.screenshot({ path: join(shotDir, `${name}-canvas.png`) });
      await host.screenshot({ path: join(shotDir, `${name}-variant.png`), timeout: 20_000 }).catch(() => null);
    }
    assert.deepEqual(await seen(), whole);
  });
}
