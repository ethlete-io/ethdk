import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { designTemplateTransform } from '../design-source-fence.mts';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';
import { designClassOf, designSourceOf, templateImportsOf } from './design-component.mjs';
import { headlessRoleErrorsOf, freeTreeOf, partChildErrorsOf } from '../src/app/free-section.ts';
import { headlessOf } from '../src/app/sdk-parts.ts';
import { headlessHostOf, sdkPartHostsOf, sdkPartRolesOf } from './sdk-part-hosts.mjs';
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

test('a headless part without its roles, a part with a studio-role child and a bound ref stay as written', () => {
  const html = [
    '<studio-part ref="h"><div class="spur">x</div></studio-part>',
    '<studio-part ref="k"><div studio-role="track">x</div></studio-part>',
    '<studio-part [ref]="name">x</studio-part>',
  ].join('');
  const result = expand(html, {
    h: { kind: 'carousel', tier: 'headless' },
    k: { kind: 'carousel' },
  });
  assert.deepEqual(result, { html, expanded: 0, studioImports: [] });
});

test('a menu becomes its trigger anatomy: label in the button, each link in the surface panel, the frame box as its container', () => {
  const { html, expanded, studioImports } = expand(
    '<studio-part ref="mehr" class="mehr">Mehr <a href="/spiele" class="l">Spiele</a><ul><li><a href="/tabelle">Tabelle</a></li></ul></studio-part>',
    { mehr: { kind: 'menu' } },
  );
  assert.equal(expanded, 1);
  assert.equal(
    html,
    `<div etMenu #studioMenuHost0 [container]="(studioMenuHost0 | studioFrameBox)" data-part-id="mehr" [style]="('mehr' | studioPart).style"  class="mehr"><button etMenuTrigger et-button type="button" tabindex="-1">Mehr </button><ng-template etMenuSurface><et-menu><a et-menu-item (click)="$event.preventDefault()" href="/spiele" class="l">Spiele</a><a et-menu-item (click)="$event.preventDefault()" href="/tabelle">Tabelle</a></et-menu></ng-template></div>`,
  );
  assert.deepEqual(studioImports, ['StudioFrameBoxPipe', 'StudioPartPipe']);
});

test('a navigation sheet opens its surface through the sheet trigger; two trigger parts in one template get their own template refs', () => {
  const { html, expanded, studioImports } = expand(
    '<studio-part ref="navi" data-only="phone">Menü<ul><li><a href="/start">Start</a></li></ul></studio-part><studio-part ref="navi">Mehr<a href="/kader" variant="filled">Kader</a></studio-part>',
    { navi: { kind: 'navigation-sheet' } },
  );
  assert.equal(expanded, 2);
  assert.equal(
    html,
    `<div data-part-id="navi" [style]="('navi' | studioPart).style"  data-only="phone"><button [etSheetTrigger]="studioSurface0" et-button type="button" tabindex="-1">Menü</button><ng-template #studioSurface0><et-overlay-main><et-overlay-body><nav class="flex flex-col items-stretch gap-1 p-4"><a et-button variant="transparent" (click)="$event.preventDefault()" href="/start">Start</a></nav></et-overlay-body></et-overlay-main></ng-template></div>` +
      `<div data-part-id="navi" [style]="('navi' | studioPart).style"><button [etSheetTrigger]="studioSurface1" et-button type="button" tabindex="-1">Mehr</button><ng-template #studioSurface1><et-overlay-main><et-overlay-body><nav class="flex flex-col items-stretch gap-1 p-4"><a et-button (click)="$event.preventDefault()" href="/kader" variant="filled">Kader</a></nav></et-overlay-body></et-overlay-main></ng-template></div>`,
  );
  assert.deepEqual(studioImports, ['SheetTriggerDirective', 'StudioPartPipe']);
});

test('a trigger part never takes a template ref name the template already declares', () => {
  const { html } = expand(
    '<ng-template #studioSurface0>Other</ng-template><ng-template #studioSurface1 let-studioSurface2>x</ng-template><studio-part ref="navi">Menü<a href="/a">A</a></studio-part>',
    { navi: { kind: 'navigation-sheet' } },
  );
  assert.match(html, /<button \[etSheetTrigger\]="studioSurface3" [^>]*>Menü<\/button><ng-template #studioSurface3>/u);
  assert.equal(html.match(/#studioSurface0\b/gu)?.length, 1);
});

test('a trigger part nested in a slide expands in place', () => {
  const { html, expanded } = expand(
    '<studio-part ref="reihe"><studio-part ref="mehr">Mehr<a href="/a">A</a></studio-part></studio-part>',
    { reihe: { kind: 'carousel' }, mehr: { kind: 'menu' } },
  );
  assert.equal(expanded, 2);
  assert.match(
    html,
    /<ng-template \[etCarouselSlide\]="\[0\]" let-slide>@switch \(slide\) \{@case \(0\) \{<div etMenu [^]*<\/div>\}\}<\/ng-template><\/et-carousel>$/u,
  );
});

test('a trigger part without a link or with studio markup inside stays as written, and the old part-child error names the missing link', () => {
  const parts = { m: { kind: 'menu' }, n: { kind: 'navigation-sheet' } };
  for (const markup of [
    '<studio-part ref="m">Mehr</studio-part>',
    '<studio-part ref="n"><studio-media kind="video" label="V"></studio-media>Menü<a href="/a">A</a></studio-part>',
    '<studio-part ref="n">Menü<studio-repeat count="2"><a href="/a">A</a></studio-repeat></studio-part>',
    '<studio-part ref="m">Mehr<a href="/a" studio-role="track">A</a></studio-part>',
    '<studio-part ref="m">Mehr<a href="/a">{{ x }}</a></studio-part>',
  ]) {
    assert.deepEqual(expand(markup, parts), { html: markup, expanded: 0, studioImports: [] }, markup);
  }
  assert.match(
    partChildErrorsOf(freeTreeOf('<studio-part ref="m">Mehr</studio-part>'), (ref) => parts[ref]?.kind).join('\n'),
    /Teil "m": menu öffnet seine Links, braucht also mindestens einen Link/u,
  );
});

test('a trigger part keeps a studio-repeat over its links: every link inside gets the item markup, the repeat stays for the row expansion', () => {
  const { html, expanded } = expand(
    '<studio-part ref="mehr">Mehr<studio-repeat set="seiten"><a href="/x"><studio-field name="titel" /></a></studio-repeat></studio-part>',
    { mehr: { kind: 'menu' } },
  );
  assert.equal(expanded, 1);
  assert.match(
    html,
    /<ng-template etMenuSurface><et-menu><studio-repeat set="seiten"><a et-menu-item \(click\)="\$event.preventDefault\(\)" href="\/x"><studio-field name="titel" \/><\/a><\/studio-repeat><\/et-menu><\/ng-template>/u,
  );
});

test('an icon and a logo in a trigger label stay as written inside its button', () => {
  const { html, expanded } = expand(
    '<studio-part ref="n"><studio-icon name="menu" class="i"></studio-icon><studio-logo></studio-logo>Menü<a href="/a">A</a></studio-part>',
    { n: { kind: 'navigation-sheet' } },
  );
  assert.equal(expanded, 1);
  assert.match(
    html,
    /<button \[etSheetTrigger\]="studioSurface0" et-button type="button" tabindex="-1"><studio-icon name="menu" class="i"><\/studio-icon><studio-logo><\/studio-logo>Menü<\/button>/u,
  );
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

test('two writers, one row set: each trigger family carries its row anatomy and needs the same SDK imports as its runtime branch, no runtime helper left', () => {
  const triggers = Object.entries(SDK_PARTS).filter(([, row]) => row.shape === 'trigger');
  assert.ok(triggers.length >= 2);
  for (const [kind, row] of triggers) {
    const {
      html: markup,
      expanded: count,
      studioImports,
    } = expand(`<studio-part ref="x">Mehr<ul><li><a href="/a">A</a></li></ul></studio-part>`, { x: { kind } });
    assert.equal(count, 1, kind);
    assert.ok(markup.startsWith('<div '), `${kind}: ${markup}`);
    assert.doesNotMatch(markup, /\b[A-Z][A-Z_]+\(/u, kind);
    for (const name of row.trigger.panel) assert.ok(markup.includes(`<${name}>`), `${kind}: ${name}`);
    const expanded = templateImportsOf(markup, 'page.html');
    const runtime = templateImportsOf(sdkPartHostsOf({ [kind]: row }), 'runtime.html');
    assert.deepEqual(expanded.imports, runtime.imports, kind);
    assert.deepEqual(expanded.unknownElements, [], kind);
    assert.ok(studioImports.includes('StudioPartPipe'), kind);
  }
});

test('two writers, one row set: a headless part with every role needs the same SDK imports as its runtime headless branch', () => {
  const headlessRows = Object.entries(SDK_PARTS).filter(([, row]) => row.headless);
  assert.ok(headlessRows.length >= 1);
  for (const [kind, row] of headlessRows) {
    const roles = Object.keys(row.headless.roles)
      .map((name) => `<div studio-role="${name}"><span>Eins</span><span>Zwei</span></div>`)
      .join('');
    const { html: markup, expanded: count } = expand(`<studio-part ref="x">${roles}</studio-part>`, {
      x: { kind, tier: 'headless' },
    });
    assert.equal(count, 1, kind);
    assert.ok(markup.startsWith(`<${row.headless.host.tag} ${row.headless.host.directive} `), `${kind}: ${markup}`);
    assert.doesNotMatch(markup, /studio-role/u, kind);
    const expanded = templateImportsOf(markup, 'page.html');
    const runtime = templateImportsOf(headlessHostOf(kind, row) + sdkPartRolesOf({ [kind]: row }), 'runtime.html');
    assert.deepEqual(expanded.imports, runtime.imports, kind);
    assert.ok(
      row.headless.imports.every((name) => expanded.imports.includes(name)),
      kind,
    );
    assert.deepEqual(expanded.unknownElements, [], kind);
  }
});

test('a headless part becomes its host directive; each studio-role element its role directive, track items wrapped, inputs through the pipe', () => {
  const { html, expanded } = expand(
    '<studio-part ref="h" class="reihe"><div studio-role="track" class="spur"><article>Eins</article> <article>Zwei</article></div><p><span studio-role="previous" class="zurueck">Zurück</span></p></studio-part>',
    { h: { kind: 'carousel', tier: 'headless' } },
  );
  assert.equal(expanded, 1);
  assert.equal(
    html,
    `<div etCarousel data-part-id="h" data-part-tier="headless" [style]="('h' | studioPart).style"  class="reihe"><et-scrollable etScrollableSnap etScrollableDrag renderMasks="false" scrollMode="element" [itemSize]="('h' | studioPart).inputs.itemSize"  class="spur"><div etCarouselItem><article>Eins</article></div> <div etCarouselItem><article>Zwei</article></div></et-scrollable><p><button etCarouselPrevious  class="zurueck">Zurück</button></p></div>`,
  );
});

test('a headless part whose roles break its row stays as written, and its role errors name the same fault', () => {
  const parts = { h: { kind: 'carousel', tier: 'headless' } };
  const partOf = (ref) =>
    parts[ref] ? { kind: parts[ref].kind, headless: headlessOf(parts[ref].kind, parts[ref].tier) } : undefined;
  for (const [markup, fault] of [
    ['<studio-part ref="h"><div studio-role="spur">x</div></studio-part>', /studio-role "spur" gibt es nicht/u],
    [
      '<studio-part ref="h"><p><div studio-role="track">x</div></p></studio-part>',
      /studio-role "track" steht direkt im <studio-part>/u,
    ],
    [
      '<studio-part ref="h"><div studio-role="next">x</div></studio-part>',
      /studio-role "track" steht genau einmal im Teil, nicht 0/u,
    ],
    ['<studio-part ref="h"><div studio-role="track">a</div><div studio-role="track">b</div></studio-part>', /nicht 2/u],
  ]) {
    assert.deepEqual(expand(markup, parts), { html: markup, expanded: 0, studioImports: [] }, markup);
    assert.match(headlessRoleErrorsOf(freeTreeOf(markup), partOf).join('\n'), fault, markup);
  }
});

test('the scaffold of an expanded template imports the studioPart pipe; a template without parts stays without it', () => {
  const kindOf = kindsOf({ los: { kind: 'button' } });
  const read = templateImportsOf('<p><studio-part ref="los">Los</studio-part></p>', 'page.html', { kindOf });
  assert.deepEqual(read, { imports: ['BUTTON_IMPORTS'], unknownElements: [], studioImports: ['StudioPartPipe'] });
  const source = designSourceOf({ ...designClassOf(['p', 'start', 'page']), ...read, source: null });
  assert.match(source, /^import \{ StudioPartPipe \} from 'studio:design';$/mu);
  assert.match(source, /imports: \[BUTTON_IMPORTS, StudioPartPipe\]/u);
  const again = designSourceOf({ ...designClassOf(['p', 'start', 'page']), imports: [], source });
  assert.doesNotMatch(again, /StudioPartPipe/u);
  assert.equal(templateImportsOf('<studio-part ref="los">Los</studio-part>').unknownElements[0], 'studio-part');
});

test('the scaffold of a trigger part imports its studio helpers and keeps a hand studio:design import across rewrites', () => {
  const kindOf = kindsOf({ navi: { kind: 'navigation-sheet' } });
  const read = templateImportsOf('<studio-part ref="navi">Menü<a href="/a">A</a></studio-part>', 'page.html', {
    kindOf,
  });
  assert.deepEqual(read.studioImports, ['SheetTriggerDirective', 'StudioPartPipe']);
  const names = designClassOf(['p', 'start', 'page']);
  const hand = `import { injectStudioData } from 'studio:design';\n\nexport class ${names.className} {\n  data = injectStudioData();\n}\n`;
  const source = designSourceOf({ ...names, ...read, source: hand });
  assert.match(source, /^import \{ SheetTriggerDirective, StudioPartPipe \} from 'studio:design';$/mu);
  assert.match(source, /^import \{ injectStudioData \} from 'studio:design';$/mu);
  assert.match(
    source,
    /imports: \[BUTTON_IMPORTS, OVERLAY_CONTENT_IMPORTS, [A-Z_, ]*SheetTriggerDirective, StudioPartPipe\]/u,
  );
  const again = designSourceOf({ ...names, imports: [], source });
  assert.doesNotMatch(again, /SheetTriggerDirective|StudioPartPipe/u);
  assert.match(again, /^import \{ injectStudioData \} from 'studio:design';$/mu);
});

test('an icon and a logo are studio design elements: never unknown, their components in the scaffold import, also inside a trigger part', () => {
  const read = templateImportsOf(
    '<header><studio-logo class="l"></studio-logo><studio-icon name="home"></studio-icon></header>',
    'page.html',
  );
  assert.deepEqual(read, {
    imports: [],
    unknownElements: [],
    studioImports: ['StudioIconComponent', 'StudioLogoComponent'],
  });
  const source = designSourceOf({ ...designClassOf(['p', 'start', 'page']), ...read, source: null });
  assert.match(source, /^import \{ StudioIconComponent, StudioLogoComponent \} from 'studio:design';$/mu);
  const trigger = templateImportsOf(
    '<studio-part ref="navi"><studio-icon name="menu"></studio-icon>Menü<a href="/a">A</a></studio-part>',
    'page.html',
    { kindOf: kindsOf({ navi: { kind: 'navigation-sheet' } }) },
  );
  assert.deepEqual(trigger.unknownElements, []);
  assert.deepEqual(trigger.studioImports, ['SheetTriggerDirective', 'StudioPartPipe', 'StudioIconComponent']);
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
