import assert from 'node:assert/strict';
import fs, { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { createServer } from 'vite';
import { tomflixWithGenreChipUsers } from './__fixtures__/tomflix-genre-chip-users.mts';
import { designRootOf, readJson } from './sketch-actions.mts';
import { beforeMergeOf, markAdaptationSeen, markUsersChecking, mergedChangeTextOf } from './sketch-checking.mts';
import { checkingLineOf } from '../src/app/progress/blocked-reason.mts';
import { readDesign, sketchStore } from './sketch-store.mts';

const sketchJsonOf = (designRoot: string, sketch: string) =>
  readFileSync(join(designRoot, 'tomflix', 'sketches', sketch, 'sketch.json'), 'utf8');

test('POST /api/merge returns success with a hint when a user sketch breaks after the part is written', async (t) => {
  const project = mkdtempSync(join(tmpdir(), 'studio-v2-checking-route-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const sdk = join(project, 'sdk');
  const productDir = join(designRootOf(sdk), 'sdk');
  const sketch = 'genre-chip';
  const part = 'components/genre-chip';
  const sketchDir = join(productDir, 'sketches', sketch);
  const userDir = join(productDir, 'sketches', 'film-card');
  const userJson = join(userDir, 'sketch.json');
  const mergedFile = join(productDir, 'merged.json');
  const writeSketch = (dir: string, target: string, source: string) => {
    mkdirSync(join(dir, 'a'), { recursive: true });
    writeFileSync(
      join(dir, 'sketch.json'),
      JSON.stringify({ target, status: 'ready', direction: { variant: 'a', decidedAt: '2026-12-08T11:00:00Z' } }),
    );
    writeFileSync(join(dir, 'a', 'direction.component.ts'), source);
  };
  writeSketch(sketchDir, part, 'export const genreChip = true;');
  writeSketch(userDir, 'components/film-card', "import '@design/components/genre-chip';");

  const server = await createServer({
    root: project,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
    plugins: [sketchStore(project, sdk)],
  });
  t.after(() => server.close());

  const http = createHttpServer(server.middlewares);
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  t.after(() => http.close());
  const { port } = http.address() as AddressInfo;

  const renameSync = fs.renameSync;
  const renameWithBrokenUser: typeof renameSync = (from, to) => {
    renameSync(from, to);
    // Break the user sketch after the merge has read it during child validation.
    if (to === mergedFile) writeFileSync(userJson, '{');
  };
  const rename = t.mock.method(fs, 'renameSync', renameWithBrokenUser);
  syncBuiltinESMExports();
  t.after(() => {
    rename.mock.restore();
    syncBuiltinESMExports();
  });

  const response = await fetch(`http://127.0.0.1:${port}/api/merge`, {
    method: 'POST',
    body: JSON.stringify({ product: 'sdk', sketch }),
  });
  const reply = (await response.json()) as { ok: boolean; hints?: string[] };

  assert.equal(readJson<Record<string, { variant: string }>>(mergedFile)[part]?.variant, 'a');
  assert.equal(
    readFileSync(join(productDir, part, 'direction.component.ts'), 'utf8'),
    'export const genreChip = true;',
  );
  assert.equal(existsSync(sketchDir), false);
  assert.equal(readFileSync(userJson, 'utf8'), '{');
  assert.equal(response.status, 200, JSON.stringify(reply));
  assert.equal(reply.ok, true);
  assert.match(reply.hints?.[0] ?? '', /Prüfen der nutzenden Skizzen fehlgeschlagen: SyntaxError/u);
});

test('merging genre-chip sets the ready sketch using it through film-card to checking', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);

  assert.deepEqual(markUsersChecking(designRoot, 'tomflix', 'components/genre-chip'), ['pages-watchlist']);
  assert.equal(JSON.parse(sketchJsonOf(designRoot, 'pages-watchlist')).status, 'checking');
  assert.equal(JSON.parse(sketchJsonOf(designRoot, 'pages-watchlist')).checkingFor.part, 'components/genre-chip');
});

test('a checking sketch names the merged part it is compared against, not that the agent works it out', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);

  const projectRoot = mkdtempSync(join(tmpdir(), 'checking-line-'));
  t.after(() => rmSync(projectRoot, { recursive: true, force: true }));
  mkdirSync(join(projectRoot, '.ethlete'));
  symlinkSync(designRoot, join(projectRoot, '.ethlete', 'design'));

  markUsersChecking(designRoot, 'tomflix', 'components/genre-chip');
  const summary = readDesign(projectRoot).sketches.find(({ id }) => id === 'pages-watchlist');

  assert.deepEqual(summary?.checkingFor, ['components/genre-chip']);
  assert.equal(
    checkingLineOf(summary.checkingFor),
    'prüft: components/genre-chip wurde gemergt, Studio vergleicht, der Agent passt an',
  );
});

test('the merging direction of a sketch set to checking is kept as the before of its adaptation', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);
  const sketchDir = join(designRoot, 'tomflix', 'sketches', 'pages-watchlist');
  const direction = readFileSync(join(sketchDir, 'b', 'direction.component.ts'), 'utf8');

  markUsersChecking(designRoot, 'tomflix', 'components/genre-chip');
  writeFileSync(join(sketchDir, 'b', 'direction.component.ts'), 'adapted');

  assert.equal(readFileSync(join(sketchDir, 'b.before', 'direction.component.ts'), 'utf8'), direction);
});

test('sketches that do not use the merged part or are not ready stay untouched', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);
  const untouched = ['pages-start', 'components-genre-filter', 'components-genre-label'];
  const before = untouched.map((sketch) => sketchJsonOf(designRoot, sketch));

  markUsersChecking(designRoot, 'tomflix', 'components/genre-chip');

  assert.deepEqual(
    untouched.map((sketch) => sketchJsonOf(designRoot, sketch)),
    before,
  );
});

test('seeing an adapted sketch makes it ready again without its recheck and its kept before', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);
  const sketchDir = join(designRoot, 'tomflix', 'sketches', 'pages-watchlist');

  markUsersChecking(designRoot, 'tomflix', 'components/genre-chip');
  assert.equal(markAdaptationSeen(designRoot, 'tomflix', 'pages-watchlist').ok, false);

  const checking = JSON.parse(sketchJsonOf(designRoot, 'pages-watchlist'));
  const recheck = { changed: ['Grundfall'], unresolved: [], checkedAt: 'x', adaptedAt: 'y' };
  writeFileSync(join(sketchDir, 'sketch.json'), JSON.stringify({ ...checking, recheck }));

  assert.deepEqual(markAdaptationSeen(designRoot, 'tomflix', 'pages-watchlist'), { ok: true });

  const seen = JSON.parse(sketchJsonOf(designRoot, 'pages-watchlist'));
  assert.equal(seen.status, 'ready');
  assert.equal(seen.recheck, undefined);
  assert.equal(seen.checkingFor, undefined);
  assert.equal(existsSync(join(sketchDir, 'b.before')), false);
});

test('the adapt text of a checking sketch names the merged change, its note and the part diff', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);
  const chipFile = join(designRoot, 'tomflix', 'components/genre-chip', 'direction.component.ts');
  const changeDir = join(designRoot, 'tomflix', 'sketches', 'components-genre-chip.change');
  const board = (key: string) => `\nexport const board = 'et-variant-tomflix-components-genre-chip-${key}';\n`;
  const chip = readFileSync(chipFile, 'utf8');

  writeFileSync(chipFile, chip + board('d'));

  mkdirSync(join(changeDir, 'a'), { recursive: true });
  mkdirSync(join(designRoot, 'tomflix', 'comments'), { recursive: true });
  writeFileSync(join(changeDir, 'a', 'direction.component.ts'), chip);
  writeFileSync(join(designRoot, 'tomflix', 'comments', 'n1.json'), JSON.stringify({ text: 'Chip braucht mehr Luft' }));
  writeFileSync(
    join(designRoot, 'tomflix', 'comments', 'n0.json'),
    JSON.stringify({
      text: 'Notiz eines alten Chip-Sketches',
      sketch: { target: 'components/genre-chip', createdAt: 'old' },
    }),
  );
  writeFileSync(
    join(changeDir, 'sketch.json'),
    JSON.stringify({
      target: 'components/genre-chip',
      createdAt: 'new',
      direction: { variant: 'a', decidedAt: 'x' },
      variantInfo: { a: { description: 'Mehr Innenabstand im Chip' } },
      change: { part: 'components/genre-chip', notes: ['n1'] },
    }),
  );

  const pending = beforeMergeOf(designRoot, 'tomflix', 'components-genre-chip.change');
  writeFileSync(chipFile, chip.replace('padding: 4px 6px;', 'padding: 6px 10px;') + board('a'));
  markUsersChecking(designRoot, 'tomflix', 'components/genre-chip', writeFileSync, pending);

  const sketchDir = join(designRoot, 'tomflix', 'sketches', 'pages-watchlist');
  const text = mergedChangeTextOf(sketchDir, JSON.parse(sketchJsonOf(designRoot, 'pages-watchlist')));

  assert.match(text, /Mehr Innenabstand im Chip/u);
  assert.match(text, /Chip braucht mehr Luft/u);
  assert.doesNotMatch(text, /alten Chip-Sketches/u);
  assert.doesNotMatch(text, /genre-chip-[ad]'/u);
  assert.match(text, /-\s+padding: 4px 6px;/u);
  assert.match(text, /\+\s+padding: 6px 10px;/u);
});

test('the before of a checking sketch renders on the old base: its imports reach the part as it was', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);
  const chipFile = join(designRoot, 'tomflix', 'components/genre-chip', 'direction.component.ts');
  const chip = readFileSync(chipFile, 'utf8');
  const changeDir = join(designRoot, 'tomflix', 'sketches', 'components-genre-chip.change');

  mkdirSync(join(changeDir, 'a'), { recursive: true });
  writeFileSync(join(changeDir, 'a', 'direction.component.ts'), chip);
  writeFileSync(
    join(changeDir, 'sketch.json'),
    JSON.stringify({ target: 'components/genre-chip', direction: { variant: 'a', decidedAt: 'x' } }),
  );

  const pending = beforeMergeOf(designRoot, 'tomflix', 'components-genre-chip.change');
  writeFileSync(chipFile, chip.replace('padding: 4px 6px;', 'padding: 6px 10px;'));
  markUsersChecking(designRoot, 'tomflix', 'components/genre-chip', writeFileSync, pending);

  const importedFile = (file: string, part: string) => {
    const path = new RegExp(`from '(\\.[^']*${part.split('/')[1]}/direction\\.component)'`, 'u').exec(
      readFileSync(file, 'utf8'),
    )?.[1];

    assert.ok(path, `${file} imports ${part} relatively`);

    return join(dirname(file), `${path}.ts`);
  };
  const before = join(designRoot, 'tomflix', 'sketches', 'pages-watchlist', 'b.before', 'direction.component.ts');
  const oldChip = importedFile(importedFile(before, 'components/film-card'), 'components/genre-chip');

  assert.match(readFileSync(oldChip, 'utf8'), /padding: 4px 6px;/u);
  assert.match(
    readFileSync(join(designRoot, 'tomflix', 'sketches', 'pages-watchlist', 'b', 'direction.component.ts'), 'utf8'),
    /'@design\/components\/film-card'/u,
  );
});

test('a second merge of another part the checking sketch uses names both parts, both changes and both diffs', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);
  const product = join(designRoot, 'tomflix');
  const sketchDir = join(product, 'sketches', 'pages-watchlist');
  const mergeChange = (part: string, description: string, from: string, to: string) => {
    const file = join(product, part, 'direction.component.ts');
    const source = readFileSync(file, 'utf8');
    const changeDir = join(product, 'sketches', `${part.replace('/', '-')}.change`);

    mkdirSync(join(changeDir, 'a'), { recursive: true });
    writeFileSync(join(changeDir, 'a', 'direction.component.ts'), source);
    writeFileSync(
      join(changeDir, 'sketch.json'),
      JSON.stringify({
        target: part,
        direction: { variant: 'a', decidedAt: 'x' },
        variantInfo: { a: { description } },
      }),
    );

    const pending = beforeMergeOf(designRoot, 'tomflix', `${part.replace('/', '-')}.change`);
    writeFileSync(file, source.replace(from, to));

    return markUsersChecking(designRoot, 'tomflix', part, writeFileSync, pending);
  };

  assert.deepEqual(
    mergeChange('components/genre-chip', 'Mehr Innenabstand im Chip', 'padding: 4px 6px;', 'padding: 6px 10px;'),
    ['pages-watchlist'],
  );
  assert.deepEqual(mergeChange('components/film-card', 'Titel als h2', '<h3>Film</h3>', '<h2>Film</h2>'), [
    'pages-watchlist',
  ]);

  const json = JSON.parse(sketchJsonOf(designRoot, 'pages-watchlist'));
  const text = mergedChangeTextOf(sketchDir, json);

  assert.equal(json.status, 'checking');
  assert.deepEqual(
    [json.checkingFor.part, ...json.checkingFor.also.map(({ part }: { part: string }) => part)],
    ['components/genre-chip', 'components/film-card'],
  );
  assert.match(text, /Mehr Innenabstand im Chip/u);
  assert.match(text, /Titel als h2/u);
  assert.match(text, /\+\s+padding: 6px 10px;/u);
  assert.match(text, /\+.*<h2>Film<\/h2>/u);

  const before = readFileSync(join(sketchDir, 'b.before', 'direction.component.ts'), 'utf8');
  const filmCardPath = /from '(\.[^']*film-card\/direction\.component)'/u.exec(before)?.[1];

  assert.ok(filmCardPath);
  assert.match(
    readFileSync(join(sketchDir, 'b.before', `${filmCardPath}.ts`), 'utf8'),
    /<h3>Film<\/h3>[\s\S]*from '\.[^']*genre-chip\/direction\.component'|from '\.[^']*genre-chip\/direction\.component'[\s\S]*<h3>Film<\/h3>/u,
  );
});
