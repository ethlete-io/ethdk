import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { layoutTicksOf } from '../server/layout-ticks.mts';
import { designRootOf, partHashOf } from '../server/sketch-actions.mts';

const ticksCase = 'frei ticks mark each layout switch of a part and a page, none for a fluid part';
const { values } = parseArgs({ options: { case: { type: 'string' }, workers: { type: 'string' } } });
if (values.case && values.case !== ticksCase) throw new Error(`Unknown layout ticks case: ${values.case}`);

const product = 'tomflix';
const cells = '<div class="cells"><p>A</p><p>B</p><p>C</p><p>D</p><p>E</p><p>F</p></div>';
const parts = {
  'components/switch-card': {
    template: cells,
    styles: `.cells { display: grid; grid-template-columns: 1fr; }
@container (min-width: 600px) { .cells { grid-template-columns: 1fr 1fr; } }
@container (min-width: 1024px) { .cells { grid-template-columns: 1fr 1fr 1fr; } }`,
  },
  'components/fluid-card': {
    template: '<article><h3>Die Nacht der Sterne</h3><p>8,5</p></article>',
    styles: 'article { display: flex; flex-direction: column; padding: 5%; }',
  },
  'pages/switch-page': {
    template: cells,
    styles: `.cells { display: flex; flex-direction: column; }
@media (min-width: 600px) { .cells { flex-direction: row; } }
@container (min-width: 1024px) { .cells { display: grid; grid-template-columns: 1fr 1fr 1fr; } }`,
  },
};

const seed = (designRoot, project) => {
  const merged = {};
  for (const [name, { template, styles }] of Object.entries(parts)) {
    const dir = join(designRoot, product, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'direction.component.ts'),
      `import { Component } from '@angular/core';

@Component({ selector: 'et-test-board', template: '${template}', styles: \`${styles}\` })
export default class Board {}
`,
    );
    merged[name] = { hash: partHashOf(dir), variant: 'a', decidedBy: 'user', at: '2026-12-09T00:00:00.000Z' };
  }

  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify(merged, null, 2));
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } }),
  );
  const sdk = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdk, 'fesm2022'), { recursive: true });
  writeFileSync(join(sdk, 'package.json'), '{}');
  writeFileSync(join(sdk, 'fesm2022', 'ethlete-components.mjs'), '');
};

const near = (actual, expected) =>
  assert.ok(
    actual?.length === expected.length && actual.every((tick, index) => Math.abs(tick - expected[index]) <= 1),
    `ticks ${JSON.stringify(actual)} are not ${JSON.stringify(expected)} +-1`,
  );

process.env['STUDIO_V2_SDK'] = '';
process.env['STUDIO_V2_WATCH'] = 'project';
const project = mkdtempSync(join(tmpdir(), 'studio-v2-layout-ticks-'));
const designRoot = designRootOf(project);
let server;
try {
  seed(designRoot, project);
  process.env['STUDIO_V2_PROJECT'] = project;
  server = await createServer({
    configFile: fileURLToPath(new URL('../vite.config.mts', import.meta.url)),
    server: { host: '127.0.0.1', port: 0 },
  });
  await server.listen();

  const switchCard = await layoutTicksOf(designRoot, product, { part: 'components/switch-card' }, 'container');
  assert.equal(switchCard?.from, 320);
  assert.equal(switchCard?.to, 1920);
  near(switchCard?.ticks, [600, 1024]);
  near((await layoutTicksOf(designRoot, product, { part: 'components/fluid-card' }, 'container'))?.ticks, []);
  near((await layoutTicksOf(designRoot, product, { part: 'pages/switch-page' }, 'page'))?.ticks, [600, 1024]);
  console.log(`PASS ${ticksCase}`);
} finally {
  await server?.close();
  rmSync(project, { recursive: true, force: true });
}
