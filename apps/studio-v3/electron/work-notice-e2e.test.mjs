import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { CASES, studioOf } from './fixtures/further-studio.mjs';
import { inMain } from './fixtures/in-main.mjs';

const launcher = fileURLToPath(new URL('./fixtures/notice-studio.mjs', import.meta.url));

test('a click on the notice of finished work selects its chat', async (t) => {
  const inspect = await freePort();
  const { page, say } = await studioOf(t, CASES[0], {
    launcher,
    args: [`--inspect=${inspect}`],
    prepare: async (product) => {
      const other = join(dirname(product), 'produkt-b');
      await cp(product, other, { recursive: true });
      await writeFile(join(other, 'product.json'), JSON.stringify({ name: 'Produkt B' }));
    },
  });
  const select = page.locator('et-select').first();
  const shows = (name) => waitFor(async () => (await select.innerText()).includes(name), `${name} is selected`, 20_000);
  await say('Was fehlt noch?');
  await waitFor(
    () =>
      inMain(inspect, `if (!globalThis.notices.length) throw new Error('no notice')`).then(
        () => true,
        () => false,
      ),
    'the notice of the finished work',
    60_000,
  );
  await inMain(
    inspect,
    `{ const [{ title, silent }] = globalThis.notices; if (title !== 'Produkt A' || !silent) throw new Error(title); }`,
  );

  await select.click();
  await page.locator('et-select-option').filter({ hasText: 'Produkt B' }).first().click();
  await shows('Produkt B');
  assert.equal(await page.getByText('Was fehlt noch?').count(), 0);
  await inMain(inspect, `globalThis.notices.at(-1).emit('click')`);
  await shows('Produkt A');
  await page.getByText('Was fehlt noch?').first().waitFor({ timeout: 20_000 });
});
