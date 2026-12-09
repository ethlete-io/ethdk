import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-b1413-config-'));
const script = fileURLToPath(new URL('./sketch-agent.mjs', import.meta.url));

const partSource = (selector, template, styles, piece) => `import { Component } from '@angular/core';
${piece ? `@Component({ selector: '${piece}', template: \`${template}\`, styles: \`${styles}\` })\nexport class Piece {}\n` : ''}
@Component({ selector: '${selector}', template: \`${piece ? `<${piece}>x</${piece}>` : template}\`, ${piece ? 'imports: [Piece], ' : ''}styles: \`${piece ? ':host { display: block; }' : styles}\` })
export default class DirectionComponent {}
`;

test('merging elements/label names components/card, which still carries the label rule as .caps', (t) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-b1413-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const product = join(project, '.ethlete', 'design', 'app-a');
  const write = (part, source) => {
    mkdirSync(join(product, part), { recursive: true });
    writeFileSync(join(product, part, 'direction.component.ts'), source);
  };
  write(
    'elements/label',
    partSource(
      'et-app-a-label-board',
      '<span class="label"><ng-content /></span>',
      '.label { display: inline-flex; font-size: 1.2rem; font-weight: 500; letter-spacing: 0.2em; text-transform: uppercase; }',
      'et-app-a-label',
    ),
  );
  write(
    'components/card',
    partSource(
      'et-app-a-card-board',
      '<article><p class="caps">Kicker</p><h2>Title</h2></article>',
      '.caps { font-size: 1.2rem; font-weight: 500; letter-spacing: 0.2em; text-transform: uppercase; } h2 { margin: 0; }',
    ),
  );
  const at = '2026-12-09T21:00:00.000Z';
  writeFileSync(
    join(product, 'merged.json'),
    JSON.stringify({
      'components/card': { variant: 'a', round: 'r1', decidedBy: 'user', at },
      'elements/label': { variant: 'a', round: 'r1', decidedBy: 'user', at: '2026-12-09T21:05:00.000Z' },
    }),
  );

  const open = spawnSync(process.execPath, [script, 'open', '--product', 'app-a'], { cwd: project, encoding: 'utf8' });
  assert.equal(open.status, 0, open.stderr);
  const line = open.stdout.split('\n').find((entry) => entry.includes('components/card') && /label/u.test(entry));
  assert.ok(line, `open names no copy of elements/label:\n${open.stdout}`);
  assert.match(line, /\.caps/u);
});
