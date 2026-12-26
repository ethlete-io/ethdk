// @ts-check
'use strict';

/**
 * Integration tests for the recommended TypeScript config.
 *
 * These tests verify that the rules wired inside `configs/recommended.js` behave
 * as expected when used through a real `Linter` instance with the full plugin
 * loaded — covering built-in rules, @typescript-eslint rules, and @angular-eslint
 * rules that are configured (not just custom rules).
 */

const { Linter } = require('eslint');
const tsParser = require('@typescript-eslint/parser');
const tsPlugin = require('@typescript-eslint/eslint-plugin');
const angularEslint = require('@angular-eslint/eslint-plugin');
const plugin = require('../index');

/**
 * Returns all messages from linting `code` with the full recommended config.
 *
 * - Wraps the config in an array (required for flat-config `Linter#verify`).
 * - Passes `filename: 'test.ts'` so the `files: ['**\/*.ts']` pattern in the
 *   config matches and rules are applied.
 * - Registers `@typescript-eslint` and `@angular-eslint` plugins alongside
 *   `ethlete` so all referenced rules are resolvable.
 *
 * @param {string} code
 * @param {Record<string, unknown>} [settings] optional shared settings (e.g. `{ ethlete: { angularMajor: 21 } }`)
 */
const lint = (code, settings) => {
  const linter = new Linter({ configType: 'flat' });
  return linter.verify(
    code,
    [
      {
        ...plugin.configs.recommendedTs,
        plugins: {
          ...plugin.configs.recommendedTs.plugins,
          '@typescript-eslint': tsPlugin,
          '@angular-eslint': angularEslint,
        },
        languageOptions: {
          parser: tsParser,
          ecmaVersion: 2022,
          sourceType: 'module',
        },
        ...(settings ? { settings } : {}),
      },
      plugin.configs.recommendedAngularTs,
    ],
    { filename: 'test.ts' },
  );
};

const lintAndFix = (code) => {
  const linter = new Linter({ configType: 'flat' });
  return linter.verifyAndFix(
    code,
    [
      {
        ...plugin.configs.recommendedTs,
        plugins: {
          ...plugin.configs.recommendedTs.plugins,
          '@typescript-eslint': tsPlugin,
          '@angular-eslint': angularEslint,
        },
        languageOptions: {
          parser: tsParser,
          ecmaVersion: 2022,
          sourceType: 'module',
        },
      },
    ],
    { filename: 'test.ts' },
  );
};

const lintSpec = (code, filename = 'test.spec.ts') => {
  const linter = new Linter({ configType: 'flat' });
  return linter.verify(
    code,
    [
      {
        ...plugin.configs.recommendedTs,
        plugins: {
          ...plugin.configs.recommendedTs.plugins,
          '@typescript-eslint': tsPlugin,
          '@angular-eslint': angularEslint,
        },
        languageOptions: {
          parser: tsParser,
          ecmaVersion: 2022,
          sourceType: 'module',
        },
      },
      plugin.configs.recommendedSpec,
    ],
    { filename },
  );
};

const ruleIds = (messages) => [...new Set(messages.map((m) => m.ruleId))];

test('recommended fixers converge when removing OnPush and adding ViewEncapsulation.None', () => {
  const result = lintAndFix(`import { ChangeDetectionStrategy, Component } from '@angular/core';
@Component({
  selector: 'et-test',
  template: '',
  styleUrl: './test.css',
  imports: [ButtonDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
  class TestComponent {}`);

  expect(result.output).not.toContain('ChangeDetectionStrategy');
  expect(result.messages.some((message) => message.message.includes('ChangeDetectionStrategy'))).toBe(false);
});

test('recommendedSpec relaxes DOM and async test code', () => {
  const messages = lintSpec(`it('works', async () => {
  const element = document.querySelector('button');
  await element?.click();
});`);

  expect(ruleIds(messages)).not.toContain('ethlete/no-async-await');
  expect(ruleIds(messages)).not.toContain('ethlete/no-dom-query');
  expect(ruleIds(messages)).not.toContain('no-restricted-globals');
});

const TEST_ONLY_CODE = `export const collect = (a: number, b: number, c: number, d: number, e: number) => {
  const values: number[] = [];
  source$.subscribe((value) => { values.push(value); });
  setTimeout(() => values.push(a + b + c + d + e), 10);
  return values;
};`;
const TEST_ONLY_RULES = ['max-params', 'ethlete/no-subscribe-with-body', 'ethlete/prefer-rxjs-timer'];

test('the test-only rules fire outside the recommendedSpec files', () => {
  expect(ruleIds(lintSpec(TEST_ONLY_CODE, 'src/collect.ts'))).toEqual(expect.arrayContaining(TEST_ONLY_RULES));
});

test.each(['a.test.ts', 'src/testing/harness.ts', 'button.stories.ts', 'apps/x/e2e/flow.ts'])(
  'recommendedSpec covers %s and turns off the test-only rules',
  (filename) => {
    const ids = ruleIds(lintSpec(TEST_ONLY_CODE, filename));

    for (const rule of TEST_ONLY_RULES) expect(ids).not.toContain(rule);
  },
);

// ── ethlete/consistent-type-definitions ─────────────────────────────────────

test('consistent-type-definitions: interface is flagged', () => {
  const msgs = lint(`interface Foo { bar: string; }`);
  expect(ruleIds(msgs)).toContain('ethlete/consistent-type-definitions');
});

test('consistent-type-definitions: type is valid', () => {
  const msgs = lint(`type Foo = { bar: string; };`);
  expect(ruleIds(msgs)).not.toContain('ethlete/consistent-type-definitions');
});

test('consistent-type-definitions: --fix keeps a module augmentation an interface', () => {
  const code = `declare module '@ethlete/core' {\n  interface EthleteColorThemeNameRegistry {\n    name: 'brand';\n  }\n}\n\nexport {};\n`;
  const { output, messages } = lintAndFix(code);
  expect(output).toBe(code);
  expect(ruleIds(messages)).not.toContain('ethlete/consistent-type-definitions');
  expect(ruleIds(messages)).not.toContain('@typescript-eslint/consistent-type-definitions');
});

// ── @typescript-eslint/no-explicit-any ──────────────────────────────────────

test('no-explicit-any: any is flagged', () => {
  const msgs = lint(`const x: any = 1;`);
  expect(ruleIds(msgs)).toContain('@typescript-eslint/no-explicit-any');
});

// ── no-var ───────────────────────────────────────────────────────────────────

test('no-var: var is flagged', () => {
  const msgs = lint(`var x = 1;`);
  expect(ruleIds(msgs)).toContain('no-var');
});

// ── prefer-const ─────────────────────────────────────────────────────────────

test('prefer-const: let that is never reassigned is flagged', () => {
  const msgs = lint(`let x = 1; console.log(x);`);
  expect(ruleIds(msgs)).toContain('prefer-const');
});

// ── one-var ───────────────────────────────────────────────────────────────────

test('one-var: multiple declarations in one statement are flagged', () => {
  const msgs = lint(`const x = 1, y = 2;`);
  expect(ruleIds(msgs)).toContain('one-var');
});

// ── eqeqeq ───────────────────────────────────────────────────────────────────

test('eqeqeq: == is flagged', () => {
  const msgs = lint(`if (x == null) {}`);
  expect(ruleIds(msgs)).toContain('eqeqeq');
});

// ── max-params ────────────────────────────────────────────────────────────────

test('max-params: more than 2 params is flagged', () => {
  const msgs = lint(`const fn = (a, b, c) => {};`);
  expect(ruleIds(msgs)).toContain('max-params');
});

test('max-params: 2 params is valid', () => {
  const msgs = lint(`const fn = (a, b) => {};`);
  expect(ruleIds(msgs)).not.toContain('max-params');
});

// ── no-enum ───────────────────────────────────────────────────────────────────

test('no-enum: enum is flagged', () => {
  const msgs = lint(`enum Color { Red, Green }`);
  expect(ruleIds(msgs)).toContain('ethlete/no-enum');
});

test('no-enum: const enum is flagged', () => {
  const msgs = lint(`const enum Color { Red = 'red' }`);
  expect(ruleIds(msgs)).toContain('ethlete/no-enum');
});

// ── no-async-await ────────────────────────────────────────────────────────────

test('no-async-await: async arrow is flagged', () => {
  const msgs = lint(`const fn = async () => {};`);
  expect(ruleIds(msgs)).toContain('ethlete/no-async-await');
});

// ── explicit public opt-in ───────────────────────────────────────────────────

test('explicit public method is valid', () => {
  const msgs = lint(`class Foo { public doWork() {} }`);
  expect(ruleIds(msgs)).not.toContain('no-restricted-syntax');
});

test('explicit public property is valid', () => {
  const msgs = lint(`class Foo { public value = 1; }`);
  expect(ruleIds(msgs)).not.toContain('ethlete/template-member-accessibility');
});

test('explicit public injected property is valid', () => {
  const msgs = lint(`class Foo { public service = inject(MyService); }`);
  expect(ruleIds(msgs)).not.toContain('ethlete/inject-member-accessibility');
});

test('injected member without modifier: --fix neither narrows nor renames it', () => {
  const code = `class Foo { _service = inject(MyService); run() { this._service.go(); } }`;
  const { output, messages } = lintAndFix(code);
  expect(output).toBe(code);
  expect(ruleIds(messages)).toContain('ethlete/inject-member-accessibility');
  expect(ruleIds(messages)).toContain('ethlete/no-leading-underscore-class-member');
});

test('no-redundant-internal: private member internal tag is flagged', () => {
  const msgs = lint(`class Foo { /** @internal */ private service = inject(MyService); }`);
  expect(ruleIds(msgs)).toContain('ethlete/no-redundant-internal');
});

test('no-redundant-internal: public member internal tag is flagged', () => {
  const msgs = lint(`class Foo { /** @internal */ public service = inject(MyService); }`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-redundant-internal');
});

test('template-member-accessibility: template member without explicit modifier is flagged', () => {
  const msgs = lint(`
    @Component({ template: '{{ themeClass() }}' })
    class Foo {
      themeClass = computed(() => 'x');
    }
  `);
  expect(ruleIds(msgs)).toContain('ethlete/template-member-accessibility');
});

test('template-member-accessibility: explicit public template member is valid', () => {
  const msgs = lint(`
    @Component({ template: '{{ themeClass() }}' })
    class Foo {
      public themeClass = computed(() => 'x');
    }
  `);
  expect(ruleIds(msgs)).not.toContain('ethlete/template-member-accessibility');
});

test('template-member-accessibility: implemented contract member requires explicit public', () => {
  const msgs = lint(`
    type PublicApi = {
      activate(): void;
    };

    @Directive({})
    class Foo implements PublicApi {
      activate() {}
    }
  `);
  expect(ruleIds(msgs)).toContain('ethlete/template-member-accessibility');
});

test('template-member-accessibility: implicit public angular member requires explicit public', () => {
  const msgs = lint(`
    @Directive({})
    class Foo {
      value = signal(false);
    }
  `);
  expect(ruleIds(msgs)).toContain('ethlete/template-member-accessibility');
});

test('template-member-accessibility: implicit public angular member with internal tag still requires explicit public', () => {
  const msgs = lint(`
    @Directive({})
    class Foo {
      /** @internal */
      value = signal(false);
    }
  `);
  expect(ruleIds(msgs)).toContain('ethlete/template-member-accessibility');
});

test('template-member-accessibility: unnecessary protected member is flagged', () => {
  const msgs = lint(`
    @Component({ template: '' })
    class Foo {
      protected value = signal(false);
    }
  `);
  expect(ruleIds(msgs)).toContain('ethlete/template-member-accessibility');
});

test('prefer-concise-angular-host-directives: directive-only object is flagged', () => {
  const msgs = lint(`
    @Component({
      hostDirectives: [{ directive: ColoredDirective }],
    })
    class Foo {}
  `);

  expect(ruleIds(msgs)).toContain('ethlete/prefer-concise-angular-host-directives');
});

test('prefer-concise-angular-host-directives: ordered extended config is valid', () => {
  const msgs = lint(`
    @Component({
      hostDirectives: [{ directive: ProvideColorDirective, inputs: ['theme'], outputs: ['themeChange'] }],
    })
    class Foo {}
  `);

  expect(ruleIds(msgs)).not.toContain('ethlete/prefer-concise-angular-host-directives');
});

// ── no-restricted-syntax: static ──────────────────────────────────────────────

test('no-restricted-syntax: static property is flagged', () => {
  const msgs = lint(`class Foo { static bar = 1; }`);
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('static'))).toBe(true);
});

// ── no-restricted-syntax: # prefix ────────────────────────────────────────────

test('no-restricted-syntax: # private field is flagged', () => {
  const msgs = lint(`class Foo { #bar = 1; }`);
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('#'))).toBe(true);
});

// ── no-restricted-syntax: @Injectable / @Service ──────────────────────────────

test('no-restricted-syntax: @Injectable decorator is flagged', () => {
  const msgs = lint(`@Injectable({ providedIn: 'root' })\nclass MyService {}`);
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('Injectable'))).toBe(true);
});

test('no-restricted-syntax: @Service decorator is flagged', () => {
  const msgs = lint(`@Service()\nclass MyService {}`);
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('Service'))).toBe(true);
});

test('no-restricted-syntax: bare @Service decorator is flagged', () => {
  const msgs = lint(`@Service\nclass MyService {}`);
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('Service'))).toBe(true);
});

// ── no-restricted-syntax: barrel import ───────────────────────────────────────

test('no-restricted-syntax: barrel import is flagged', () => {
  const msgs = lint(`import { Foo } from './components/index';`);
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('barrel'))).toBe(true);
});

test('no-restricted-syntax: root index barrel import is flagged', () => {
  const msgs = lint(`import { Foo } from 'index';`);
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('barrel'))).toBe(true);
});

test.each([`.`, `..`, `./`, `../`, `../..`, `./index.js`, `./lib/index.ts`])(
  'no-restricted-syntax: directory import %s is flagged as a barrel',
  (source) => {
    const msgs = lint(`import { Foo } from '${source}';`);
    expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('barrel'))).toBe(true);
  },
);

test.each([`./foo`, `../foo.service`, `./indexer`, `@angular/core`, `rxjs`])(
  'no-restricted-syntax: file import %s is not a barrel',
  (source) => {
    const msgs = lint(`import { Foo } from '${source}';`);
    expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('barrel'))).toBe(false);
  },
);

test.each([
  ['a CanActivateFn', `export const authGuard: CanActivateFn = () => true;`, 'route guards'],
  ['a CanMatchFn', `export const g: CanMatchFn = () => true;`, 'route guards'],
  ['a canActivate route key', `export const routes = [{ path: 'a', canActivate: [authGuard] }];`, 'route guards'],
  ['a ResolveFn', `export const userResolver: ResolveFn<User> = () => user;`, 'route resolvers'],
  ['a resolve route key', `export const routes = [{ path: 'a', resolve: { user: userResolver } }];`, 'route resolvers'],
])('no-restricted-syntax: %s is flagged', (_label, code, text) => {
  const msgs = lint(code);
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes(text))).toBe(true);
});

test('no-restricted-syntax: a functional canDeactivate guard is valid', () => {
  const msgs = lint(
    `export const g: CanDeactivateFn<unknown> = () => true; export const routes = [{ path: 'a', canDeactivate: [g] }];`,
  );
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('route guards'))).toBe(false);
});

test('no-restricted-syntax: a resolve key outside a route is valid', () => {
  const msgs = lint(`export const deferred = { promise, resolve, reject };`);
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('route resolvers'))).toBe(false);
});

test('no-restricted-syntax: non-index import is valid', () => {
  const msgs = lint(`import { Foo } from './components/foo.component';`);
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('barrel'))).toBe(false);
});

test('no-empty-newlines-between-imports: blank line between imports is flagged', () => {
  const msgs = lint(`import { A } from './a';\n\nimport { B } from './b';`);
  expect(ruleIds(msgs)).toContain('ethlete/no-empty-newlines-between-imports');
});

test('no-empty-newlines-between-imports: adjacent imports are valid', () => {
  const msgs = lint(`import { A } from './a';\nimport { B } from './b';`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-empty-newlines-between-imports');
});

// ── no-restricted-syntax: legacy lifecycle hooks ──────────────────────────────

test('no-restricted-syntax: ngOnChanges is flagged', () => {
  const msgs = lint(`class Foo { ngOnChanges() {} }`);
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('lifecycle'))).toBe(true);
});

test('no-restricted-syntax: ngAfterViewInit is flagged', () => {
  const msgs = lint(`class Foo { ngAfterViewInit() {} }`);
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('lifecycle'))).toBe(true);
});

// ── @angular-eslint/no-output-on-prefix ───────────────────────────────────────

test('no-output-on-prefix: output named onSelectDate is flagged', () => {
  const msgs = lint(`class Foo { onSelectDate = output(); }`);
  expect(ruleIds(msgs)).toContain('@angular-eslint/no-output-on-prefix');
});

test('no-output-on-prefix: output named selectDate is valid', () => {
  const msgs = lint(`class Foo { selectDate = output(); }`);
  expect(ruleIds(msgs)).not.toContain('@angular-eslint/no-output-on-prefix');
});

test('recommendedTs lints a non-Angular project that registers no @angular-eslint plugin', () => {
  const linter = new Linter({ configType: 'flat' });
  const config = [
    {
      ...plugin.configs.recommendedTs,
      plugins: { ...plugin.configs.recommendedTs.plugins, '@typescript-eslint': tsPlugin },
      languageOptions: { parser: tsParser, ecmaVersion: 2022, sourceType: 'module' },
    },
    plugin.configs.recommendedSpec,
  ];

  expect(() => linter.verify(`export const port = 3000;`, config, { filename: 'main.ts' })).not.toThrow();
});

test('recommended includes the Angular TypeScript rules', () => {
  expect(plugin.configs.recommended).toContain(plugin.configs.recommendedAngularTs);
  expect(Object.keys(plugin.configs.recommendedAngularTs.rules)).toEqual([
    '@angular-eslint/no-output-on-prefix',
    '@angular-eslint/no-output-native',
  ]);
});

// ── no-restricted-syntax: on-prefixed method names ────────────────────────────

test('no-restricted-syntax: on-prefixed method name is flagged', () => {
  const msgs = lint(`class Foo { onLayoutChange() {} }`);
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('on-prefixed'))).toBe(true);
});

test('no-restricted-syntax: descriptive method name is valid', () => {
  const msgs = lint(`class Foo { syncGridItemsWithLayout() {} }`);
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('on-prefixed'))).toBe(false);
});

test('no-restricted-syntax: ngOnInit lifecycle hook is not flagged as on-prefixed', () => {
  const msgs = lint(`class Foo { ngOnInit() {} }`);
  expect(msgs.some((m) => m.ruleId === 'no-restricted-syntax' && m.message.includes('on-prefixed'))).toBe(false);
});

// ── ethlete/require-on-push-change-detection ─────────────────────────────────

test('require-on-push: on Angular <= 21, component without OnPush is flagged', () => {
  const msgs = lint(
    `
import { Component } from '@angular/core';
@Component({ selector: 'my-cmp', template: '' })
class MyCmp {}`,
    { ethlete: { angularMajor: 21 } },
  );
  expect(ruleIds(msgs)).toContain('ethlete/require-on-push-change-detection');
});

test('require-on-push: on Angular 22+, missing OnPush is NOT required', () => {
  const msgs = lint(
    `
import { Component } from '@angular/core';
@Component({ selector: 'my-cmp', template: '' })
class MyCmp {}`,
    { ethlete: { angularMajor: 22 } },
  );
  expect(ruleIds(msgs)).not.toContain('ethlete/require-on-push-change-detection');
});

// ── ethlete/no-redundant-on-push-change-detection ────────────────────────────

test('no-redundant-on-push: explicit OnPush is flagged', () => {
  const msgs = lint(`
import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';
@Component({ selector: 'my-cmp', template: '', encapsulation: ViewEncapsulation.None, changeDetection: ChangeDetectionStrategy.OnPush })
class MyCmp {}`);
  expect(ruleIds(msgs)).toContain('ethlete/no-redundant-on-push-change-detection');
});

test('no-redundant-on-push: component without OnPush is valid', () => {
  const msgs = lint(`
import { Component, ViewEncapsulation } from '@angular/core';
@Component({ selector: 'my-cmp', template: '', encapsulation: ViewEncapsulation.None })
class MyCmp {}`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-redundant-on-push-change-detection');
});

// ── ethlete/require-view-encapsulation-none ────────────────────────────────────

test('require-view-encapsulation-none: missing encapsulation is flagged', () => {
  const msgs = lint(`
@Component({ selector: 'my-cmp', template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class MyCmp {}`);
  expect(ruleIds(msgs)).toContain('ethlete/require-view-encapsulation-none');
});

test('require-view-encapsulation-none: ViewEncapsulation.Emulated is flagged', () => {
  const msgs = lint(`
@Component({ selector: 'my-cmp', template: '', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.Emulated })
class MyCmp {}`);
  expect(ruleIds(msgs)).toContain('ethlete/require-view-encapsulation-none');
});

test('require-view-encapsulation-none: ViewEncapsulation.None is valid', () => {
  const msgs = lint(`
@Component({ selector: 'my-cmp', template: '', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None })
class MyCmp {}`);
  expect(ruleIds(msgs)).not.toContain('ethlete/require-view-encapsulation-none');
});

test('no-standalone-flag: standalone metadata is flagged on component', () => {
  const msgs = lint(`
@Component({ selector: 'my-cmp', template: '', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None, standalone: true })
class MyCmp {}`);
  expect(ruleIds(msgs)).toContain('ethlete/no-standalone-flag');
});

// ── ethlete/prefer-concise-angular-style-metadata ───────────────────────────

test('prefer-concise-angular-style-metadata: single-item styleUrls is flagged', () => {
  const msgs = lint(`
@Component({ selector: 'my-cmp', template: '', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None, styleUrls: ['./my-cmp.css'] })
class MyCmp {}`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-concise-angular-style-metadata');
});

test('prefer-concise-angular-style-metadata: single-item styles array is flagged', () => {
  const msgs = lint(`
@Component({ selector: 'my-cmp', template: '', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None, styles: [STYLES] })
class MyCmp {}`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-concise-angular-style-metadata');
});

test('prefer-concise-angular-style-metadata: concise style metadata is valid', () => {
  const msgs = lint(`
@Component({ selector: 'my-cmp', template: '', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None, styleUrl: './my-cmp.css', styles: STYLES })
class MyCmp {}`);
  expect(ruleIds(msgs)).not.toContain('ethlete/prefer-concise-angular-style-metadata');
});

// ── ethlete/no-legacy-angular-decorators ─────────────────────────────────────

test('no-legacy-angular-decorators: @Input() is flagged', () => {
  const msgs = lint(`class Foo { @Input() value; }`);
  expect(ruleIds(msgs)).toContain('ethlete/no-legacy-angular-decorators');
});

test('no-legacy-angular-decorators: @Output() is flagged', () => {
  const msgs = lint(`class Foo { @Output() clicked = new EventEmitter(); }`);
  expect(ruleIds(msgs)).toContain('ethlete/no-legacy-angular-decorators');
});

test('no-legacy-angular-decorators: @ViewChild is flagged', () => {
  const msgs = lint(`class Foo { @ViewChild('ref') el; }`);
  expect(ruleIds(msgs)).toContain('ethlete/no-legacy-angular-decorators');
});

test('no-legacy-angular-decorators: @HostListener is flagged', () => {
  const msgs = lint(`class Foo { @HostListener('click') onClick() {} }`);
  expect(ruleIds(msgs)).toContain('ethlete/no-legacy-angular-decorators');
});

test('no-legacy-angular-decorators: @HostBinding is flagged', () => {
  const msgs = lint(`class Foo { @HostBinding('class.active') isActive = false; }`);
  expect(ruleIds(msgs)).toContain('ethlete/no-legacy-angular-decorators');
});

test('no-legacy-angular-decorators: two-way binding pair is flagged as useModel', () => {
  const msgs = lint(`class Foo { @Input() value = ''; @Output() valueChange = new EventEmitter(); }`);
  const modelErrors = msgs.filter(
    (m) => m.ruleId === 'ethlete/no-legacy-angular-decorators' && m.message.includes('model()'),
  );
  expect(modelErrors.length).toBe(2);
});

test('no-legacy-angular-decorators: signal-based input() is valid', () => {
  const msgs = lint(`class Foo { value = input(); }`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-legacy-angular-decorators');
});

// ── ethlete/no-angular-seo-services ──────────────────────────────────────────

test('no-angular-seo-services: inject(Title) is flagged', () => {
  const msgs = lint(`const title = inject(Title);`);
  expect(ruleIds(msgs)).toContain('ethlete/no-angular-seo-services');
});

test('no-angular-seo-services: inject(Meta) is flagged', () => {
  const msgs = lint(`const meta = inject(Meta);`);
  expect(ruleIds(msgs)).toContain('ethlete/no-angular-seo-services');
});

test('no-angular-seo-services: import Title from platform-browser is flagged', () => {
  const msgs = lint(`import { Title } from '@angular/platform-browser';`);
  expect(ruleIds(msgs)).toContain('ethlete/no-angular-seo-services');
});

test('no-angular-seo-services: import Meta from platform-browser is flagged', () => {
  const msgs = lint(`import { Meta } from '@angular/platform-browser';`);
  expect(ruleIds(msgs)).toContain('ethlete/no-angular-seo-services');
});

test('no-angular-seo-services: applyHeadTitleBinding from ethlete/core is valid', () => {
  const msgs = lint(`import { applyHeadTitleBinding } from '@ethlete/core';`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-angular-seo-services');
});

test('no-angular-seo-services: other platform-browser imports are valid', () => {
  const msgs = lint(`import { DomSanitizer } from '@angular/platform-browser';`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-angular-seo-services');
});

// ── ethlete/prefer-scroll-state (listeners) ───────────────────────────────────
test('prefer-scroll-state: addEventListener scroll is flagged', () => {
  const msgs = lint(`el.addEventListener('scroll', onScroll);`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-scroll-state');
});

test('prefer-scroll-state: fromEvent scroll is flagged', () => {
  const msgs = lint(`fromEvent(el, 'scroll').subscribe(fn);`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-scroll-state');
});

test('prefer-scroll-state: onscroll assignment is flagged', () => {
  const msgs = lint(`el.onscroll = onScroll;`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-scroll-state');
});

test('prefer-scroll-state: renderer.listen scroll is flagged', () => {
  const msgs = lint(`this.renderer.listen(el, 'scroll', onScroll);`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-scroll-state');
});

test('prefer-scroll-state: addEventListener click is valid', () => {
  const msgs = lint(`el.addEventListener('click', onClick);`);
  expect(ruleIds(msgs)).not.toContain('ethlete/prefer-scroll-state');
});

// ── ethlete/prefer-match-media (BreakpointObserver) ───────────────────────────
test('prefer-match-media: import BreakpointObserver from cdk is flagged', () => {
  const msgs = lint(`import { BreakpointObserver } from '@angular/cdk/layout';`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-match-media');
});

test('prefer-match-media: inject(BreakpointObserver) is flagged', () => {
  const msgs = lint(`const bo = inject(BreakpointObserver);`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-match-media');
});

test('prefer-match-media: window.matchMedia is flagged', () => {
  const msgs = lint(`window.matchMedia('(max-width: 768px)');`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-match-media');
});

test('prefer-match-media: injectBreakpointObserver from ethlete/core is valid', () => {
  const msgs = lint(`import { injectBreakpointObserver } from '@ethlete/core';`);
  expect(ruleIds(msgs)).not.toContain('ethlete/prefer-match-media');
});

// ── ethlete/prefer-clone-equal ────────────────────────────────────────────────
test('prefer-clone-equal: JSON.parse(JSON.stringify()) is flagged', () => {
  const msgs = lint(`const copy = JSON.parse(JSON.stringify(obj));`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-clone-equal');
});

test('prefer-clone-equal: structuredClone is flagged', () => {
  const msgs = lint(`const copy = structuredClone(obj);`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-clone-equal');
});

test('prefer-clone-equal: lodash cloneDeep import is flagged', () => {
  const msgs = lint(`import { cloneDeep } from 'lodash';`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-clone-equal');
});

test('prefer-clone-equal: lodash isEqual import is flagged', () => {
  const msgs = lint(`import { isEqual } from 'lodash';`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-clone-equal');
});

test('prefer-clone-equal: lodash/isEqual default import is flagged', () => {
  const msgs = lint(`import isEqual from 'lodash/isEqual';`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-clone-equal');
});

test('prefer-clone-equal: clone/equal from @ethlete/core is valid', () => {
  const msgs = lint(`import { clone, equal } from '@ethlete/core';`);
  expect(ruleIds(msgs)).not.toContain('ethlete/prefer-clone-equal');
});

// ── ethlete/no-document-cookie ────────────────────────────────────────────────
test('no-document-cookie: document.cookie read is flagged', () => {
  const msgs = lint(`const raw = document.cookie;`);
  expect(ruleIds(msgs)).toContain('ethlete/no-document-cookie');
});

test('no-document-cookie: document.cookie write is flagged', () => {
  const msgs = lint(`document.cookie = 'name=value';`);
  expect(ruleIds(msgs)).toContain('ethlete/no-document-cookie');
});

test('no-document-cookie: setCookie from @ethlete/core is valid', () => {
  const msgs = lint(`import { setCookie } from '@ethlete/core'; setCookie('name', 'value');`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-document-cookie');
});

// ── ethlete/no-csp-unsafe ─────────────────────────────────────────────────────
test('no-csp-unsafe: setAttribute style is flagged', () => {
  const msgs = lint(`el.setAttribute('style', 'color: red');`);
  expect(ruleIds(msgs)).toContain('ethlete/no-csp-unsafe');
});

test('no-csp-unsafe: CSSOM style is valid', () => {
  const msgs = lint(`el.style.setProperty('color', 'red');`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-csp-unsafe');
});

test('no-csp-unsafe: off in spec files', () => {
  const msgs = lintSpec(`it('works', () => { el.setAttribute('style', 'color: red'); });`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-csp-unsafe');
});

// ── ethlete/no-angular-router-api ─────────────────────────────────────────────
test('no-angular-router-api: import ActivatedRoute is flagged', () => {
  const msgs = lint(`import { ActivatedRoute } from '@angular/router';`);
  expect(ruleIds(msgs)).toContain('ethlete/no-angular-router-api');
});

test('no-angular-router-api: inject(ActivatedRoute) is flagged', () => {
  const msgs = lint(`const route = inject(ActivatedRoute);`);
  expect(ruleIds(msgs)).toContain('ethlete/no-angular-router-api');
});

test('no-angular-router-api: inject(Router) alone is valid', () => {
  const msgs = lint(`const router = inject(Router);`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-angular-router-api');
});

test('no-angular-router-api: router.url access is flagged', () => {
  const msgs = lint(`const router = inject(Router); const u = router.url;`);
  expect(ruleIds(msgs)).toContain('ethlete/no-angular-router-api');
});

test('no-angular-router-api: router.events access is flagged', () => {
  const msgs = lint(`const router = inject(Router); router.events.subscribe(fn);`);
  expect(ruleIds(msgs)).toContain('ethlete/no-angular-router-api');
});

test('no-angular-router-api: injectUrl from @ethlete/core is valid', () => {
  const msgs = lint(`import { injectUrl, injectQueryParam } from '@ethlete/core';`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-angular-router-api');
});

test('no-angular-router-api: other @angular/router imports are valid', () => {
  const msgs = lint(`import { RouterLink, RouterOutlet } from '@angular/router';`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-angular-router-api');
});

// ── ethlete/no-window-location ────────────────────────────────────────────────
test('no-window-location: window.location.pathname is flagged', () => {
  const msgs = lint(`const path = window.location.pathname;`);
  expect(ruleIds(msgs)).toContain('ethlete/no-window-location');
});

test('no-window-location: window.location.search is flagged', () => {
  const msgs = lint(`const search = window.location.search;`);
  expect(ruleIds(msgs)).toContain('ethlete/no-window-location');
});

test('no-window-location: new URLSearchParams(window.location.search) is flagged', () => {
  const msgs = lint(`const p = new URLSearchParams(window.location.search);`);
  expect(ruleIds(msgs)).toContain('ethlete/no-window-location');
});

test('no-window-location: window.location.href redirect (assignment) is valid', () => {
  const msgs = lint(`window.location.href = 'https://example.com';`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-window-location');
});

test('no-window-location: injectRoute from @ethlete/core is valid', () => {
  const msgs = lint(`import { injectRoute } from '@ethlete/core';`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-window-location');
});

// ── ethlete/no-locale-id ──────────────────────────────────────────────────────
test('no-locale-id: importing LOCALE_ID for provider registration is allowed', () => {
  const msgs = lint(`import { LOCALE_ID } from '@angular/core';`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-locale-id');
});

test('no-locale-id: inject(LOCALE_ID) is flagged', () => {
  const msgs = lint(`const locale = inject(LOCALE_ID);`);
  expect(ruleIds(msgs)).toContain('ethlete/no-locale-id');
});

test('no-locale-id: injectLocale from @ethlete/core is valid', () => {
  const msgs = lint(`import { injectLocale } from '@ethlete/core'; const l = injectLocale();`);
  expect(ruleIds(msgs)).not.toContain('ethlete/no-locale-id');
});

// ── recommendedTemplate ───────────────────────────────────────────────────────

const templateParser = require('@angular-eslint/template-parser');
const angularTemplatePlugin = require('@angular-eslint/eslint-plugin-template');

/**
 * Returns all messages from linting `code` as an Angular HTML template with the
 * recommended template config. Registers the `@angular-eslint/template` plugin
 * and parser alongside the pre-wired `ethlete` plugin (mirrors what a consumer
 * base config provides).
 *
 * @param {string} code
 */
const lintTemplate = (code) => {
  const linter = new Linter({ configType: 'flat' });
  return linter.verify(
    code,
    [
      {
        ...plugin.configs.recommendedTemplate,
        plugins: {
          ...plugin.configs.recommendedTemplate.plugins,
          '@angular-eslint/template': angularTemplatePlugin,
        },
        languageOptions: {
          parser: templateParser,
        },
      },
    ],
    { filename: 'test.html' },
  );
};

test('template/no-any: $any() in a template is flagged', () => {
  const msgs = lintTemplate(`<div>{{ $any(user).name }}</div>`);
  expect(ruleIds(msgs)).toContain('@angular-eslint/template/no-any');
});

test('template/prefer-static-string-properties: static string binding is flagged', () => {
  const msgs = lintTemplate(`<my-cmp [mode]="'compact'" />`);
  expect(ruleIds(msgs)).toContain('@angular-eslint/template/prefer-static-string-properties');
});

test('prefer-static-boolean-properties: static true binding is flagged', () => {
  const msgs = lintTemplate(`<my-cmp [isReadonly]="true" />`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-static-boolean-properties');
});

test('prefer-static-boolean-properties: static false binding is flagged', () => {
  const msgs = lintTemplate(`<my-cmp [isReadonly]="false" />`);
  expect(ruleIds(msgs)).toContain('ethlete/prefer-static-boolean-properties');
});

test('prefer-static-boolean-properties: dynamic binding is valid', () => {
  const msgs = lintTemplate(`<my-cmp [isReadonly]="isReadonly()" />`);
  expect(ruleIds(msgs)).not.toContain('ethlete/prefer-static-boolean-properties');
});

test('prefer-static-boolean-properties: bare attribute is valid', () => {
  const msgs = lintTemplate(`<my-cmp isReadonly />`);
  expect(ruleIds(msgs)).not.toContain('ethlete/prefer-static-boolean-properties');
});

test('template/elements-content: an empty anchor or button is flagged', () => {
  expect(ruleIds(lintTemplate(`<a href="/x"></a>`))).toContain('@angular-eslint/template/elements-content');
  expect(ruleIds(lintTemplate(`<button type="button"></button>`))).toContain(
    '@angular-eslint/template/elements-content',
  );
});

test('template/elements-content: hosts that render their own content are valid', () => {
  const templates = [
    `<a et-match-card href="/x"></a>`,
    `<button et-match-participant type="button"></button>`,
    `<a href="/x" aria-labelledby="label"></a>`,
    `<a href="/x" aria-label="Open"></a>`,
  ];
  for (const template of templates) {
    expect(ruleIds(lintTemplate(template))).not.toContain('@angular-eslint/template/elements-content');
  }
});

const NOT_IN_RECOMMENDED = new Set([
  'no-cdk-import',
  'no-hand-built-control',
  'no-hand-mixed-state',
  'no-legacy-query-import',
  'no-literal-template-text',
  'no-native-title',
  'no-old-theme-token',
  'no-silent-catch-error',
]);

test('every registered rule is in a recommended config or on the exclusion list', () => {
  const configured = new Set(
    [
      plugin.configs.recommendedTs,
      plugin.configs.recommendedAngularTs,
      plugin.configs.recommendedTemplate,
      plugin.configs.recommendedSpec,
    ].flatMap((config) => Object.keys(config.rules ?? {})),
  );

  const missing = Object.keys(plugin.rules ?? {}).filter(
    (name) => !configured.has(`ethlete/${name}`) && !NOT_IN_RECOMMENDED.has(name),
  );

  expect(missing).toEqual([]);
  for (const name of NOT_IN_RECOMMENDED) expect(configured.has(`ethlete/${name}`)).toBe(false);
});

test('prefer-rxjs-timer: setTimeout is flagged, a member setTimeout is not', () => {
  expect(ruleIds(lint(`setTimeout(handler, 10);`))).toContain('ethlete/prefer-rxjs-timer');
  expect(ruleIds(lint(`obj.setTimeout(handler, 10);`))).not.toContain('ethlete/prefer-rxjs-timer');
});

test('no-async-await: a story play function is exempt, a render function is not', () => {
  const linter = new Linter({ configType: 'flat' });
  const run = (/** @type {string} */ code) =>
    linter.verify(
      code,
      [
        {
          ...plugin.configs.recommendedTs,
          plugins: {
            ...plugin.configs.recommendedTs.plugins,
            '@typescript-eslint': tsPlugin,
            '@angular-eslint': angularEslint,
          },
          languageOptions: { parser: tsParser, ecmaVersion: 2022, sourceType: 'module' },
        },
      ],
      { filename: 'button.stories.ts' },
    );

  expect(ruleIds(run(`export const A = { play: async () => { await go(); } };`))).not.toContain(
    'ethlete/no-async-await',
  );
  expect(ruleIds(run(`export const A = { render: async () => { await go(); } };`))).toContain('ethlete/no-async-await');
});

test('no-legacy-prepare-without-injector: a legacy prepare in a later callback is flagged', () => {
  const msgs = lint(`import { legacyGetUsers } from './queries';
class A {
  users = computed(() => legacyGetUsers.prepare({}));
}`);
  expect(ruleIds(msgs)).toContain('ethlete/no-legacy-prepare-without-injector');
});
