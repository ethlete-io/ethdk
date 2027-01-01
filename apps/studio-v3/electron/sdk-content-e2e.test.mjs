import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

const PRODUCTS = {
  tischlerei: {
    button: { icon: 'leaf', text: 'Anfragen', picture: 'tisch', next: 'Aufruf', id: 'aufruf' },
    badge: { icon: 'phone', text: 'Neu im Haus', picture: 'regal', next: 'Hinweis', id: 'hinweis' },
  },
  lagerleitstand: {
    button: { icon: 'search', text: 'Auftrag suchen', picture: 'halle', next: 'Suche', id: 'suche' },
    badge: { icon: 'home', text: 'Tor 4 frei', picture: 'rampe', next: 'Torstand', id: 'torstand' },
  },
};
const pictureOf = () => {
  const png = new PNG({ width: 8, height: 8 });
  for (let at = 0; at < png.data.length; at += 4) png.data.set([204, 102, 0, 255], at);

  return PNG.sync.write(png);
};

const filesOf = async (name) => {
  const root = join(PAGES, name);
  const files = {};
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name).slice(root.length + 1);
    if (entry.isFile() && /^(?:foundations|assets)\//u.test(path))
      files[path] = await readFile(join(root, path), 'utf8');
  }
  const parts = Object.values(PRODUCTS[name]).map(({ icon, text, picture }, at) => {
    const id = `baustein-${at + 1}`;
    files[`assets/images/${picture}.png`] = pictureOf();
    files[`components/${id}/${id}.json`] = JSON.stringify({ name: `Baustein ${at + 1}`, tag: 'span' });
    files[`components/${id}/${id}.html`] =
      `<studio-icon name="${icon}"></studio-icon><b>${text}</b><studio-media kind="image" asset="${picture}" purpose="Bild" aspect="1:1"></studio-media>`;
    files[`components/${id}/${id}.css`] =
      ':host { display: inline-flex; align-items: center; gap: 8px; } studio-media { width: 10px; }';
    files[`components/${id}/${id}.component.ts`] = `export class Baustein${at + 1} {}`;

    return `<span studio-component-${id}></span>`;
  });

  const images = Object.values(PRODUCTS[name]).map(({ picture }) => [picture, { file: `images/${picture}.png` }]);
  files['assets/images.json'] = JSON.stringify({ images: Object.fromEntries(images) });
  return {
    ...files,
    'pages/start/page.html': `<section data-section="probe" data-name="Probe" style="display: grid; gap: 16px; padding: 24px; justify-items: start">
<button et-button type="button">${parts[0]}</button>
<et-badge>${parts[1]}</et-badge>
</section>`,
    'pages/start/page.css': '',
    'pages/start/page.component.ts': 'export class Seite {}',
  };
};

const picturesIn = (canvas, frame) =>
  canvas()
    .locator(`[data-frame-box="${frame}"] studio-media`)
    .evaluateAll((all) =>
      all.map((media) => {
        const image = media.querySelector('img');

        return image?.dataset.imageState === 'real' && image.naturalWidth > 0;
      }),
    );

const heldNames = async (t, names) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-content-agent-'));
  const [bin, gate] = ['bin', 'gate'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_NAMES: JSON.stringify({ names, same: [] }),
    FAKE_AGENT_NAMES_GATE: gate,
    STUDIO_V3_RECORD: '',
  });
  t.after(async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });

  return () => writeFile(gate, '');
};

const cellsIn = (canvas) =>
  canvas().evaluate(() =>
    [...document.querySelectorAll('et-design-component-site[data-frame-id^="drawing-"]')].map((site) => ({
      error: site.querySelector('[data-design-error]')?.textContent ?? null,
      cells: [
        ...site.querySelectorAll('[data-drawing] td > :not([data-use-cell-title]), [data-drawing] [data-use]'),
      ].map((cell) => ({
        text: cell.querySelector('b')?.textContent ?? cell.textContent.trim(),
        hasIcon: !!cell.querySelector('studio-icon[style*="url("]'),
        hasPicture: [...cell.querySelectorAll('img[data-image-state="real"]')].some((image) => image.naturalWidth > 0),
      })),
    })),
  );

for (const [name, product] of Object.entries(PRODUCTS))
  test(`${name}: an SDK component shows the content of its Baustein in its drawings, also after the names`, async (t) => {
    const names = Object.fromEntries(
      Object.values(product).map(({ next }, at) => [`components/baustein-${at + 1}`, next]),
    );
    const answer = await heldNames(t, names);
    const app = await openProduct(t, await filesOf(name));
    const { page, canvas, pick, output } = app;
    const shows = async (stage) => {
      const seen = {};
      const expected = {};
      for (const [row, { text }] of Object.entries({ Button: product.button, Badge: product.badge })) {
        await pick(row);
        const full = JSON.stringify([{ text, hasIcon: true, hasPicture: true }]);
        const kindsOf = async () => {
          const sites = await cellsIn(canvas).catch(() => []);

          return {
            errors: sites.map(({ error }) => error).filter(Boolean),
            kinds: [...new Set(sites.flatMap(({ cells }) => cells.map((cell) => JSON.stringify(cell))))],
            count: sites.flatMap(({ cells }) => cells).length,
          };
        };
        let last = '';
        const drawn = await waitFor(
          async () => {
            await page.waitForTimeout(1000);
            const now = await kindsOf();
            const isStill = JSON.stringify(now) === last;
            last = JSON.stringify(now);

            const other = row === 'Button' ? product.badge.text : product.button.text;

            return isStill && now.count > 0 && !now.kinds.join().includes(other) && now;
          },
          `${stage}: the drawings of ${row}`,
          60_000,
        );
        if (shotDir) await page.screenshot({ path: join(shotDir, `${name}-${row}-${stage}.png`) });
        seen[row] = { errors: drawn.errors, kinds: `[${drawn.kinds.join()}]` };
        expected[row] = { errors: [], kinds: full };
      }
      assert.deepEqual(seen, expected, `${stage}: every drawing holds text, icon and picture`);
    };

    await app.shot(`${name}-page-split`);
    await waitFor(async () => (await picturesIn(canvas, 'page:desktop')).join() === 'true,true', 'the page pictures');
    await shows('split');
    await answer();
    await waitFor(() => /names of produkt-a after \d+ ms: named/u.test(output()), 'the names are written');
    assert.deepEqual(
      (await readdir(join(app.product, 'components'))).sort(),
      [product.button.id, product.badge.id].sort(),
    );
    await shows('named');
  });
