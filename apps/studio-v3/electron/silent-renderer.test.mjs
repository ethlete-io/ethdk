import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startStateOf } from './product-state.mjs';
import { roundFindingsOf } from './round-check.mjs';
import { turnCheckOf, checkTrackerOf } from './turn-check.mjs';

const fixture = fileURLToPath(new URL('./fixtures/tomflix-free-round/', import.meta.url));
const SPACED_FIELD = '<studio-repeat set="s"><studio-field name="titel"> </studio-field></studio-repeat>';

const BROKEN = {
  'a template Angular cannot parse': {
    change: ({ html }) =>
      writeFileSync(html, readFileSync(html, 'utf8') + '\n<div data-section="x"><p>{offen</p></div>\n'),
    error: /^Die Vorlage ist fehlerhaft/u,
    reason: /\{/u,
  },
  'a studio element left after the refusals': {
    change: ({ html }) =>
      writeFileSync(html, readFileSync(html, 'utf8') + `\n<section data-section="x">${SPACED_FIELD}</section>\n`),
    sets: { s: { name: 'S', fields: { titel: 'Titel' }, rows: [{ titel: 'Eins' }] } },
    error: /^Studio kann ein Element .* nicht zeichnen/u,
    reason: /studio-field.*studio-part/u,
  },
  'a component file that cannot be scaffolded': {
    change: ({ source, dir }) => {
      writeFileSync(join(dir, 'outside.ts'), 'export class X {}\n');
      rmSync(source, { force: true });
      symlinkSync(join(dir, 'outside.ts'), source);
    },
    error: /^Studio kann diese Seite nicht aufbauen/u,
    reason: /Symlink/u,
  },
};

const productOf = (t, { sets = {} } = {}) => {
  const folder = mkdtempSync(join(tmpdir(), 'studio-silent-renderer-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  mkdirSync(join(folder, 'data'));
  for (const [id, set] of Object.entries(sets)) writeFileSync(join(folder, 'data', `${id}.json`), JSON.stringify(set));
  const start = join(folder, 'pages', 'start');
  mkdirSync(start, { recursive: true });

  return { folder, start };
};

const assertNamed = (component, { error, reason }) => {
  assert.ok(component, 'no silent old renderer');
  assert.match(component.error, error);
  assert.doesNotMatch(component.error, /\n|\/|\.ts|\.html/u);
  assert.match(component.refusals.join('\n'), reason);
};

for (const [name, broken] of Object.entries(BROKEN)) {
  test(`start page variant: ${name} shows its error and the round check tells the agent`, async (t) => {
    const { folder, start } = productOf(t, broken);
    const round = join(start, 'layouts-round-1');
    cpSync(fixture, round, { recursive: true });
    broken.change({ html: join(round, 'pille.html'), source: join(round, 'pille.component.ts'), dir: round });

    const state = await startStateOf(folder);
    const variant = state.layoutRounds[0]?.variants.find(({ id }) => id === 'pille');
    assert.ok(variant, state.errors.join('\n'));
    assertNamed(variant.page.component, broken);
    const texts = roundFindingsOf({ state })
      .map(({ text }) => text)
      .join('\n');
    assert.match(texts, /pille\.html, Variante/u);
    assert.match(texts, broken.reason);
  });

  test(`picked page: ${name} shows its error and the agent gets the reason`, async (t) => {
    const { folder, start } = productOf(t, broken);
    writeFileSync(join(start, 'page.json'), JSON.stringify({ free: true }));
    cpSync(join(fixture, 'pille.html'), join(start, 'page.html'));
    cpSync(join(fixture, 'pille.css'), join(start, 'page.css'));
    broken.change({ html: join(start, 'page.html'), source: join(start, 'page.component.ts'), dir: start });

    const state = await startStateOf(folder);
    assert.ok(state.page, state.errors.join('\n'));
    assertNamed(state.page.component, broken);
    const { message } = turnCheckOf({
      tracker: checkTrackerOf(),
      userTurn: 1,
      questionErrors: [],
      refusals: state.errors,
      quietRefusals: state.quietErrors,
      findings: [],
    });
    assert.match(message, /pages\/start\/page\.html ist ungültig/u);
    assert.match(message, broken.reason);
  });
}

test('a file a running agent has not written yet waits: no error frame', async (t) => {
  for (const missing of ['pille.html', 'pille.css']) {
    const { folder, start } = productOf(t);
    const round = join(start, 'layouts-round-1');
    cpSync(fixture, round, { recursive: true });
    rmSync(join(round, missing));
    const state = await startStateOf(folder);
    assert.equal(
      state.layoutRounds[0].variants.some(({ id }) => id === 'pille'),
      false,
    );
    assert.equal(state.page, null);
  }

  const { folder, start } = productOf(t);
  writeFileSync(join(start, 'page.json'), JSON.stringify({ free: true }));
  const state = await startStateOf(folder);
  assert.equal(state.page?.component, undefined);
  assert.equal(state.page?.free?.html ?? null, null);
});
