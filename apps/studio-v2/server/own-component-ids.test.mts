import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as angularCore from '@angular/core';
import { ownComponentIds, withOwnComponentIds } from './own-component-ids.mts';

const compiled = readFileSync(
  new URL('./__fixtures__/typography-edit/direction.compiled.js.txt', import.meta.url),
  'utf8',
);

test('marks every component of the compiled typography part before its definition runs', () => {
  const own = withOwnComponentIds(compiled);

  assert.ok(own !== null);
  assert.equal(
    own
      .split('\n')
      .slice(1)
      .join('\n')
      .replaceAll(/^\tstatic \{ Object\.defineProperty.*\n/gmu, ''),
    compiled,
  );
  assert.equal(own.match(/^\tstatic \{ Object\.defineProperty.*\n\tstatic ɵcmp = /gmu)?.length, 3);
});

test('leaves code without a component alone', () => {
  assert.equal(withOwnComponentIds('export const fontBody = "serif";'), null);
});

const sdkDirection = `export class SdkButtonDirection {
	static ɵfac = function SdkButtonDirection_Factory(__ngFactoryType__) {
		return new (__ngFactoryType__ || SdkButtonDirection)();
	};
	static ɵcmp = /*@__PURE__*/ i0.ɵɵdefineComponent({
		type: SdkButtonDirection,
		selectors: [["et-variant-sdk-components-button-a"]],
		decls: 2,
		vars: 0,
		consts: [[1, "sdk-look-a"]],
		template: function SdkButtonDirection_Template(rf, ctx) {},
		encapsulation: 2
	});
}
`;

const defineOwn = (code: string) => {
  const own = withOwnComponentIds(code);

  assert.ok(own !== null);

  return new Function('i0', `${own.replace(/^export /gmu, '')}\nreturn SdkButtonDirection;`)(angularCore) as {
    ɵcmp: { id: string };
  };
};

test('the SDK sketch direction and its merged-v2 copy define without an NG0912 collision', (context) => {
  const warn = context.mock.method(console, 'warn', () => undefined);

  const sketch = defineOwn(sdkDirection);
  const mergedV2 = defineOwn(sdkDirection);

  assert.deepEqual(
    warn.mock.calls.map((call) => String(call.arguments[0])).filter((line) => line.includes('NG0912')),
    [],
  );
  assert.notEqual(sketch.ɵcmp.id, mergedV2.ɵcmp.id);
});

test('the plugin marks an inherited SDK component view, a virtual module outside the design folder', () => {
  const plugin = ownComponentIds();
  const transform = plugin.transform as (this: unknown, code: string, id: string) => { code: string } | null;
  const code = 'class StudioSdkUse {\n\tstatic ɵcmp = i0.ɵɵdefineComponent({});\n}';

  assert.match(transform.call({}, code, '\0studio-sdk:tomflix/components/button?lang.ts')?.code ?? '', /ɵetDesign/u);
  assert.equal(transform.call({}, code, '/repo/src/other.ts'), null);
});
