import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { designRootOf, readJson } from '../server/sketch-actions.mts';

const leavesFirstCase = 'a sub-sketch under the open page change merges first, alone';
const { values } = parseArgs({ options: { case: { type: 'string' }, workers: { type: 'string' } } });
if (values.case && values.case !== leavesFirstCase) throw new Error(`Unknown Flow 08 case: ${values.case}`);

const product = 'tomflix';
const page = 'pages/catalog';
const pageSketch = 'pages-catalog';
const leaf = 'components/filter-bar';
const leafSketch = 'components-filter-bar';
const childRefusal = 'Erst die Teile mergen';

const pieceBoard = (selector, name, template) => `import { Component } from '@angular/core';

@Component({ selector: '${selector}', template: '${template}' })
export class ${name} {}

@Component({ selector: '${selector}-board', imports: [${name}], template: '<${selector} />' })
export default class ${name}Board {}
`;

const seed = (project, designRoot) => {
  const pieces = {
    'components/rating-badge': pieceBoard('et-test-rating', 'RatingBadge', '<span>8,5</span>'),
    'components/genre-chip': pieceBoard('et-test-genre-chip', 'GenreChip', '<span>Drama</span>'),
  };
  for (const [part, source] of Object.entries(pieces)) {
    const dir = join(designRoot, product, part);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'direction.component.ts'), source);
  }
  writeFileSync(
    join(designRoot, product, 'merged.json'),
    JSON.stringify(Object.fromEntries(Object.keys(pieces).map((part) => [part, { variant: 'a', decidedBy: 'user' }]))),
  );
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } }),
  );
  const sdk = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdk, 'fesm2022'), { recursive: true });
  writeFileSync(join(sdk, 'package.json'), '{}');
  writeFileSync(join(sdk, 'fesm2022', 'ethlete-components.mjs'), '');
  execFileSync(process.execPath, [fileURLToPath(new URL('./flow-08-seed.mjs', import.meta.url)), project], {
    encoding: 'utf8',
  });
};

process.env['STUDIO_V2_SDK'] = '';
process.env['STUDIO_V2_WATCH'] = 'project';
const port = Number(process.env['STUDIO_V2_E2E_PORT'] ?? 8600);
const project = mkdtempSync(join(tmpdir(), 'studio-v2-flow08-'));
const designRoot = designRootOf(project);
const sketchFile = (sketch) => join(designRoot, product, 'sketches', sketch, 'sketch.json');
const agent = (...args) => {
  const run = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url)), ...args, '--project', project],
    { encoding: 'utf8', env: process.env },
  );
  assert.equal(run.status, 0, `agent ${args.join(' ')}\n${run.stdout}${run.stderr}`);

  return run.stdout;
};
const asTom = async (route, body) => {
  const response = await fetch(`http://127.0.0.1:${port}${route}`, {
    method: 'POST',
    body: JSON.stringify({ product, ...body }),
  });

  return { status: response.status, ...(await response.json()) };
};

let server;
try {
  seed(project, designRoot);
  process.env['STUDIO_V2_PROJECT'] = project;
  server = await createServer({
    configFile: fileURLToPath(new URL('../vite.config.mts', import.meta.url)),
    server: { host: '127.0.0.1', port, strictPort: true },
  });
  await server.listen();

  const noted = await asTom('/api/part-note', { part: page, text: 'Das muss lesbar werden' });
  assert.ok(noted.ok, `Tom's note on ${page}: ${JSON.stringify(noted)}`);
  const work = agent('wait', '--once', '--product', product);
  assert.ok(work.includes(`Note on the merged part ${product}/${page}`), work);
  agent('edit', '--product', product, '--part', page);
  const workOut = await asTom('/api/sub-sketch-mode', { sketch: pageSketch, mode: 'work-out' });
  assert.ok(workOut.ok, `Tom works the page change out: ${JSON.stringify(workOut)}`);
  const picked = await asTom('/api/pick', { sketch: pageSketch, direction: 'a' });
  assert.ok(picked.ok, `Tom picks direction a of the page change: ${JSON.stringify(picked)}`);

  agent('create', '--product', product, '--layer', 'components', '--name', 'filter-bar', '--parent', pageSketch);
  assert.equal(readJson(sketchFile(leafSketch)).parent?.sketch, pageSketch);

  const refused = await asTom('/api/merge', { sketch: pageSketch });
  assert.ok(
    !refused.ok && refused.status === 409 && refused.reason.includes(childRefusal) && refused.reason.includes(leaf),
    `the page merge waits for the open ${leaf}: ${JSON.stringify(refused)}`,
  );
  assert.ok(existsSync(sketchFile(pageSketch)), 'the refused page change stays open');

  const leafMode = await asTom('/api/sub-sketch-mode', { sketch: leafSketch, mode: 'work-out' });
  assert.ok(leafMode.ok, `Tom works ${leaf} out: ${JSON.stringify(leafMode)}`);
  const leafMerged = await asTom('/api/merge', { sketch: leafSketch });
  assert.ok(leafMerged.ok, `${leaf} merges alone while the page change is open: ${JSON.stringify(leafMerged)}`);
  assert.ok(readJson(join(designRoot, product, 'merged.json'))[leaf], `${leaf} is in merged.json`);
  assert.ok(existsSync(sketchFile(pageSketch)), 'the page change is still open after the leaf merge');

  const after = await asTom('/api/merge', { sketch: pageSketch });
  assert.ok(
    after.ok || !after.reason.includes(childRefusal),
    `after the leaf merge the page no longer waits for a part: ${JSON.stringify(after)}`,
  );
  console.log(`PASS ${leavesFirstCase}`);
} finally {
  await server?.close();
  rmSync(project, { recursive: true, force: true });
}
