import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { designRootOf, emptyDirectionSource, sketchDirOf, writeFileMaking as write } from './sketch-actions.mts';
import { readDesign } from './sketch-store.mts';

const product = 'tomflix';

const source = (host: string, css = '') =>
  `import { Component } from '@angular/core';\n\n@Component({ selector: 'et-x', template: \`<p>x</p>\`, styles: \`:host { ${host} } ${css}\` })\nexport default class X {}\n`;

test('a change sketch of foundations/spacing lists every merged part that reads --et-spacing and hands the direction its value', (t) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-token-users-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const designRoot = designRootOf(project);
  const change = sketchDirOf(designRoot, product, 'foundations-spacing');

  write(
    join(designRoot, product, 'merged.json'),
    JSON.stringify({
      'foundations/spacing': { variant: 'a' },
      'components/poster-card': { variant: 'a' },
      'components/badge': { variant: 'a' },
    }),
  );
  write(join(designRoot, product, 'foundations/spacing/direction.component.ts'), source('--et-spacing: 0.4rem;'));
  write(
    join(designRoot, product, 'components/poster-card/direction.component.ts'),
    source('display: block;', '.card { gap: calc(var(--et-spacing) * 2); }'),
  );
  write(join(designRoot, product, 'components/badge/direction.component.ts'), emptyDirectionSource('et-badge'));
  write(
    join(change, 'sketch.json'),
    JSON.stringify({
      target: 'foundations/spacing',
      status: 'ready',
      createdAt: '2026-12-12T10:00:00.000Z',
      change: { part: 'foundations/spacing', notes: [] },
      variantInfo: { a: { round: 'r1' } },
      rounds: [{ key: 'r1' }],
    }),
  );
  write(join(change, 'a', 'direction.component.ts'), source('--et-spacing: 0.5rem;'));

  const direction = readDesign(project).sketches.find(({ id }) => id === 'foundations-spacing')?.directions[0];

  assert.deepEqual(
    direction?.users?.map(({ part }) => part),
    ['components/poster-card'],
  );
  assert.equal(direction?.scale?.['--et-spacing'], '0.5rem');
});
