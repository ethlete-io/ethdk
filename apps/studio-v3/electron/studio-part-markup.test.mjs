import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { designTemplateTransform } from '../design-source-fence.mts';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';
import { designClassOf, designSourceOf, templateImportsOf } from './design-component.mjs';
import { sdkPartHostsOf } from './sdk-part-hosts.mjs';
import { expandStudioParts, partKindsOf } from './studio-part-markup.mjs';

const kindsOf = (parts) => (ref) => parts[ref];
const expand = (html, parts) => expandStudioParts(html, 'page.html', kindsOf(parts));

test('a default-tier content part becomes its SDK host, inputs and style read through the studioPart pipe, its own attributes kept', () => {
  const { html, expanded } = expand(
    '<studio-part ref="anmelden" class="knopf" aria-label="Los">Anmelden</studio-part>',
    {
      anmelden: { kind: 'button' },
    },
  );
  assert.equal(expanded, 1);
  assert.equal(
    html,
    `<button et-button type="button" tabindex="-1" data-part-id="anmelden" [variant]="('anmelden' | studioPart).inputs.variant" [size]="('anmelden' | studioPart).inputs.size" [style]="('anmelden' | studioPart).style"  class="knopf" aria-label="Los">Anmelden</button>`,
  );
});

test('a ref the product does not know expands as the fallback button; a self-closing part gets a close tag', () => {
  assert.match(
    expand('<studio-part ref="neu" />', {}).html,
    /^<button et-button [^>]*data-part-id="neu"[^>]*><\/button>$/u,
  );
});

test('a headless part, a trigger part, a part with a studio-role child and a bound ref stay as written', () => {
  const html = [
    '<studio-part ref="h"><div class="spur">x</div></studio-part>',
    '<studio-part ref="m">Menü<a href="/a">A</a></studio-part>',
    '<studio-part ref="k"><div studio-role="track">x</div></studio-part>',
    '<studio-part [ref]="name">x</studio-part>',
  ].join('');
  const result = expand(html, {
    h: { kind: 'carousel', tier: 'headless' },
    m: { kind: 'menu' },
    k: { kind: 'carousel' },
  });
  assert.deepEqual(result, { html, expanded: 0 });
});

test('a carousel writes one slide template over its children; a part nested in a slide expands in place', () => {
  const { html, expanded } = expand(
    '<studio-part ref="reihe">\n<article>Eins</article>\n<article><studio-part ref="los">Los</studio-part></article>\n</studio-part>',
    { reihe: { kind: 'carousel' }, los: { kind: 'chip' } },
  );
  assert.equal(expanded, 2);
  assert.equal(
    html,
    `<et-carousel data-part-id="reihe" [itemSize]="('reihe' | studioPart).inputs.itemSize" [style]="('reihe' | studioPart).style"><ng-template [etCarouselSlide]="[0, 1]" let-slide>@switch (slide) {\n@case (0) {<article>Eins</article>}\n@case (1) {<article><et-chip data-part-id="los" [style]="('los' | studioPart).style">Los</et-chip></article>}\n}</ng-template></et-carousel>`,
  );
});

test('a wrapped part wraps each non-blank child in its item, labelled by aria-label or position, inner element included', () => {
  assert.equal(
    expand('<studio-part ref="t"><div aria-label="Spiele">A</div> B </studio-part>', {
      t: { kind: 'tabs' },
    }).html.replace(/^<et-tab-group [^>]*>/u, ''),
    '<et-tab label="Spiele"><div aria-label="Spiele">A</div></et-tab> <et-tab label="2">B </et-tab></et-tab-group>',
  );
  assert.equal(
    expand('<studio-part ref="p"><span>Start</span><span>Liga</span></studio-part>', { p: { kind: 'breadcrumb' } })
      .html,
    `<et-breadcrumb data-part-id="p" [style]="('p' | studioPart).style"><ng-template etBreadcrumbItemTemplate><span etBreadcrumbItem><span>Start</span></span></ng-template><ng-template etBreadcrumbItemTemplate><span etBreadcrumbItem><span>Liga</span></span></ng-template></et-breadcrumb>`,
  );
});

test('two writers, one row set: each expanded family carries its row host and needs the same SDK imports as its runtime branch', () => {
  const handled = Object.entries(SDK_PARTS).filter(([, row]) => row.shape !== 'trigger');
  assert.ok(handled.length >= 10);
  for (const [kind, row] of handled) {
    const markup = expand(`<studio-part ref="x"><span>Eins</span><span>Zwei</span></studio-part>`, {
      x: { kind },
    }).html;
    assert.ok(markup.startsWith(`<${row.host} `), `${kind}: ${markup}`);
    const expanded = templateImportsOf(markup, 'page.html');
    const defaultRow = Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'headless'));
    const runtime = templateImportsOf(sdkPartHostsOf({ [kind]: defaultRow }), 'runtime.html');
    assert.deepEqual(expanded.imports, runtime.imports, kind);
    assert.deepEqual(expanded.unknownElements, [], kind);
  }
});

test('the scaffold of an expanded template imports the studioPart pipe; a template without parts stays without it', () => {
  const kindOf = kindsOf({ los: { kind: 'button' } });
  const read = templateImportsOf('<p><studio-part ref="los">Los</studio-part></p>', 'page.html', { kindOf });
  assert.deepEqual(read, { imports: ['BUTTON_IMPORTS'], unknownElements: [], studioParts: true });
  const source = designSourceOf({ ...designClassOf(['p', 'start', 'page']), ...read, source: null });
  assert.match(source, /^import \{ StudioPartPipe \} from 'studio:design';$/mu);
  assert.match(source, /imports: \[BUTTON_IMPORTS, StudioPartPipe\]/u);
  const again = designSourceOf({ ...designClassOf(['p', 'start', 'page']), imports: [], source });
  assert.doesNotMatch(again, /StudioPartPipe/u);
  assert.equal(templateImportsOf('<studio-part ref="los">Los</studio-part>').unknownElements[0], 'studio-part');
});

test('the design template transform expands a free page from its product parts.json, never marking the SDK host', async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'studio-part-markup-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const product = join(project, '.ethlete/design/app');
  await mkdir(join(product, 'pages/start'), { recursive: true });
  await writeFile(join(product, 'parts.json'), JSON.stringify({ parts: { reihe: { kind: 'card' } } }));
  assert.deepEqual(partKindsOf(product)('reihe'), { kind: 'card' });
  const file = join(product, 'pages/start/page.html');
  await writeFile(file, '');
  const html = designTemplateTransform('<section><studio-part ref="reihe">Text</studio-part></section>', file);
  assert.match(html, /^<section data-free-el><et-card data-part-id="reihe" /u);
  assert.doesNotMatch(html, /et-card[^>]*data-free-el/u);
  assert.equal(partKindsOf(join(project, 'missing'))('reihe'), undefined);
});
