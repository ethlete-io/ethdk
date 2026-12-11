import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { axisChoicesOf, THEME_AXIS, type ThemeUse } from '../src/app/axis-rows.mts';
import { placedThemesOf, scopedThemeUseOf, themeUseOf } from './theme-use.mts';

const fixture = (name: string) =>
  readFileSync(
    new URL(`./__fixtures__/saitenatelier-theme-use/${name}.direction.component.ts.txt`, import.meta.url),
    'utf8',
  );

const themes = {
  surfaceThemes: [
    { name: 'paper', type: 'light', elevation: 0, isDefault: true },
    { name: 'card', type: 'light', elevation: 1 },
    { name: 'raised', type: 'light', elevation: 2 },
  ],
  colorThemes: [
    { name: 'brand', isDefault: true },
    { name: 'success', type: 'success' },
    { name: 'warning', type: 'warning' },
    { name: 'error', type: 'error' },
  ],
};

const themeLabelsOf = (use: ThemeUse) =>
  axisChoicesOf(null, themes, [], [], use)
    .find(({ key }) => key === THEME_AXIS)
    ?.values.map(({ label }) => label) ?? null;

const REVIEW_CARD = `import { Component } from '@angular/core';

@Component({
  selector: 'et-saitenatelier-review-card',
  template: \`<article class="review"><p>Sehr gute Arbeit.</p></article>\`,
  styles: \`.review { background: var(--et-surface-background-solid); }\`,
})
export class ReviewCard {}

@Component({ selector: 'et-saitenatelier-review-card-board', template: '<et-saitenatelier-review-card />', imports: [ReviewCard] })
export default class DirectionComponent {}
`;

const REVIEWS_PAGE = `import { Component } from '@angular/core';
import { ProvideSurfaceDirective } from '@ethlete/core';
import { SiteHeader } from '@design/components/site-header';
import { ReviewCard } from '@design/components/review-card';

@Component({
  selector: 'et-saitenatelier-bewertungen-board',
  template: \`
    <et-saitenatelier-site-header current="keine" />
    <section class="reviews" etProvideSurface="raised">
      @for (review of reviews; track $index) {
        <et-saitenatelier-review-card />
      }
    </section>
  \`,
  imports: [ProvideSurfaceDirective, SiteHeader, ReviewCard],
})
export default class DirectionComponent {
  protected reviews = [1, 2, 3];
}
`;

const ACTION_BUTTON = `import { Component, input } from '@angular/core';
import { ButtonComponent } from '@ethlete/components';

@Component({
  selector: 'et-saitenatelier-action',
  template: \`<a et-button variant="filled" [color]="color()" href="#">{{ label() }}</a>\`,
  imports: [ButtonComponent],
})
export class Action {
  readonly label = input('Termin anfragen');
  readonly color = input<'brand' | 'error'>('brand');
}

export const switches = { color: ['brand', 'error'] } as const;

@Component({ selector: 'et-saitenatelier-action-board', template: '<et-saitenatelier-action [color]="color()" />', imports: [Action] })
export default class DirectionComponent {
  readonly color = input<'brand' | 'error'>('brand');
}
`;

const saitenatelier = (t: TestContext, parts: Record<string, string>) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'theme-use-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  for (const [part, source] of Object.entries(parts)) {
    mkdirSync(join(designRoot, 'saitenatelier', part), { recursive: true });
    writeFileSync(join(designRoot, 'saitenatelier', part, 'direction.component.ts'), source);
  }
  writeFileSync(
    join(designRoot, 'saitenatelier', 'merged.json'),
    JSON.stringify(Object.fromEntries(Object.keys(parts).map((part) => [part, { variant: 'a' }]))),
  );

  return placedThemesOf(designRoot, 'saitenatelier');
};

test('site-header, placed by its pages on the page surface only, has no theme switch', (t) => {
  const placedOf = saitenatelier(t, {
    'components/site-header': fixture('site-header'),
    'pages/home': fixture('home'),
    'pages/preise': fixture('preise'),
  });

  assert.equal(themeLabelsOf(themeUseOf(placedOf('components/site-header'), fixture('site-header'))), null);
});

test('a card a user puts on raised shows the page surface and raised', (t) => {
  const placedOf = saitenatelier(t, {
    'components/site-header': fixture('site-header'),
    'components/review-card': REVIEW_CARD,
    'pages/bewertungen': REVIEWS_PAGE,
  });

  assert.deepEqual(themeLabelsOf(themeUseOf(placedOf('components/review-card'), REVIEW_CARD)), ['paper', 'raised']);
  assert.equal(themeLabelsOf(themeUseOf(placedOf('components/site-header'), fixture('site-header'))), null);
});

test('a button whose color input picks the colour theme keeps every colour theme', (t) => {
  const placedOf = saitenatelier(t, { 'components/action': ACTION_BUTTON, 'pages/home': fixture('home') });

  assert.deepEqual(themeLabelsOf(themeUseOf(placedOf('components/action'), ACTION_BUTTON)), [
    'paper',
    'brand',
    'success',
    'warning',
    'error',
  ]);
});

test('a part without users shows only the base surface', (t) => {
  const placedOf = saitenatelier(t, { 'components/review-card': REVIEW_CARD });

  assert.deepEqual(themeUseOf(placedOf('components/review-card'), REVIEW_CARD), {
    surfaces: [{ name: null, raise: 0 }],
    colors: [],
    colorTypes: [],
  });
});

test('a part nested in a user inherits the themes that user is placed in', (t) => {
  const SECTION = `import { Component } from '@angular/core';
import { ReviewCard } from '@design/components/review-card';

@Component({ selector: 'et-saitenatelier-review-list', template: '<et-saitenatelier-review-card />', imports: [ReviewCard] })
export class ReviewList {}
`;
  const PAGE = `import { Component } from '@angular/core';
import { ReviewList } from '@design/components/review-list';

@Component({ selector: 'et-x-board', template: '<div etProvideSurface="card" etProvideColor="error"><et-saitenatelier-review-list /></div>', imports: [ReviewList] })
export default class DirectionComponent {}
`;
  const placedOf = saitenatelier(t, {
    'components/review-card': REVIEW_CARD,
    'components/review-list': SECTION,
    'pages/x': PAGE,
  });

  assert.deepEqual(themeUseOf(placedOf('components/review-card'), REVIEW_CARD), {
    surfaces: [{ name: 'card', raise: 0 }],
    colors: ['error'],
    colorTypes: [],
  });
});

test('a rebuilt part keeps the themes its consumer cases draw it in', () => {
  assert.deepEqual(
    scopedThemeUseOf(
      [
        { surface: 'dark-elevated', color: null },
        { surface: 'dark-raised', color: null },
        { surface: 'dark-elevated', color: 'error' },
      ],
      '',
    ),
    {
      surfaces: [
        { name: 'dark-elevated', raise: 0 },
        { name: 'dark-raised', raise: 0 },
      ],
      colors: ['error'],
      colorTypes: [],
    },
  );
});

const themeCellsOf = (use: ThemeUse) =>
  axisChoicesOf(null, themes, [], [], use)
    .find(({ key }) => key === THEME_AXIS)
    ?.values.map(({ theme }) => theme) ?? null;

test('a part a user wraps in an auto-raising element sits one elevation higher', (t) => {
  const PAGE = `import { Component } from '@angular/core';
import { AutoSurfaceDirective } from '@ethlete/core';
import { ReviewCard } from '@design/components/review-card';

@Component({
  selector: 'et-x-board',
  template: \`
    <aside etAutoSurface><et-saitenatelier-review-card /></aside>
    <et-form-field fill="filled"><et-saitenatelier-review-card /></et-form-field>
    <section etProvideSurface="card">
      <ng-template etMenuSurface><et-saitenatelier-review-card /></ng-template>
    </section>
  \`,
  imports: [AutoSurfaceDirective, ReviewCard],
})
export default class DirectionComponent {}
`;
  const placedOf = saitenatelier(t, { 'components/review-card': REVIEW_CARD, 'pages/x': PAGE });

  assert.deepEqual(themeLabelsOf(themeUseOf(placedOf('components/review-card'), REVIEW_CARD)), [
    'paper',
    'card',
    'raised',
  ]);
});

test('a raise inherits through a user placed in an auto-raising element', (t) => {
  const LIST = `import { Component } from '@angular/core';
import { ReviewCard } from '@design/components/review-card';

@Component({ selector: 'et-saitenatelier-review-list', template: '<et-saitenatelier-review-card />', imports: [ReviewCard] })
export class ReviewList {}
`;
  const PAGE = `import { Component } from '@angular/core';
import { ReviewList } from '@design/components/review-list';

@Component({ selector: 'et-x-board', template: '<div etProvideSurface="card"><et-saitenatelier-review-list etAutoSurface /></div>', imports: [ReviewList] })
export default class DirectionComponent {}
`;
  const placedOf = saitenatelier(t, {
    'components/review-card': REVIEW_CARD,
    'components/review-list': LIST,
    'pages/x': PAGE,
  });

  assert.deepEqual(themeLabelsOf(themeUseOf(placedOf('components/review-card'), REVIEW_CARD)), ['paper', 'raised']);
});

const NOTICE = `import { Component } from '@angular/core';
import { injectSemanticColorTheme, ProvideColorDirective } from '@ethlete/core';

@Component({
  selector: 'et-saitenatelier-notice',
  template: \`<p [etProvideColor]="errorTheme()">Termin nicht frei.</p>\`,
  imports: [ProvideColorDirective],
})
export class Notice {
  protected errorTheme = injectSemanticColorTheme('error');
}
`;

test('a part that injects a semantic colour theme gets that theme and the default accent as colour cells', (t) => {
  const PAGE = `import { Component } from '@angular/core';
import { Notice } from '@design/components/notice';

@Component({ selector: 'et-x-board', template: '<div etProvideSurface="card"><et-saitenatelier-notice /></div>', imports: [Notice] })
export default class DirectionComponent {}
`;
  const placedOf = saitenatelier(t, { 'components/notice': NOTICE, 'pages/x': PAGE });

  assert.deepEqual(themeCellsOf(themeUseOf(placedOf('components/notice'), NOTICE)), [
    { surface: 'paper', color: null },
    { surface: 'card', color: null },
    { surface: 'card', color: 'brand' },
    { surface: 'card', color: 'error' },
  ]);
});

test('a semantic colour theme the part only forces as a state is no colour cell', (t) => {
  const FIELD = `import { Component, inject } from '@angular/core';
import { injectSemanticColorTheme, ProvideColorDirective } from '@ethlete/core';

@Component({ selector: 'et-saitenatelier-field', template: '<input />', hostDirectives: [ProvideColorDirective] })
export class Field {
  private errorTheme = injectSemanticColorTheme('error');
  private provideColor = inject(ProvideColorDirective);

  protected showError() {
    this.provideColor.forceColor(this.errorTheme());
  }
}
`;
  const placedOf = saitenatelier(t, { 'components/field': FIELD, 'pages/home': fixture('home') });

  assert.equal(themeLabelsOf(themeUseOf(placedOf('components/field'), FIELD)), null);
});
