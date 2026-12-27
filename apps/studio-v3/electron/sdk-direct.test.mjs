import { CssSelector } from '@angular/compiler';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { designTemplateTransform } from '../design-source-fence.mts';
import { designSourceOf, templateImportsOf } from './design-component.mjs';
import { designRefusalsOf } from './design-refusals.mjs';
import { sdkClasses, sdkHostOf } from './sdk-hosts.mjs';

const CAROUSEL = `<section data-section="regal"><et-carousel itemSize="third"><ng-template [etCarouselSlide]="neueWare()" let-one><et-card variant="filled">{{ one.titel }}</et-card></ng-template></et-carousel>@for (one of neueWare(); track $index) {<et-card>{{ one.titel }}</et-card>}</section>`;

const refusalsOf = (html) => designRefusalsOf(html, 'page.html');

test('every public SDK selector gets an import from the template', () => {
  const missing = sdkClasses().filter(({ selector }) =>
    CssSelector.parse(selector).some(({ element, attrs }) => {
      const names = attrs.filter((_, index) => index % 2 === 0);
      const html = `<${[element ?? 'div', ...names].join(' ')}>${element === 'input' ? '' : `</${element ?? 'div'}>`}`;

      return templateImportsOf(html).imports.length === 0;
    }),
  );

  assert.deepEqual(
    missing.map(({ name, selector }) => `${name} ${selector}`),
    [],
  );
  assert.deepEqual(templateImportsOf('<ol etProgressSteps><li etProgressStep></li></ol>').imports, [
    'ProgressStepDirective',
    'ProgressStepsDirective',
  ]);
  assert.deepEqual(templateImportsOf(CAROUSEL).imports, ['CARD_IMPORTS', 'CAROUSEL_IMPORTS']);
});

test('no SDK selector pulls in the import group of an unrelated component', () => {
  const lib = fileURLToPath(new URL('../../../libs/components/src/lib', import.meta.url));
  /** @type {Map<string, string>} */
  const folderOf = new Map();
  for (const path of readdirSync(lib, { recursive: true, encoding: 'utf8' })) {
    if (!path.endsWith('.ts') || path.endsWith('.spec.ts')) continue;
    for (const [, name = ''] of readFileSync(join(lib, path), 'utf8').matchAll(/^export (?:const|class) (\w+)/gmu)) {
      folderOf.set(name, `${dirname(path)}/`);
    }
  }
  const isRelated = (group, host) => {
    const [ofGroup = '', ofHost = ''] = [folderOf.get(group), folderOf.get(host)];

    return ofHost.startsWith(ofGroup) || ofGroup.startsWith(ofHost);
  };
  const unrelated = sdkClasses().flatMap(({ name, selector }) =>
    CssSelector.parse(selector).flatMap(({ element, attrs }) => {
      const names = attrs.filter((_, index) => index % 2 === 0);
      const tag = element ?? 'div';
      const html = `<${[tag, ...names].join(' ')}>${tag === 'input' ? '' : `</${tag}>`}`;

      return templateImportsOf(html)
        .imports.filter((group) => !isRelated(group, name))
        .map((group) => `${html} (${name}): ${group}`);
    }),
  );

  assert.deepEqual(unrelated, []);
  assert.deepEqual(
    templateImportsOf(
      '<et-tab-group><et-tab label="Eins">1</et-tab></et-tab-group><div etMenu><button et-button etMenuTrigger>Mehr</button><ng-template etMenuSurface><et-menu><button et-menu-item>Los</button></et-menu></ng-template></div><et-form-field><et-label>Name</et-label><et-input /></et-form-field>',
    ).imports,
    ['BUTTON_IMPORTS', 'FORM_FIELD_IMPORTS', 'INPUT_IMPORTS', 'MENU_IMPORTS', 'TAB_IMPORTS'],
  );
});

test('an attribute directive of the SDK core is known and imported from its own package, an invented one is refused', () => {
  const html =
    '<div etProvideSurface="card"><p [etProvideColor]="ton" (etClickOutside)="zu()">Neu</p><button et-button>Los</button></div>';
  assert.deepEqual(refusalsOf(html), []);
  assert.match(refusalsOf('<p etProvideColour="accent">Neu</p>')[0], /im SDK nicht, meinst du "etProvideColor"/u);
  assert.match(refusalsOf('<p etGlowEffect>Neu</p>')[0], /"etGlowEffect" gibt es im SDK nicht/u);

  const parts = { className: 'Seite', selector: 'app-seite', files: { html: 'page.html', css: 'page.css' } };
  const { imports } = templateImportsOf(html);
  const first = designSourceOf({ ...parts, imports });
  assert.match(
    first,
    /import \{ ClickOutsideDirective, ProvideColorDirective, ProvideSurfaceDirective \} from '@ethlete\/core';/u,
  );
  assert.match(first, /import \{ BUTTON_IMPORTS \} from '@ethlete\/components';/u);
  assert.equal(designSourceOf({ ...parts, imports, source: first }), first);
});

test('a wrong SDK tag, directive or input is refused with the name it means', () => {
  assert.deepEqual(refusalsOf(CAROUSEL), []);
  assert.deepEqual(
    refusalsOf(
      '<et-form-field><et-label>Name</et-label><et-input [(value)]="name" /></et-form-field><button et-button type="button" size="sm" [disabled]="busy" [attr.aria-label]="x" (click)="go()">Los</button><et-tab-group class="reiter" id="r" fit="fill"><et-tab label="Eins">1</et-tab></et-tab-group>',
    ),
    [],
  );
  assert.match(refusalsOf('<et-carousell></et-carousell>')[0], /meinst du <et-carousel>\?/u);
  assert.match(refusalsOf('<et-carousel [itemsize]="x"></et-carousel>')[0], /"itemsize" nicht, meinst du "itemSize"/u);
  assert.match(refusalsOf('<et-card varient="filled">x</et-card>')[0], /"varient" nicht, meinst du "variant"/u);
  assert.match(refusalsOf('<et-card [glow]="true">x</et-card>')[0], /"glow" nicht; es gibt .*variant/u);
  assert.match(
    refusalsOf('<et-carousel><ng-template etCarouselSlid>x</ng-template></et-carousel>')[0],
    /meinst du "etCarouselSlide"/u,
  );
  assert.deepEqual(
    refusalsOf(
      '<et-carousel>@for (one of kurse(); track $index) {<ng-template etCarouselSlide>x</ng-template>}</et-carousel>',
    ),
    [
      '<ng-template etCarouselSlide>: das Template bekommt die ganze Liste und steht in keinem @for: <ng-template [etCarouselSlide]="liste()" let-one>',
    ],
  );
});

test('a value an SDK input does not take is refused with the ones it takes, free text and bound names are not', () => {
  assert.deepEqual(refusalsOf('<et-card variant="fancy">x</et-card>'), [
    '<et-card variant="fancy">: "fancy" gibt es für "variant" nicht, erlaubt sind filled, elevated, outlined',
  ]);
  assert.match(
    refusalsOf(`<button et-button [size]="'huge'">x</button>`)[0],
    /"huge" gibt es für "size" nicht, erlaubt/u,
  );
  assert.match(refusalsOf('<et-carousel itemSize="zwei"></et-carousel>')[0], /erlaubt sind auto, same, half/u);
  assert.deepEqual(
    refusalsOf(
      '<button et-button type="submit" [variant]="art()" [size]="{ base: groß }">x</button><et-bar-chart categoryLabelSpacing="40" /><div etMenu offset="8"></div><p title="fancy">x</p>',
    ),
    [],
  );
});

test('the canvas marks SDK hosts and rows at compile time, the file stays as written', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sdk-direct-'));
  try {
    const product = join(root, '.ethlete/design/laden');
    const file = join(product, 'pages/start/page.html');
    await mkdir(join(product, 'pages/start'), { recursive: true });
    await mkdir(join(product, 'data'));
    await writeFile(join(product, 'data/neue-ware.json'), '{"name":"Ware","fields":{"titel":"Titel"},"rows":[]}');
    await writeFile(file, CAROUSEL);
    const markup = designTemplateTransform(CAROUSEL, file);

    assert.match(
      markup,
      /<et-carousel data-studio-at="pages\/start\/page\.html:\d+" data-studio-text="[0-9a-f]+" data-part-id="" data-sdk="et-carousel" itemSize="third">/u,
    );
    assert.match(markup, /<et-card(?=[^>]* data-sdk="et-card")(?=[^>]* data-set="neue-ware")/u);
    assert.equal(await readFile(file, 'utf8'), CAROUSEL);
    assert.equal(sdkHostOf({ name: 'p', attributes: [], inputs: [], outputs: [] }), null);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
