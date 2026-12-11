import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const SDK_BUNDLE_FIXTURE = `
const CHECK_ICON = {
	name: "et-check",
	data: \`<svg/>\`
};
const CHEVRON_ICON = {
	name: "et-chevron",
	data: \`<svg/>\`
};
const STAR_ICON = {
	name: "et-star",
	data: \`<svg/>\`
};
class SelectOptionComponent {
	static ɵcmp = i0.ɵɵngDeclareComponent({ minVersion: "17.0.0", version: "21.0.0", type: SelectOptionComponent, isStandalone: true, selector: "et-select-option", providers: [provideIcons(CHECK_ICON)], template: "<i etIcon=\\"et-check\\"></i>" });
}
i0.ɵɵngDeclareClassMetadata({ type: SelectOptionComponent });
class SelectComponent {
	static ɵcmp = i0.ɵɵngDeclareComponent({ minVersion: "17.0.0", version: "21.0.0", type: SelectComponent, isStandalone: true, selector: "et-select", providers: [provideIcons(CHEVRON_ICON)], template: "<et-select-option />", dependencies: [{
				kind: "component",
				type: SelectOptionComponent,
				selector: "et-select-option"
			}] });
}
i0.ɵɵngDeclareClassMetadata({ type: SelectComponent });
class ButtonComponent {
	static ɵcmp = i0.ɵɵngDeclareComponent({ minVersion: "17.0.0", version: "21.0.0", type: ButtonComponent, isStandalone: true, selector: "[et-button]", template: "<ng-content />" });
}
i0.ɵɵngDeclareClassMetadata({ type: ButtonComponent });
const SELECT_IMPORTS = [SelectComponent, SelectOptionComponent];
`;

/** A project with the SDK bundle fixture installed and each `parts` source merged; `themes` marks a theme part. */
export const sdkProject = (parts: Record<string, string>) => {
  const root = mkdtempSync(join(tmpdir(), 'sdk-use-'));
  const designRoot = join(root, '.ethlete', 'design');
  const sdkDir = join(root, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdkDir, 'fesm2022'), { recursive: true });
  writeFileSync(join(sdkDir, 'package.json'), '{ "name": "@ethlete/components", "version": "0.0.0" }');
  writeFileSync(join(sdkDir, 'fesm2022', 'ethlete-components.mjs'), SDK_BUNDLE_FIXTURE);
  writeFileSync(join(root, 'package.json'), '{ "name": "sdk-use-project", "private": true }');

  for (const [part, source] of Object.entries(parts)) {
    mkdirSync(join(designRoot, 'shop', part), { recursive: true });
    writeFileSync(join(designRoot, 'shop', part, 'direction.component.ts'), source);
  }
  writeFileSync(
    join(designRoot, 'shop', 'merged.json'),
    JSON.stringify(Object.fromEntries(Object.keys(parts).map((part) => [part, { variant: 'a' }]))),
  );

  return { designRoot, remove: () => rmSync(root, { recursive: true, force: true }) };
};

export const partSource = (imports: string[], template: string, extra = '') =>
  [
    "import { Component } from '@angular/core';",
    imports.length ? `import { ${imports.join(', ')} } from '@ethlete/components';` : '',
    extra,
    `@Component({ selector: 'shop-part', imports: [${imports.join(', ')}], template: \`${template}\` })`,
    'export default class Part {}',
    '',
  ].join('\n');
