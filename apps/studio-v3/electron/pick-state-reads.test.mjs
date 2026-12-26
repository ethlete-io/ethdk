import assert from 'node:assert/strict';
import fsPromises, { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { adoptOption } from './adopt.mjs';
import { goToState } from './state-steps.mjs';
import { keepState } from './states.mjs';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { replaceFiles } from './start-page-replace.mjs';

const STATE_ONLY = join('foundations', 'icons', 'icons.json');

const productOf = async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'pick-state-reads-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, '.ethlete/design/lagerleitstand');
  await mkdir(folder, { recursive: true });
  const [pick] = PICKS;
  await writeSectionPick(folder, pick, { replaces: true });

  return { folder, section: pick.section };
};

const stateReadsIn = async (t, run) => {
  const { readFile: original } = fsPromises;
  let reads = 0;
  const mocked = t.mock.method(fsPromises, 'readFile', (path, ...rest) => {
    if (String(path).endsWith(STATE_ONLY)) reads += 1;

    return original(path, ...rest);
  });
  syncBuiltinESMExports();
  try {
    await run();
  } finally {
    mocked.mock.restore();
    syncBuiltinESMExports();
  }

  return reads;
};

const filesOf = async (folder) => {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));

  return Object.fromEntries(await Promise.all(paths.sort().map(async (path) => [path, await readFile(path, 'utf8')])));
};

const pickOf = (section) => ({
  change: { id: 'pick', text: 'Übernommen', pageId: 'start', pick: true, forAgent: {} },
  step: 'startseite',
  round: 1,
  id: 'fresh',
  section,
  pageId: 'start',
});

test('a pick reads the whole state once and the way back never, and both leave every source a full read writes', async (t) => {
  const { folder, section } = await productOf(t);
  await startStateOf(folder);
  const states = join(folder, '../../../states');
  const { id } = await keepState(states, folder);

  assert.equal(await stateReadsIn(t, () => adoptOption(folder, pickOf(section))), 1);
  const picked = await filesOf(folder);
  await startStateOf(folder);
  assert.deepEqual(await filesOf(folder), picked);

  await keepState(states, folder);
  assert.equal(await stateReadsIn(t, () => goToState(states, folder, id)), 0);
  const undone = await filesOf(folder);
  await startStateOf(folder);
  assert.deepEqual(await filesOf(folder), undone);
});

test('an old layout round gets the source for a data set that a change adds or removes', async (t) => {
  const { folder } = await productOf(t);
  const round = join(folder, 'pages/start/layouts-round-1');
  await writeFile(join(round, 'a.json'), JSON.stringify({ name: 'A', why: 'Weil.', recommended: true }));
  await writeFile(
    join(round, 'a.html'),
    '<main>@for (row of termine2(); track $index) {<p>{{ row.titel }}</p>}</main>',
  );
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'start/adopted.json'), JSON.stringify({ startseite: 1 }));
  await startStateOf(folder);
  const source = join(round, 'a.component.ts');
  const without = await readFile(source, 'utf8');
  const page = await readFile(join(folder, 'pages/start/page.html'), 'utf8');
  const next = { 'pages/start/page.html': page };

  const set = { id: 'termine-2', name: 'Termine', fields: ['titel'], rows: [{ titel: 'Eins' }] };
  await replaceFiles(folder, { next: { ...next, 'data/termine-2.json': JSON.stringify(set) }, remove: [] });
  const added = await filesOf(folder);
  assert.notEqual(added[source], without);
  await startStateOf(folder);
  assert.deepEqual(await filesOf(folder), added);

  await replaceFiles(folder, { next, remove: ['data/termine-2.json'] });
  const removed = await filesOf(folder);
  await startStateOf(folder);
  assert.deepEqual(await filesOf(folder), removed);
});
