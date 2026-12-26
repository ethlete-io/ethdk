import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CASES, pageTurnOf, studioOf } from './fixtures/further-studio.mjs';

for (const one of CASES)
  test(`${one.id}: "Seiten" loses the page nobody picked when its wish is met, and undo brings it back`, async (t) => {
    const [left] = one.pages;
    const studio = await studioOf(t, one);
    const { files } = pageTurnOf(left);
    const { 'start/brief.json': met, ...round } = files;
    await studio.script([{ said: 'Das geht jetzt hier', say: 'Gut.', files: { 'start/brief.json': met } }]);
    await studio.shows('r1:seite:desktop', '');
    await studio.take('r1:seite');
    const undo = studio.page.locator('[data-canvas-header]').getByRole('button', { name: 'Rückgängig', exact: true });
    await waitFor(() => undo.isEnabled(), 'the start page is picked', 60_000);
    for (const [path, text] of Object.entries(round)) {
      const file = join(studio.product, path);
      await mkdir(dirname(file), { recursive: true });
      const meets = { meets: [left.wish] };
      await writeFile(file, path.endsWith('.json') ? JSON.stringify({ ...JSON.parse(text), ...meets }) : text);
    }
    await waitFor(async () => (await studio.row(left.name).count()) === 1, 'the page nobody picked', 60_000);
    await studio.row(left.name).click();
    await studio.shows('r1:a:desktop', '');
    await studio.shot('1-before');
    await studio.say('Das geht jetzt hier');
    await waitFor(async () => (await studio.row(left.name).count()) === 0, 'the page is gone', 60_000);
    await studio.shows('page:desktop', '');
    await studio.shot('2-after');
    await waitFor(() => undo.isEnabled(), 'undo is ready', 60_000);
    await undo.click();
    await waitFor(async () => (await studio.row(left.name).count()) === 1, 'the page is back', 60_000);
    await studio.shows('r1:a:desktop', '');
    await studio.shot('3-undone');
    assert.deepEqual(JSON.parse(await studio.read('start/brief.json')).wishes[0], { text: left.wish, met: false });
  });
