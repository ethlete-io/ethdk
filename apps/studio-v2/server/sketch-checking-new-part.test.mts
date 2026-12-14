import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readJson, type SketchJson } from './sketch-actions.mts';
import { beforeMergeOf, markUsersChecking } from './sketch-checking.mts';

const fixture = fileURLToPath(new URL('../e2e/fixture-hoerbar-8-folge/.ethlete/design/', import.meta.url));

test('the before of a page loads after its new part is merged for the first time (hoerbar-8 main-navigation)', (t) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-new-part-before-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  cpSync(fixture, designRoot, { recursive: true });

  const product = join(designRoot, 'hoerbar');
  const part = 'components/main-navigation';
  const partDir = join(product, part);
  const subDir = join(product, 'sketches', 'components-main-navigation');
  const pageDir = join(product, 'sketches', 'pages-folge');
  const pageJson = join(pageDir, 'sketch.json');

  mkdirSync(subDir, { recursive: true });
  renameSync(partDir, join(subDir, 'a'));
  writeFileSync(
    join(subDir, 'sketch.json'),
    JSON.stringify({ target: part, parent: 'pages-folge', direction: { variant: 'a', decidedAt: 'x' } }),
  );
  rmSync(join(pageDir, 'a.before'), { recursive: true });
  writeFileSync(
    pageJson,
    JSON.stringify({ ...readJson<SketchJson>(pageJson), checkingFor: undefined, status: 'ready' }),
  );

  const pending = beforeMergeOf(designRoot, 'hoerbar', 'components-main-navigation');
  cpSync(join(subDir, 'a'), partDir, { recursive: true });
  assert.deepEqual(markUsersChecking(designRoot, 'hoerbar', part, writeFileSync, pending), ['pages-folge']);

  const before = join(pageDir, 'a.before', 'direction.component.ts');
  const source = readFileSync(before, 'utf8');
  const relativeImports = [...source.matchAll(/from '(\.[^']*)'/gu)].map(([, path = '']) => path);

  for (const path of relativeImports) {
    assert.ok(existsSync(`${resolve(dirname(before), path)}.ts`), `a.before imports ${path}, which is missing`);
  }
  assert.match(source, /from '@design\/components\/main-navigation'/u);
});
