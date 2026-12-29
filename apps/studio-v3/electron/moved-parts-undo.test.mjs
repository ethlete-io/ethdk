import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption, dropSection, moveSection } from './adopt.mjs';
import { keptIn } from './fixtures/kept-state.mjs';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';
import { storedFilesIn } from './fixtures/stored-files.mjs';
import { startStateOf } from './product-state.mjs';

const SOURCE = 'pages/start/page.component.ts';
const FURTHER = { kennzahlen: 'auftraege', fragen: 'anfrage' };
const change = { id: 'c1', text: 'neu', pageId: 'start' };
const pick = (product) =>
  adoptOption(product, {
    step: 'startseite',
    section: 'new-sections',
    round: 1,
    id: 'fresh',
    pageId: 'start',
    after: true,
    change,
  });
const CHANGES = {
  pick,
  removal: (product, section) => dropSection(product, section, 'start', change),
  'pick and a removal': async (product, section) => {
    await pick(product);
    await startStateOf(product);
    await dropSection(product, section, 'start', change);
  },
};

for (const one of PICKS)
  for (const [kind, apply] of Object.entries(CHANGES))
    test(`${one.name}: a ${kind} after a move is undone byte for byte, and so is the move`, async (t) => {
      const root = await mkdtemp(join(tmpdir(), 'studio-moved-parts-'));
      t.after(() => rm(root, { recursive: true, force: true }));
      const product = join(root, '.ethlete', 'design', 'produkt-a');
      const read = async () => {
        const { errors, page } = await startStateOf(product);
        assert.deepEqual([errors, page.component.error], [[], undefined]);

        return storedFilesIn(product, { wanted: /^(?:pages|elements|components|data)\//u, encoding: 'latin1' });
      };
      await writeSectionPick(product, one);
      const before = await read();
      const undoMove = await keptIn(t, product);

      await moveSection(product, one.section, { after: FURTHER[one.section] }, 'start', change);
      const moved = await read();
      assert.notEqual(moved['pages/start/page.html'], before['pages/start/page.html']);
      assert.equal(moved[SOURCE], before[SOURCE], 'a move alone leaves the source as it is');
      const undoChange = await keptIn(t, product);

      await apply(product, one.section);
      assert.notEqual((await read())[SOURCE], moved[SOURCE]);
      await undoChange();
      assert.deepEqual(await read(), moved);
      await undoMove();
      assert.deepEqual(await read(), before);
    });
