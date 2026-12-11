import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { forgetStudioUrl, recordStudioUrl } from '../server/cell-picture.mts';
import { sketchDirOf } from '../server/sketch-actions.mts';
import { describeDirection } from './commands/ready.mjs';

const captured = JSON.parse(
  readFileSync(new URL('./fixtures/tomflix-b1283-pages-start-a-cell.json', import.meta.url), 'utf8'),
);
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

test('describe names the duplicate track key and the broken posters of the real pages/start cell', async (t) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'cell-problems-'));
  const sketchDir = sketchDirOf(designRoot, 'tomflix', 'pages-start');
  mkdirSync(join(sketchDir, 'a'), { recursive: true });
  writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), 'export default class DirectionComponent {}\n');
  writeFileSync(
    join(sketchDir, 'sketch.json'),
    JSON.stringify({ target: 'pages/start', status: 'in progress', variantInfo: { a: { round: 'r1' } } }),
  );
  const directionModule = `/@fs${join(sketchDir, 'a', 'direction.component.ts')}`;
  const server = createServer((request, reply) => {
    if (request.url === '/')
      return reply
        .setHeader('content-type', 'text/html')
        .end(
          `<!doctype html><body><section data-round>${captured.cell}</section>` +
            `<script type="module" src="${directionModule}?import"></script>`,
        );
    if (request.url?.startsWith(directionModule))
      return reply
        .setHeader('content-type', 'text/javascript')
        .end(
          `function DirectionComponent_Template() { console.warn(${JSON.stringify(captured.warning)}); }\nDirectionComponent_Template();\n`,
        );
    return reply.setHeader('content-type', 'image/png').end(PIXEL);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  recordStudioUrl(designRoot, server.address());
  const printed = t.mock.method(console, 'log', () => undefined);
  t.after(() => {
    server.close();
    forgetStudioUrl(designRoot);
    rmSync(designRoot, { recursive: true, force: true });
  });

  await describeDirection({
    designRoot,
    product: 'tomflix',
    sketch: 'pages-start',
    direction: 'a',
    description: 'Kinofoyer.',
    cost: 'Fünf Bausteine.',
  });

  const output = printed.mock.calls.map(({ arguments: [line] }) => String(line)).join('\n');
  assert.match(output, /Problem in cell a: .*NG0955.*"Chihiros Reise ins Zauberland" at index "0" and "6"/u);
  assert.match(output, /Problem in cell a: kaputtes Bild <img alt="Plakat: Chihiros Reise ins Zauberland">/u);
  assert.match(output, /Problem in cell a: kaputtes Bild <img alt="Plakat: undefined">/u);
});
