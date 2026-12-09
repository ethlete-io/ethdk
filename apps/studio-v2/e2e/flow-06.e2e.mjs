import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { containerWidthsOf } from '../server/container-widths.mts';
import { designRootOf, partHashOf } from '../server/sketch-actions.mts';

const widthsCase = 'each user of a merged part gives the width of the container it lives in';
const { values } = parseArgs({ options: { case: { type: 'string' }, workers: { type: 'string' } } });
if (values.case && values.case !== widthsCase) throw new Error(`Unknown Flow 06 case: ${values.case}`);

const product = 'tomflix';
const part = 'components/film-card';
const hosts = {
  'components/film-hero': '<section><h1>Im Fokus</h1><div style="width: 960px"><et-test-film-card /></div></section>',
  'components/film-rail': '<section><h2>Neu</h2><div style="width: 320px"><et-test-film-card /></div></section>',
  'components/film-teaser': '<section><p>Bald</p>@if (shown) {<et-test-film-card />}</section>',
};

const seed = (designRoot, project) => {
  const merged = {};
  const write = (name, source) => {
    const dir = join(designRoot, product, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'direction.component.ts'), source);
    merged[name] = { hash: partHashOf(dir), variant: 'a', decidedBy: 'user', at: '2026-12-08T00:00:00.000Z' };
  };

  write(
    part,
    `import { Component } from '@angular/core';

@Component({ selector: 'et-test-film-card', template: '<article><h3>Die Nacht der Sterne</h3><p>8,5</p></article>' })
export class FilmCard {}

@Component({ selector: 'et-test-film-card-board', imports: [FilmCard], template: '<et-test-film-card />' })
export default class FilmCardBoard {}
`,
  );
  for (const [name, template] of Object.entries(hosts))
    write(
      name,
      `import { Component } from '@angular/core';
import { FilmCard } from '@design/${part}';

@Component({ selector: 'et-test-host-board', imports: [FilmCard], template: '${template}' })
export default class HostBoard {
  protected shown = false;
}
`,
    );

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

process.env['STUDIO_V2_SDK'] = '';
process.env['STUDIO_V2_WATCH'] = 'project';
const project = mkdtempSync(join(tmpdir(), 'studio-v2-flow06-'));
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

  const widths = await containerWidthsOf(designRoot, product, part);
  assert.deepEqual(
    [...widths].sort((a, b) => a.user.localeCompare(b.user)),
    [
      { user: 'components/film-hero', width: 960 },
      { user: 'components/film-rail', width: 320 },
      { user: 'components/film-teaser', width: null },
    ],
  );
  console.log(`PASS ${widthsCase}`);
} finally {
  await server?.close();
  rmSync(project, { recursive: true, force: true });
}
