import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptDirect, adoptOption } from './adopt.mjs';
import { keptIn } from './fixtures/kept-state.mjs';
import { PICKS, writeComponentPick, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { openDirectPathsOf } from './picks-in-turn.mjs';
import { newestRoundIn, startStateOf } from './product-state.mjs';

const filesOf = async (folder) =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(folder, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
        .filter((path) => !path.startsWith('start/'))
        .sort()
        .map(async (path) => [path, await readFile(join(folder, path), 'latin1')]),
    ),
  );

const CASES = PICKS.flatMap((one) => [
  {
    one,
    kind: 'section',
    id: one.section,
    own: `elements/${one.section}`,
    rounds: 'pages/start',
    alternative: 'fresh',
  },
  {
    one,
    kind: 'component',
    id: one.piece,
    own: `components/${one.piece}`,
    rounds: `components/${one.piece}`,
    alternative: 'nested',
  },
]);

for (const { one, kind, id, own, rounds, alternative } of CASES) {
  const component = kind === 'component';
  const isOwn = (round) => round.section === id && Boolean(round.component) === component && !round.after;
  const openIn = async (folder) => (await startStateOf(folder)).sectionRounds.filter(isOwn).map(({ number }) => number);
  const changeOf = (changeId) => ({ id: changeId, text: `${changeId}.`, pageId: 'start' });
  const html = `${own}/${id}.html`;

  const folderOf = async (t) => {
    const folder = await mkdtemp(join(tmpdir(), 'studio-direct-keeps-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    await (component ? writeComponentPick(folder, one) : writeSectionPick(folder, one, { replaces: true }));
    await startStateOf(folder);

    return folder;
  };

  const drawDirect = async (folder, number) => {
    const files = await filesOf(folder);
    const dir = `${rounds}/${id}-round-${number}`;
    await writeFiles(folder, {
      [`${dir}/direkt.json`]: JSON.stringify({ name: 'Direkt', why: 'Weil.', direct: true }),
      ...Object.fromEntries(
        ['html', 'css', 'component.ts'].flatMap((end) => {
          const text = files[`${own}/${id}.${end}`];

          return text === undefined
            ? []
            : [
                [
                  `${dir}/direkt.${end}`,
                  Buffer.from(text, 'latin1').toString() +
                    (end === 'html' ? `<p class="direkt">Direkt ${number}</p>` : ''),
                ],
              ];
        }),
      ),
    });
    const round = (await startStateOf(folder)).sectionRounds.find((each) => isOwn(each) && each.number === number);
    assert.equal(round?.direct, true);

    return { pageId: 'start', round, isOpen: false, change: changeOf(`direkt-${number}`) };
  };

  test(`${one.name}: a direct change of a ${kind} leaves its open round, a pick closes it, both are taken back`, async (t) => {
    const folder = await folderOf(t);
    const before = await filesOf(folder);
    assert.deepEqual(await openIn(folder), [1]);

    const beforeSecond = await keptIn(t, folder);
    assert.ok(await adoptDirect(folder, await drawDirect(folder, 2)));
    assert.deepEqual(await openIn(folder), [1]);
    assert.deepEqual(openDirectPathsOf(folder), []);
    const state = await startStateOf(folder);
    assert.equal(newestRoundIn(state, 'startseite', { kind, id }), 2);
    assert.match((await filesOf(folder))[html], /Direkt 2/u);

    const beforeThird = await keptIn(t, folder);
    assert.ok(await adoptDirect(folder, await drawDirect(folder, 3)));
    assert.deepEqual(await openIn(folder), [1]);
    const changed = await filesOf(folder);

    const pick = { step: 'startseite', section: id, component, round: 1, id: alternative, pageId: 'start' };
    const beforePick = await keptIn(t, folder);
    await adoptOption(folder, { ...pick, change: changeOf('gewaehlt') });
    assert.deepEqual(await openIn(folder), []);
    assert.deepEqual(openDirectPathsOf(folder), []);

    await beforePick();
    await startStateOf(folder);
    assert.deepEqual(await filesOf(folder), changed);
    assert.deepEqual(await openIn(folder), [1]);

    await beforeThird();
    await beforeSecond();
    await startStateOf(folder);
    assert.deepEqual(await filesOf(folder), before);
    assert.deepEqual(await openIn(folder), [1]);
  });

  test(`${one.name}: a direct change of a ${kind} brings no round back that a pick had closed`, async (t) => {
    const folder = await folderOf(t);
    await adoptOption(folder, {
      step: 'startseite',
      section: id,
      component,
      round: 1,
      id: alternative,
      pageId: 'start',
    });
    assert.deepEqual(await openIn(folder), []);
    assert.ok(await adoptDirect(folder, await drawDirect(folder, 2)));
    assert.deepEqual(await openIn(folder), []);
    assert.deepEqual(openDirectPathsOf(folder), []);
  });
}
