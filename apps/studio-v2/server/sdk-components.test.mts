import { ICONS_PART } from '../src/app/foundations.mts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withIconFoundation } from './icon-foundation.mts';
import {
  sdkComponentEntryOf,
  sdkComponentIdOf,
  sdkComponentModuleOf,
  sdkComponentViewsReading,
  withSdkComponents,
} from './sdk-components.mts';
import type { PartSummary } from './sketch-store.mts';
import { partSource, sdkProject } from './sdk-use.fixture.mts';

const look = { themes: ['/theme.ts'], scale: {} };

const TOOLTIP_DIRECTIVE = `
class TooltipDirective {
	static ɵdir = i0.ɵɵngDeclareDirective({ minVersion: "17.0.0", version: "21.0.0", type: TooltipDirective, isStandalone: true, selector: "[etTooltip]" });
}
i0.ɵɵngDeclareClassMetadata({ type: TooltipDirective });
`;

const BADGE_COMPONENT = `
class BadgeComponent {
	static ɵcmp = i0.ɵɵngDeclareComponent({ minVersion: "17.0.0", version: "21.0.0", type: BadgeComponent, isStandalone: true, selector: "[et-badge]", template: "<ng-content />" });
}
i0.ɵɵngDeclareClassMetadata({ type: BadgeComponent });
`;

const KOPFLEISTE = partSource(
  ['ButtonComponent', 'TooltipDirective', 'SelectComponent'],
  '<header><button et-button etTooltip="Suche" (click)="search()">{{ "Suchen" }}</button><et-select /></header>',
);

const onSdk = (designRoot: string, base: string | null = '@ethlete/components') =>
  writeFileSync(join(designRoot, 'config.json'), JSON.stringify({ products: { shop: base ? { base } : {} } }));

const project = (parts: Record<string, string>) => {
  const created = sdkProject(parts);
  appendFileSync(
    join(
      created.designRoot,
      '..',
      '..',
      'node_modules',
      '@ethlete',
      'components',
      'fesm2022',
      'ethlete-components.mjs',
    ),
    TOOLTIP_DIRECTIVE + BADGE_COMPONENT,
  );

  return created;
};

const inheritedOf = (designRoot: string) =>
  withSdkComponents([], { designRoot, product: 'shop', look }).map(({ part, inherited, sdk }) => ({
    part,
    inherited,
    users: sdk?.users,
  }));

// Tom (11.12.): a merged part that uses et-button lists components/button as inherited; directives get no entry.
test('a merged part using SDK components lists each component once as inherited, directives left out', () => {
  const { designRoot, remove } = project({ 'elements/kopfleiste': KOPFLEISTE });

  try {
    onSdk(designRoot);
    assert.deepEqual(inheritedOf(designRoot), [
      { part: 'components/button', inherited: true, users: ['elements/kopfleiste'] },
      { part: 'components/select', inherited: true, users: ['elements/kopfleiste'] },
    ]);
  } finally {
    remove();
  }
});

test('a theme foundation using et-button in its example lists no component', () => {
  const { designRoot, remove } = project({
    'foundations/colors': partSource(
      ['ButtonComponent'],
      '<button et-button>Probe</button>',
      'export const themes = [];',
    ),
  });

  try {
    onSdk(designRoot);
    assert.deepEqual(inheritedOf(designRoot), []);
  } finally {
    remove();
  }
});

test('a product without the SDK base inherits neither components nor icons', () => {
  const { designRoot, remove } = project({ 'elements/kopfleiste': KOPFLEISTE });

  try {
    onSdk(designRoot, null);
    assert.deepEqual(inheritedOf(designRoot), []);
    assert.equal(
      withIconFoundation([], { designRoot, product: 'shop', look }).some(({ part }) => part === ICONS_PART),
      false,
    );
  } finally {
    remove();
  }
});

test('a component the product merged itself under that name is not listed again', () => {
  const { designRoot, remove } = project({ 'elements/kopfleiste': KOPFLEISTE });

  try {
    onSdk(designRoot);
    const [button] = withSdkComponents([], { designRoot, product: 'shop', look });
    assert.ok(button);
    const parts = withSdkComponents([{ ...button, inherited: false }], { designRoot, product: 'shop', look });

    assert.deepEqual(
      parts.map(({ part }) => part),
      ['components/button', 'components/select'],
    );
  } finally {
    remove();
  }
});

test("the view module renders the first user's markup with the real SDK classes", () => {
  const { designRoot, remove } = project({ 'elements/kopfleiste': KOPFLEISTE });

  try {
    onSdk(designRoot);
    const entry = sdkComponentEntryOf(designRoot, 'shop', 'button');
    const id = sdkComponentIdOf(designRoot, `/@fs${entry}?t=1`);
    const source = sdkComponentModuleOf(designRoot, id ?? '') ?? '';

    assert.equal(id, '\0studio-sdk:shop/components/button?lang.ts');
    assert.equal(sdkComponentIdOf(designRoot, join(designRoot, 'shop', 'components', 'button.ts')), null);
    assert.match(
      source,
      /import \{ ButtonComponent, SelectComponent, TooltipDirective \} from '@ethlete\/components';/u,
    );
    assert.match(source, /template: `<button et-button etTooltip="Suche">Suchen<\/button>`/u);
    assert.equal(sdkComponentModuleOf(designRoot, '\0studio-sdk:shop/components/tooltip?lang.ts'), null);
  } finally {
    remove();
  }
});

test('an inherited component view drops the colour and variant its user pinned, so each theme cell shows the theme', () => {
  const { designRoot, remove } = project({
    'elements/kopfleiste': partSource(
      ['ButtonComponent'],
      '<a et-button href="/" size="xs" variant="transparent" color="surface">Start</a>',
    ),
  });

  try {
    onSdk(designRoot);
    const source = sdkComponentModuleOf(designRoot, '\0studio-sdk:shop/components/button?lang.ts') ?? '';

    assert.match(source, /template: `<a et-button href="\/" size="xs">Start<\/a>`/u);
  } finally {
    remove();
  }
});

test('an inherited component view takes a self-closing usage as it is', () => {
  const { designRoot, remove } = project({
    'elements/kopfleiste': partSource(
      ['SelectComponent', 'ButtonComponent'],
      '<header><et-select placeholder="Suchen" /><a et-button>Los</a></header>',
    ),
  });

  try {
    onSdk(designRoot);
    const source = sdkComponentModuleOf(designRoot, '\0studio-sdk:shop/components/select?lang.ts') ?? '';

    assert.match(source, /template: `<et-select placeholder="Suchen" \/>`/u);
  } finally {
    remove();
  }
});

test("a merged part's change reaches its product's SDK component views, a sketch's change does not", () => {
  const designRoot = '/p/.ethlete/design';
  const views = sdkComponentViewsReading(designRoot, `${designRoot}/shop/components/kopfleiste/direction.component.ts`);
  const view = sdkComponentIdOf(designRoot, sdkComponentEntryOf(designRoot, 'shop', 'button'));

  assert.equal(views?.folder, `${designRoot}/shop/.studio-sdk/components`);
  assert.ok(view && views?.owns(view));
  assert.equal(
    views?.owns(sdkComponentIdOf(designRoot, sdkComponentEntryOf(designRoot, 'other', 'button')) ?? ''),
    false,
  );
  assert.ok(sdkComponentViewsReading(designRoot, `${designRoot}/shop/merged.json`));
  assert.equal(sdkComponentViewsReading(designRoot, `${designRoot}/shop/sketches/x/a/direction.component.ts`), null);
  assert.equal(sdkComponentViewsReading(designRoot, `${designRoot}/config.json`), null);
});

test('a foundations rule on an SDK class in @layer components is listed as a deviation on the foundations and component parts', () => {
  const { designRoot, remove } = project({
    'elements/kopfleiste': KOPFLEISTE,
    'elements/plakette': partSource(['BadgeComponent'], '<span et-badge>neu</span>'),
    'foundations/spacing':
      "import { Component } from '@angular/core';\n@Component({ selector: 'shop-space', template: ``, styles: `:host { --et-space: 4px; }` })\nexport default class Part {}\n",
    'foundations/typography':
      "import { Component } from '@angular/core';\n@Component({ selector: 'shop-type', template: ``, styles: `:host { --et-font-family: Inter; } @layer components { .et-button { text-transform: uppercase; } }` })\nexport default class Part {}\n",
  });

  try {
    onSdk(designRoot);
    const parts = withSdkComponents(
      [{ part: 'foundations/typography' }, { part: 'foundations/spacing' }] as PartSummary[],
      {
        designRoot,
        product: 'shop',
        look,
      },
    );
    const expected = [
      {
        kind: 'rule',
        className: 'et-button',
        selector: '.et-button',
        properties: ['text-transform'],
        part: 'foundations/typography',
        file: '.ethlete/design/shop/foundations/typography/direction.component.ts',
      },
    ];

    const deviationsOf = (name: string) => parts.find(({ part }) => part === name)?.deviations;

    assert.deepEqual(deviationsOf('foundations/typography'), expected);
    assert.deepEqual(deviationsOf('components/button'), expected);
    assert.equal(deviationsOf('foundations/spacing'), undefined);
    assert.equal(deviationsOf('components/badge'), undefined);
  } finally {
    remove();
  }
});
