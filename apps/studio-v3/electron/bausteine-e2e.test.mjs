import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';

test(
  'a split page paints its nested Bausteine on desktop and phone; a Baustein html, css, ts or new-import edit shows live without a reload',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-bausteine-e2e-'));
    const { project } = await canvasProductOf(dir);
    const product = join(project, '.ethlete', 'design', 'produkt-a');
    await writeSplitPage(product);
    const { page } = await launchCanvasApp(t, { dir, project });
    t.after(() => rm(dir, { recursive: true, force: true }));
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /Produkt A/u })
      .first()
      .click();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const shown = async () => {
      const canvas = page.frames().find((frame) => frame.url().includes('canvas.html'));

      return canvas.locator('[data-design-host]').evaluateAll((hosts) =>
        hosts.map((host) => {
          const card = host.querySelector('.karte');

          return `${host.querySelector('.titel')?.textContent}|${[...host.querySelectorAll('li')].map((li) => li.textContent.trim())}|${card && getComputedStyle(card).color}|${host.querySelectorAll('li et-icon, li button[et-button]').length}`;
        }),
      );
    };
    let last = [];
    const expectShown = (expected) =>
      waitFor(
        async () => {
          last = await shown();

          return last.length === 2 && last.every((text) => text === expected);
        },
        expected,
        45_000,
      ).catch((error) => {
        throw new Error(`${error.message}; shown: ${JSON.stringify(last)}`);
      });
    await expectShown('Neu|Eins,Zwei|rgb(200, 0, 0)|0');
    let reloads = 0;
    page.on('framenavigated', () => (reloads += 1));
    const edit = async (file, from, to) => {
      const path = join(product, 'components', 'karte', file);
      const text = await readFile(path, 'utf8');
      assert.ok(text.includes(from));
      await writeFile(path, text.replace(from, to));
    };
    await edit('karte.html', '{{ name() }}', '{{ name() }}!');
    await expectShown('Neu|Eins!,Zwei!|rgb(200, 0, 0)|0');
    await edit('karte.css', '200, 0, 0', '0, 0, 200');
    await expectShown('Neu|Eins!,Zwei!|rgb(0, 0, 200)|0');
    await edit('karte.component.ts', 'public name', "protected readonly zusatz = 'x'; public name");
    await edit('karte.html', '!', '{{ zusatz }}');
    await expectShown('Neu|Einsx,Zweix|rgb(0, 0, 200)|0');
    await edit('karte.html', '</b>', '</b><button et-button></button>');
    await expectShown('Neu|Einsx,Zweix|rgb(0, 0, 200)|2');
    assert.equal(reloads, 0);
  },
);
