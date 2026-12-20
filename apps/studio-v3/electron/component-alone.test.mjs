import assert from 'node:assert/strict';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { extractElements } from './extract.mjs';
import { startStateOf } from './product-state.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8/.ethlete/design/tomflix', import.meta.url));
const scripted = fileURLToPath(new URL('./fixtures/b1979-components', import.meta.url));

test('test-8 split into Bausteine: each component carries the html that shows its first use alone, inside its context', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-component-alone-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(fixture, dir, { recursive: true });
  await cp(join(dir, 'pages/start/layouts-round-2/stoebern.html'), join(dir, 'pages/start/page.html'));
  await cp(join(dir, 'pages/start/layouts-round-2/stoebern.css'), join(dir, 'pages/start/page.css'));
  await writeFile(join(dir, 'pages/start/page.json'), '{\n  "free": true\n}\n');
  const lift = () => ({
    send: async (text) => {
      if (text.startsWith('Studio zerlegt')) await cp(scripted, join(dir, 'pages/start/extract'), { recursive: true });
    },
    stop: () => undefined,
  });
  const look = async () => ['desktop', 'phone'].map((device) => ({ device, same: true }));
  const result = await extractElements(dir, { look, lift });
  assert.equal(result.state, 'extracted', result.reason);

  const { page } = await startStateOf(dir);
  const byId = new Map(page.components.map((component) => [component.id, component]));
  assert.equal(byId.size, 8);
  assert.ok(page.components.every((component) => typeof component.alone === 'string'));

  const poster = JSDOM.fragment(byId.get('poster').alone);
  assert.equal(poster.querySelectorAll('li').length, 1);
  assert.ok(poster.querySelector('[data-section="reihe-krimi"] .tf-reihe--poster li a img'), byId.get('poster').alone);
  assert.doesNotMatch(byId.get('poster').alone, /data-studio-use-/u);

  const card = JSDOM.fragment(byId.get('weiterschauen-karte').alone);
  assert.equal(card.querySelectorAll('.tf-weiter__karte').length, 1);
  assert.ok(card.querySelector('[data-section="weiterschauen"] .tf-weiter__karte'));
  assert.equal(card.querySelectorAll('h2').length, 0, 'no sibling of the card or its ancestors comes along');
});
