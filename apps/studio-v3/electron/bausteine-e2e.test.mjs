import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { PRODUCTS, writeSplitPage } from './fixtures/split-page.mjs';

const openStartPage = async (page) => {
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
};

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
    await openStartPage(page);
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

test(
  'an error a nested Baustein throws after it painted shows on the page frame, with the file name of the Baustein',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio bausteine ä error-'));
    const { project } = await canvasProductOf(dir);
    const product = join(project, '.ethlete', 'design', 'produkt-a');
    const karte = join(product, 'components', 'karte', 'karte.component.ts');
    await writeSplitPage(product, {
      'components/karte/karte.html':
        '<b class="karte" (spaet)="spaeter()" (malen)="kaputt.set(true)">{{ name() }}{{ zeile() }}</b>',
      'components/karte/karte.component.ts': `export class Karte {
  public name = input.required<string>();
  protected readonly kaputt = signal(false);

  protected spaeter() {
    void Promise.resolve().then(() => {
      throw new Error('Karte lädt nicht');
    });
  }

  protected zeile() {
    if (this.kaputt()) throw new Error('Karte malt nicht');

    return '';
  }
}
`,
    });
    const { page } = await launchCanvasApp(t, { dir, project });
    t.after(() => rm(dir, { recursive: true, force: true }));
    await openStartPage(page);
    const canvas = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

      return frame && (await frame.locator('[data-ready] [data-design-host] .karte').count()) === 4 ? frame : null;
    }, 'both frames paint the Bausteine');
    const errors = canvas.locator('[data-design-error]');
    const template = join(dirname(karte), 'karte.html');
    const drawn = `${await readFile(template, 'utf8')}<i class="neu"></i>`;
    await writeFile(template, drawn);
    await waitFor(async () => (await canvas.locator('.neu').count()) === 4, 'the update in place', 15_000);
    const fire = async (type) => {
      await canvas.locator('[data-design-host] .karte').first().dispatchEvent(type);
      await errors.first().waitFor({ timeout: 15_000 });
    };
    await fire('spaet');
    assert.deepEqual(
      new Set(await errors.allTextContents()),
      new Set(['components/karte/karte.component.ts: Karte lädt nicht']),
    );
    await fire('malen');
    await waitFor(
      async () => (await errors.first().textContent()) === 'components/karte/karte.component.ts: Karte malt nicht',
      'the change detection error of the Baustein',
      15_000,
    );
    const source = await readFile(karte, 'utf8');
    await writeFile(
      karte,
      source.replace(
        'protected zeile',
        "public constructor() {\n    throw new Error('Karte startet nicht');\n  }\n\n  protected zeile",
      ),
    );
    await waitFor(
      async () =>
        (await errors.allTextContents()).join() ===
        Array(2).fill('components/karte/karte.component.ts: Karte startet nicht').join(),
      'the creation error of the Baustein on both frames',
      15_000,
    );
    await writeFile(karte, source);
    await waitFor(async () => (await errors.count()) === 0, 'the page paints again', 15_000);
    await writeFile(template, `${drawn}\n<i>{{ $any(name()).verein.ort }}</i>`);
    await waitFor(
      async () => {
        const texts = await errors.allTextContents();

        return (
          texts.length === 2 &&
          texts.every((text) => /^components\/karte\/karte\..*undefined \(reading 'ort'\)/u.test(text))
        );
      },
      'the file name of the Baustein an update in place broke',
      15_000,
    );
    await writeFile(template, drawn);
    await waitFor(async () => (await errors.count()) === 0, 'the page paints once its Baustein is repaired', 15_000);
    await canvas.evaluate(() => {
      const shown = (globalThis.shownErrors = new Set());
      new MutationObserver(() => {
        for (const error of document.querySelectorAll('[data-design-error]')) shown.add(error.textContent);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await writeFile(template, `${drawn}<p>{ offen</p>`);
    await waitFor(
      async () => {
        const texts = await errors.allTextContents();

        return texts.length === 2 && texts.every((text) => /^components\/karte\/karte\.html: .*\{/u.test(text));
      },
      'the parse error of the Baustein on both frames, with the template that has it',
      15_000,
    );
    for (const text of await canvas.evaluate(() => [...globalThis.shownErrors])) {
      assert.match(text, /^components\/karte\/karte\.(?:component\.ts|html): .*\{/u, 'the parse error of the Baustein');
    }
    await writeFile(template, drawn);
    await waitFor(async () => (await errors.count()) === 0, 'the page paints once its Baustein parses', 15_000);
  },
);

for (const { name, files, split } of PRODUCTS) {
  test(
    `the explorer of the split ${name} page lists its Bausteine with their use count`,
    { timeout: 300_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-bausteine-explorer-'));
      const { project } = await canvasProductOf(dir);
      await writeSplitPage(join(project, '.ethlete', 'design', 'produkt-a'), { ...files, ...split });
      const { page } = await launchCanvasApp(t, { dir, project });
      t.after(() => rm(dir, { recursive: true, force: true }));
      await openStartPage(page);
      const tree = page.locator('et-tree').filter({ hasText: 'Startseite' });
      const start = tree.locator('[role="treeitem"]').first();
      await waitFor(async () => (await start.getAttribute('aria-expanded')) !== null, 'the page row can open');
      if ((await start.getAttribute('aria-expanded')) === 'false') await start.locator('et-tree-marker').click();
      const element = { shop: 'Regal', club: 'Kalender' }[name];
      const rows = async () => (await tree.locator('[role="treeitem"]').allInnerTexts()).map((text) => text.trim());
      const listed = async () => {
        const texts = (await rows()).map((text) => text.replace(/\s+/gu, ' '));
        const at = texts.indexOf('Bausteine');

        return at >= 0 && texts.slice(at + 1, at + 3).join('|') === `${element}|Kachel 1×`;
      };
      await waitFor(listed, 'the Baustein rows', 60_000).catch(async (error) => {
        throw new Error(`${error.message}; rows: ${JSON.stringify(await rows())}`);
      });
    },
  );
}
