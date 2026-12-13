import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { sketchDirOf } from './sketch-actions.mts';
import { markReady } from './sketch-ready.mts';
import { unsetPieceVarsOf } from './unset-piece-vars.mts';

const fixture = (name: string) => readFileSync(join(import.meta.dirname, '__fixtures__', name), 'utf8');

const LOGO_A_UNSET = fixture('tomflix-logo-a.direction.component.ts.txt');
const LOGO_A_OWN = LOGO_A_UNSET.replace(
  ':host { display: inline-block;',
  ':host { --logo-background: #0e0c0a; --logo-text: #f5ecd6; --logo-accent: #e8b34a; display: inline-block;',
);

const piece = (styles: string, extra = '') =>
  "import { Component } from '@angular/core';\n" +
  `@Component({ selector: 'et-badge', template: \`<span>1</span>\`, ${extra}styles: \`${styles}\` })\n` +
  'export class Badge {}\n' +
  "@Component({ selector: 'et-x', imports: [Badge], template: `<et-badge />`, styles: `:host { --tone: red; }` })\n" +
  'export default class X {}';

const readyOf = (context: TestContext) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-unset-piece-vars-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));

  const designRoot = join(root, '.ethlete', 'design');
  const product = 'tomflix';
  const sketch = 'foundations-logo';
  const directory = sketchDirOf(designRoot, product, sketch);
  mkdirSync(join(directory, 'a'), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'fixture' }));
  writeFileSync(join(designRoot, 'config.json'), JSON.stringify({ products: { [product]: {} } }));
  writeFileSync(join(directory, 'sketch.json'), JSON.stringify({ status: 'in progress', target: 'foundations/logo' }));

  return (source: string) => {
    writeFileSync(join(directory, 'a', 'direction.component.ts'), source);

    const result = markReady({
      designRoot,
      product,
      sketch,
      compileErrorOf: () => null,
      layoutOf: () => [],
      switchFailuresOf: () => [],
      typeErrorsOf: () => new Map<string, string>(),
      templateCheckOf: () => ({ errors: new Map<string, string[]>(), unusedImports: new Map<string, string[]>() }),
      themeVars: { defined: new Set<string>(), channels: new Set<string>() },
      write: writeFileSync,
    });

    return { ok: result.ok, messages: result.ok ? result.hints : result.reason.split('\n') };
  };
};

test('hints the tomflix logo a whose LogoMark reads the --logo-* colours only the drawing host defines', (context) => {
  const { ok, messages } = readyOf(context)(LOGO_A_UNSET);

  assert.deepEqual(unsetPieceVarsOf(LOGO_A_UNSET), [
    { piece: 'LogoMark', vars: ['--logo-background', '--logo-accent', '--logo-text'] },
  ]);
  assert.equal(ok, true);
  assert.ok(
    messages.some((message) =>
      message.startsWith('Richtung a: LogoMark nutzt --logo-background, --logo-accent, --logo-text'),
    ),
    messages.join('\n'),
  );
});

test('passes the tomflix logo a once LogoMark declares its colours on its own host', (context) => {
  const { messages } = readyOf(context)(LOGO_A_OWN);

  assert.notEqual(LOGO_A_OWN, LOGO_A_UNSET);
  assert.deepEqual(unsetPieceVarsOf(LOGO_A_OWN), []);
  assert.ok(!messages.some((message) => message.includes('LogoMark nutzt')), messages.join('\n'));
});

test('a fallback, a product token, a host binding or an own declaration on any selector sets the var', () => {
  assert.deepEqual(
    unsetPieceVarsOf(piece(':host { color: var(--tone, red); background: var(--et-surface-background); }')),
    [],
  );
  assert.deepEqual(unsetPieceVarsOf(piece('span { --tone: red; } :host { color: var(--tone); }')), []);
  assert.deepEqual(
    unsetPieceVarsOf(piece(':host { color: var(--tone); }', "host: { '[style.--tone]': 'tone' }, ")),
    [],
  );
  assert.deepEqual(unsetPieceVarsOf(piece(':host { color: var(--tone); }')), [{ piece: 'Badge', vars: ['--tone'] }]);
});

test('reads only the piece own decorator, not a helper component above it', () => {
  const source =
    "import { Component } from '@angular/core';\n" +
    "@Component({ selector: 'et-dot', template: '', styles: `:host { --dot: red; }` }) class Dot {}\n" +
    "@Component({ selector: 'et-badge', imports: [Dot], template: '<et-dot />', styles: `:host { color: var(--dot); }` })\n" +
    'export class Badge {}';

  assert.deepEqual(unsetPieceVarsOf(source), [{ piece: 'Badge', vars: ['--dot'] }]);
});
