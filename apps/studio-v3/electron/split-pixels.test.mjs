import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { splitPixelsOf } from './fixtures/split-pixels.mjs';

const HTML = `<header data-section="top" class="top"><h1>Shop</h1></header>
<main class="main"><section data-section="list" data-name="List" class="list"><p class="cell" [attr.aria-current]="'page'">One</p><p class="cell">Two</p></section></main>`;
const CSS = `.top { padding: 24px; background: rgb(20, 60, 120); } .main { display: grid; gap: 12px; } .list { padding: 8px 24px; }
.main .cell { padding: 12px; border: 1px solid currentColor; } .cell[aria-current='page'] { background: rgb(120, 20, 60); }`;

test(
  'a split page looks the same as the whole page, and a rule missing in one section shows as a difference',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-split-pixels-test-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const html = join(dir, 'page.html');
    await writeFile(html, HTML);
    await writeFile(html.replace(/html$/u, 'css'), CSS);
    const design = join(checkedInCase, '.ethlete', 'design');
    const [name] = (await readdir(design, { withFileTypes: true })).filter((entry) => entry.isDirectory());
    const product = join(design, name.name);
    const change = (files, { id }) => {
      if (id === 'whole') return files;
      const path = 'elements/list/list.css';
      const text = files[path].replace(/[^{}]*\[aria-current[^{}]*\{[^{}]*\}/u, '');
      assert.notEqual(text, files[path]);

      return { ...files, [path]: text };
    };
    const rows = [];
    for await (const row of splitPixelsOf(
      ['whole', 'dropped'].map((id) => ({ id, html, product })),
      { change },
    ))
      rows.push(row);
    const pixels = rows.map(({ devices, error }) => error ?? [devices.desktop.pixels, devices.phone.pixels]);
    t.diagnostic(JSON.stringify(pixels));
    assert.deepEqual(pixels[0], [0, 0]);
    assert.ok(pixels[1].every((count) => count > 1000));
  },
);
