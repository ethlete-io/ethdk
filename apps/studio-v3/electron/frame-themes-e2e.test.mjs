import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { canvasProductOf, launchCanvasApp, openCanvas } from './fixtures/canvas-app.mjs';

const HOST = '[data-design-host="r1:variante-a:desktop"]';

const PROBE = `<div class="probe" style="color: var(--et-tone-fill); background: var(--et-tone-fill-rest)">
  <i class="akzent et-color--accent" style="color: var(--et-tone-fill)">x</i>
</div>`;

const styleOf = (locator, names) =>
  locator.evaluate((element, wanted) => {
    const style = getComputedStyle(element);

    return Object.fromEntries(wanted.map((name) => [name, style.getPropertyValue(name).trim()]));
  }, names);

test(
  "a product on the SDK draws with its own themes: tone, accent, colour scheme, none of Studio's",
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-frame-themes-'));
    const { project, roundDir } = await canvasProductOf(dir);
    const html = join(roundDir, 'variante-a.html');
    await writeFile(html, `${await readFile(html, 'utf8')}\n${PROBE}`);
    const { page } = await launchCanvasApp(t, { dir, project });
    t.after(() => rm(dir, { recursive: true, force: true }));
    const root = await openCanvas(page);
    const probe = await styleOf(root.locator(`${HOST} .probe`), ['color', 'background-color', 'color-scheme']);
    const pageText = await styleOf(root.locator(HOST), ['--et-surface-type', '--accent']);
    const accent = await styleOf(root.locator(`${HOST} .akzent`), ['color']);
    assert.equal(probe.color, probe['background-color'], 'the live tone is the product primary');
    assert.notEqual(probe.color, 'rgb(37, 174, 167)');
    assert.equal(probe['color-scheme'], pageText['--et-surface-type']);
    assert.match(pageText['--accent'], /^#[\da-f]{6}$/iu);
    const rgb = [1, 3, 5].map((at) => parseInt(pageText['--accent'].slice(at, at + 2), 16));
    assert.equal(accent.color, `rgb(${rgb.join(', ')})`);
  },
);
