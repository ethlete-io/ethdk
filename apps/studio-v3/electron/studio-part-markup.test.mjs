import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseTemplate } from '@angular/compiler';
import { designTemplateTransform } from '../design-source-fence.mts';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';
import { designClassOf, designSourceOf, freeDesignFilesOf, templateImportsOf } from './design-component.mjs';
import { partChildErrorsOf } from '../src/app/free-section.ts';
import { freePageTreeOf } from './page.mjs';
import { expandStudioMedia } from './studio-media-markup.mjs';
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
    partChildErrorsOf(freePageTreeOf('<studio-part ref="m">Mehr</studio-part>'), (ref) => parts[ref]?.kind).join('\n'),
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
    /<ng-template etMenuSurface><et-menu><studio-repeat studio-rows="contents" set="seiten"><a et-menu-item \(click\)="\$event.preventDefault\(\)" href="\/x"><studio-field name="titel" \/><\/a><\/studio-repeat><\/et-menu><\/ng-template>/u,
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
    /<button \[etSheetTrigger\]="studioSurface0" et-button type="button" tabindex="-1"><studio-icon \[partIcon\]="\('n' \| studioPart\)\.icon" name="menu" class="i"><\/studio-icon><studio-logo><\/studio-logo>Menü<\/button>/u,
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

const SDK_IMPORTS_OF_KIND = {
  button: ['BUTTON_IMPORTS'],
  card: ['CARD_IMPORTS'],
  scrollable: ['SCROLLABLE_DRAG_IMPORTS', 'SCROLLABLE_IMPORTS', 'SCROLLABLE_NAVIGATION_IMPORTS'],
  carousel: ['CAROUSEL_IMPORTS'],
  tabs: ['TAB_IMPORTS'],
  accordion: ['ACCORDION_IMPORTS'],
  chip: ['CHIP_IMPORTS'],
  badge: ['BADGE_IMPORTS'],
  avatar: ['AVATAR_IMPORTS'],
  divider: ['DIVIDER_IMPORTS'],
  breadcrumb: ['BREADCRUMB_IMPORTS'],
  pagination: ['PAGINATION_IMPORTS'],
  menu: ['BUTTON_IMPORTS', 'MENU_IMPORTS', 'SCHEDULER_EDIT_SURFACE_IMPORTS'],
  'navigation-sheet': ['BUTTON_IMPORTS', 'OVERLAY_CONTENT_IMPORTS', 'SCHEDULER_EDIT_SURFACE_IMPORTS'],
};

test('each expanded family carries its row host and needs the SDK imports of its kind', () => {
  const handled = Object.entries(SDK_PARTS).filter(([, row]) => row.shape !== 'trigger');
  assert.ok(handled.length >= 10);
  for (const [kind, row] of handled) {
    const markup = expand(`<studio-part ref="x"><span>Eins</span><span>Zwei</span></studio-part>`, {
      x: { kind },
    }).html;
    assert.ok(markup.startsWith(`<${row.host} `), `${kind}: ${markup}`);
    const expanded = templateImportsOf(markup, 'page.html');
    assert.deepEqual(expanded.imports, SDK_IMPORTS_OF_KIND[kind], kind);
    assert.deepEqual(expanded.unknownElements, [], kind);
  }
});

test('each trigger family carries its row anatomy and needs the SDK imports of its kind, no runtime helper left', () => {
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
    assert.deepEqual(expanded.imports, SDK_IMPORTS_OF_KIND[kind], kind);
    assert.deepEqual(expanded.unknownElements, [], kind);
    assert.ok(studioImports.includes('StudioPartPipe'), kind);
  }
});

const SDK_IMPORTS_OF_HEADLESS_KIND = {
  carousel: ['CAROUSEL_IMPORTS', 'SCROLLABLE_DRAG_IMPORTS', 'SCROLLABLE_IMPORTS', 'SCROLLABLE_NAVIGATION_IMPORTS'],
};

test('a headless part with every role needs the SDK imports of its headless kind', () => {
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
    assert.deepEqual(expanded.imports, SDK_IMPORTS_OF_HEADLESS_KIND[kind], kind);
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

test('a headless part whose roles break its row stays as written', () => {
  const parts = { h: { kind: 'carousel', tier: 'headless' } };
  for (const markup of [
    '<studio-part ref="h"><div studio-role="spur">x</div></studio-part>',
    '<studio-part ref="h"><p><div studio-role="track">x</div></p></studio-part>',
    '<studio-part ref="h"><div studio-role="next">x</div></studio-part>',
    '<studio-part ref="h"><div studio-role="track">a</div><div studio-role="track">b</div></studio-part>',
  ]) {
    assert.deepEqual(expand(markup, parts), { html: markup, expanded: 0, studioImports: [] }, markup);
  }
});

test('the scaffold of an expanded template imports the studioPart pipe; a template without parts stays without it', () => {
  const kindOf = kindsOf({ los: { kind: 'button' } });
  const read = templateImportsOf('<p><studio-part ref="los">Los</studio-part></p>', 'page.html', { kindOf });
  assert.deepEqual(read, { imports: ['BUTTON_IMPORTS'], unknownElements: [], studioImports: ['StudioPartPipe'] });
  const source = designSourceOf({
    files: freeDesignFilesOf('page'),
    ...designClassOf(['p', 'start', 'page']),
    ...read,
    source: null,
  });
  assert.match(source, /^import \{ StudioPartPipe \} from 'studio:design';$/mu);
  assert.match(source, /imports: \[BUTTON_IMPORTS, StudioPartPipe\]/u);
  const again = designSourceOf({
    files: freeDesignFilesOf('page'),
    ...designClassOf(['p', 'start', 'page']),
    imports: [],
    source,
  });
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
  const source = designSourceOf({ files: freeDesignFilesOf('page'), ...names, ...read, source: hand });
  assert.match(source, /^import \{ SheetTriggerDirective, StudioPartPipe \} from 'studio:design';$/mu);
  assert.match(source, /^import \{ injectStudioData \} from 'studio:design';$/mu);
  assert.match(
    source,
    /imports: \[BUTTON_IMPORTS, OVERLAY_CONTENT_IMPORTS, [A-Z_, ]*SheetTriggerDirective, StudioPartPipe\]/u,
  );
  const again = designSourceOf({ files: freeDesignFilesOf('page'), ...names, imports: [], source });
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
  const source = designSourceOf({
    files: freeDesignFilesOf('page'),
    ...designClassOf(['p', 'start', 'page']),
    ...read,
    source: null,
  });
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

const rowsMarkupOf = (html, parts) => {
  const expanded = expandStudioMedia(expand(html, parts).html, 'page.html').html;
  const { errors } = parseTemplate(expanded, 'page.html', { preserveWhitespaces: false });
  assert.equal(errors, null, expanded);

  return expanded.replace(/^<et-[^>]*>|<\/et-[a-z-]+>$/gu, '');
};
const ROW_LOOP = "@for (studioRow of ('serien' | studioRows); track $index) {";

test('the rows of a repeat are the direct items of a scrollable part, by and data-only move onto them', () => {
  const parts = { titelreihe: { kind: 'scrollable' }, los: { kind: 'chip' } };
  assert.equal(
    rowsMarkupOf(
      '<studio-part ref="titelreihe" class="reihe__band"><studio-repeat set="serien"><article class="poster"><studio-field name="titel"></studio-field></article></studio-repeat></studio-part>',
      parts,
    ),
    `${ROW_LOOP}<article class="poster">{{ studioRow.titel }}</article>}`,
  );
  assert.match(
    rowsMarkupOf(
      '<studio-part ref="titelreihe"><studio-repeat set="serien" by="titel" data-only="phone"><studio-part ref="los">Los</studio-part><studio-media kind="image" field="poster" purpose="Poster" aspect="2:3"></studio-media></studio-repeat></studio-part>',
      parts,
    ),
    /\{<et-chip \[attr\.data-row\]="studioRow\.titel" data-only="phone" [^]*<studio-media \[attr\.data-row\]="studioRow\.titel" data-only="phone" /u,
  );
});

test('each row of a repeat in a carousel is one slide, next to hand-written slides', () => {
  assert.equal(
    rowsMarkupOf(
      '<studio-part ref="reihe"><b>Eins</b><studio-repeat set="serien" by="titel"><i>A</i><u>B</u></studio-repeat><b>Ende</b></studio-part>',
      { reihe: { kind: 'carousel' } },
    ),
    `<ng-template [etCarouselSlide]="[0, ...('serien' | studioRows), ...('serien' | studioRows), 1]" let-slide="index">@if (slide === 0) {<b>Eins</b>}${ROW_LOOP}@if (slide === 1 + $index * 2) {<i [attr.data-row]="studioRow.titel">A</i>}@if (slide === 2 + $index * 2) {<u [attr.data-row]="studioRow.titel">B</u>}}@if (slide === 1 + ('serien' | studioRows).length * 2) {<b>Ende</b>}</ng-template>`,
  );
  assert.match(
    expandStudioMedia(
      expand(
        '<studio-part ref="h"><div studio-role="track"><studio-repeat set="serien"><i>A</i></studio-repeat></div></studio-part>',
        { h: { kind: 'carousel', tier: 'headless' } },
      ).html,
      'page.html',
    ).html,
    /<et-scrollable [^>]*>@for [^{]*\{<div etCarouselItem><i>A<\/i><\/div>\}<\/et-scrollable>/u,
  );
});

test('each row of a repeat in tabs and breadcrumb is one item, labelled by its position', () => {
  assert.equal(
    rowsMarkupOf(
      '<studio-part ref="t"><p>Eins</p><studio-repeat set="serien" by="titel"><p>A</p></studio-repeat></studio-part>',
      { t: { kind: 'tabs' } },
    ),
    `<et-tab label="1"><p>Eins</p></et-tab>${ROW_LOOP}<et-tab [attr.data-row]="studioRow.titel" [label]="'' + (1 + $index + 1)"><p>A</p></et-tab>}`,
  );
  assert.equal(
    rowsMarkupOf('<studio-part ref="p"><studio-repeat set="serien" by="titel"><a>A</a></studio-repeat></studio-part>', {
      p: { kind: 'breadcrumb' },
    }),
    `${ROW_LOOP}<ng-template etBreadcrumbItemTemplate><span [attr.data-row]="studioRow.titel" etBreadcrumbItem><a>A</a></span></ng-template>}`,
  );
});

test('a row field named in the label of a repeat titles its tabs and accordion items, an aria-label of the child stays first', () => {
  const titled = (kind, child) =>
    rowsMarkupOf(
      `<studio-part ref="t"><studio-repeat set="serien" label="titel">${child}</studio-repeat></studio-part>`,
      { t: { kind } },
    );

  assert.equal(
    titled('tabs', '<p>A</p>'),
    `${ROW_LOOP}<et-tab [label]="studioRow.titel || '' + (0 + $index + 1)"><p>A</p></et-tab>}`,
  );
  assert.match(titled('accordion', '<p>A</p>'), /<et-accordion \[label\]="studioRow\.titel \|\| /u);
  assert.match(titled('tabs', '<p aria-label="Fest">A</p>'), /<et-tab label="Fest">/u);
});

test('a repeat in a card or a menu adds no box between part and rows; one with its own class or outside a part keeps its box', () => {
  const card = { k: { kind: 'card' } };
  assert.equal(
    rowsMarkupOf('<studio-part ref="k"><studio-repeat set="serien"><p>A</p></studio-repeat></studio-part>', card),
    `${ROW_LOOP}<p>A</p>}`,
  );
  const box = `<div class="raster" data-set="serien" [attr.data-set-rows]="('serien' | studioRows).length">${ROW_LOOP}<p>A</p>}</div>`;
  const classed = '<studio-repeat set="serien" class="raster"><p>A</p></studio-repeat>';
  assert.equal(rowsMarkupOf(`<studio-part ref="k">${classed}</studio-part>`, card), box);
  assert.equal(rowsMarkupOf(classed, {}), box);
  const menu = expand(
    '<studio-part ref="m">Mehr<studio-repeat set="serien" by="titel"><a href="/x">A</a></studio-repeat></studio-part>',
    { m: { kind: 'menu' } },
  ).html;
  assert.match(
    expandStudioMedia(menu, 'page.html').html,
    /<et-menu>@for [^{]*\{<a \[attr\.data-row\]="studioRow\.titel" et-menu-item [^>]*>A<\/a>\}<\/et-menu>/u,
  );
});
