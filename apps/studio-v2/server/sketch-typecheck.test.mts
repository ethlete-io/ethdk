import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { assetFileOf } from './project-assets.mts';
import { templateErrorsOf, typeErrorsOf, unusedImportsOf } from './sketch-typecheck.mts';

const productFixture = (context: import('node:test').TestContext, source: string) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-assets-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));

  const product = join(root, '.ethlete', 'design', 'app');
  const direction = join(product, 'sketches', 'card', 'a', 'direction.component.ts');
  mkdirSync(join(product, 'assets'), { recursive: true });
  mkdirSync(join(product, 'sketches', 'card', 'a'), { recursive: true });
  writeFileSync(join(product, 'assets', 'poster.webp'), 'x');
  writeFileSync(direction, source);

  return { direction };
};

test('an @assets import of a file in the product assets folder type-checks', (context) => {
  const { direction } = productFixture(
    context,
    "import poster from '@assets/poster.webp';\nexport const url: string = poster;\n",
  );

  assert.deepEqual([...typeErrorsOf([direction])], []);
  assert.equal(assetFileOf('@assets/poster.webp?raw', direction)?.endsWith('assets/poster.webp'), true);
});

test('an @assets import of a missing file is refused', (context) => {
  const { direction } = productFixture(
    context,
    "import poster from '@assets/gone.webp';\nexport const url: string = poster;\n",
  );

  assert.match(typeErrorsOf([direction]).get(direction) ?? '', /@assets\/gone\.webp/u);
});

test('an @design-system import type-checks as Studio resolves it', (context) => {
  const { direction } = productFixture(
    context,
    "import { forceInteraction } from '@design-system';\nexport const force: unknown = forceInteraction;\n",
  );

  assert.deepEqual([...typeErrorsOf([direction])], []);
});

const chipStrip = (genres: string) => `import { Component, input } from '@angular/core';

@Component({ selector: 'et-app-genre-chip', template: \`<span>{{ genre().name }} {{ genre().count }}</span>\` })
export class GenreChip {
  readonly genre = input.required<{ name: string; count: number }>();
}

@Component({
  selector: 'et-variant-app-card-a',
  template: \`
    @for (genre of genres; track $index) {
      <et-app-genre-chip [genre]="genre" />
    }
  \`,
  imports: [GenreChip],
})
export default class DirectionComponent {
  protected readonly genres = ${genres};
}
`;

test('a string bound into an object input of an embedded piece is a template error (Flow 09 ffc)', (context) => {
  const { direction } = productFixture(context, chipStrip("['Drama', 'Krimi']"));

  assert.deepEqual(templateErrorsOf([direction]).get(direction), [
    "in Zeile 12: Type 'string' is not assignable to type '{ name: string; count: number; }'.",
  ]);
});

test('the same piece bound with its input type has no template error', (context) => {
  const { direction } = productFixture(context, chipStrip("[{ name: 'Drama', count: 42 }]"));

  assert.deepEqual([...templateErrorsOf([direction])], []);
});

const buttonImport = (template: string) => `import { Component } from '@angular/core';

@Component({ selector: 'et-app-button', template: \`<button>x</button>\` })
export class ButtonComponent {}

@Component({ selector: 'et-app-other', template: \`<i>x</i>\` })
export class OtherComponent {}

@Component({
  template: \`${template}\`,
  imports: [ButtonComponent, OtherComponent],
})
export default class DirectionComponent {}
`;

test('an import the template does not use is reported by name', (context) => {
  const { direction } = productFixture(context, buttonImport('<et-app-other />'));

  assert.deepEqual(unusedImportsOf([direction]).get(direction), ['ButtonComponent']);
});

test('an import the template uses is not reported', (context) => {
  const { direction } = productFixture(context, buttonImport('<et-app-button /><et-app-other />'));

  assert.deepEqual([...unusedImportsOf([direction])], []);
});

const sampleFixture = (context: import('node:test').TestContext, files: Record<string, string>) => {
  const { direction } = productFixture(context, files['direction'] ?? '');
  const product = join(direction, '..', '..', '..', '..');
  const own: Record<string, string> = {
    'sample-data/media/1917.webp': 'x',
    'sample-data/shapes.ts': 'export type Film = { title: string; poster: string };\n',
    ...files,
  };

  for (const [path, text] of Object.entries(own)) {
    if (path === 'direction') continue;
    mkdirSync(join(product, path, '..'), { recursive: true });
    writeFileSync(join(product, path), text);
  }

  return { direction };
};

test('a part importing a sample poster is refused at its import line', (context) => {
  const { direction } = sampleFixture(context, {
    direction:
      "export const title = 'Film';\nimport poster from '../../../sample-data/media/1917.webp?url';\nexport const url: string = poster;\n",
  });

  assert.match(typeErrorsOf([direction]).get(direction) ?? '', /^in Zeile 2: .*sample-data\/media\/1917\.webp/u);
});

test('a helper importing a sample poster through @assets is refused for the part that imports it', (context) => {
  const { direction } = sampleFixture(context, {
    direction: "import { poster } from './poster';\nexport const url: string = poster;\n",
    'sketches/card/a/poster.ts': "export { default as poster } from '@assets/../sample-data/media/1917.webp';\n",
  });

  assert.match(
    typeErrorsOf([direction]).get(direction) ?? '',
    /^in poster\.ts Zeile 1: .*sample-data\/media\/1917\.webp/u,
  );
});

test('a type import of a sample shape from @samples type-checks', (context) => {
  const { direction } = sampleFixture(context, {
    direction:
      "import type { Film } from '@samples';\nimport poster from '@assets/poster.webp';\nexport const film: Film = { title: '1917', poster };\n",
  });

  assert.deepEqual([...typeErrorsOf([direction])], []);
});
