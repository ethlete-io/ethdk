import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { askAbout } from './fixtures/ask.mjs';
import { keptIn } from './fixtures/kept-state.mjs';
import { PICKS, writeComponentPick, writeSectionPick } from './fixtures/section-pick.mjs';
import { writeHeaderRound, writeSplitHeaderPage } from './fixtures/split-header.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-races-'));

after(() => rmSync(project, { recursive: true, force: true }));

const productWithPage = async (name) => {
  const folder = join(project, name);
  await writeSplitHeaderPage(folder);
  await writeHeaderRound(folder, 1);
  askAbout(folder, ['header']);

  return folder;
};
const pageDir = (folder) => join(folder, 'pages', 'start');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const adoptHeader = (folder, id) => adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id });

test('a round of a section nobody marked can be adopted and is settled', async () => {
  const folder = await productWithPage('unmarked');
  await adoptHeader(folder, 'b');

  assert.deepEqual(json(join(pageDir(folder), 'changes.json')), { settledAt: { header: 1 } });
});

const changeOf = (id) => ({ id, text: `${id}.`, pageId: 'start', pick: true, forAgent: {} });

for (const one of PICKS) {
  test(`${one.name}: a pick and its undo keep the mark the product got after the last copy`, async (t) => {
    const folder = join(project, `${one.name}-behind`, one.name);
    const copy = join(project, `${one.name}-behind-copy`, one.name);
    await writeSectionPick(folder, one, { replaces: true });
    cpSync(folder, copy, { recursive: true });
    const changes = join(pageDir(folder), 'changes.json');
    const late = { settledAt: { spaeter: 2 } };
    writeFileSync(changes, JSON.stringify(late));
    const back = await keptIn(t, folder);
    await adoptOption(copy, {
      into: folder,
      change: changeOf('wahl'),
      step: 'startseite',
      section: one.section,
      round: 1,
      id: 'like',
    });
    assert.deepEqual(json(changes).settledAt, { spaeter: 2, [one.section]: 1 });

    await back();
    assert.deepEqual(json(changes), late);
  });

  test(`${one.name}: a component the person asked for after the last copy is not forgotten by its pick`, async () => {
    const folder = join(project, `${one.name}-asked`, one.name);
    const copy = join(project, `${one.name}-asked-copy`, one.name);
    await writeComponentPick(folder, one);
    cpSync(folder, copy, { recursive: true });
    const changes = join(folder, 'components', one.piece, 'changes.json');
    writeFileSync(changes, JSON.stringify({ asked: [one.piece, 'marke'] }));
    await adoptOption(copy, {
      into: folder,
      change: changeOf('wahl'),
      step: 'startseite',
      section: one.piece,
      component: true,
      round: 1,
      id: 'nested',
    });
    assert.deepEqual(json(changes), { settledAt: { [one.piece]: 1 }, asked: ['marke'] });
  });
}
