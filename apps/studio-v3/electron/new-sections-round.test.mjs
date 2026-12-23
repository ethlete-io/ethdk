import { strict as assert } from 'node:assert';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption, dropSection, moveSection, settleNewSections, undoChange } from './adopt.mjs';
import { PICKS, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';

const proposal = (dir, key, section) => ({
  [`${dir}/${key}.json`]: JSON.stringify({ name: key, why: 'Weil.', section: { name: section.id, ...section } }),
  [`${dir}/${key}.html`]: `<h2>${key}</h2>`,
  [`${dir}/${key}.css`]: ':host { display: block; }',
});

const changeOf = (id) => ({ id, text: `${id}.` });

for (const pick of PICKS) {
  const { name } = pick;
  const opened = async (t, sectionsOf) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-new-sections-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const product = join(root, '.ethlete', 'design', 'produkt-a');
    const { dir } = await writeSectionPick(product, pick);
    await rm(join(product, dir), { recursive: true });
    const ids = async () => (await startStateOf(product)).page.sections.map(({ id }) => id);
    const before = await ids();
    const proposals = Object.entries(sectionsOf(before));
    await writeFiles(product, Object.assign({}, ...proposals.map(([key, one]) => proposal(dir, key, one))));
    const open = async () => {
      const { errors, sectionRounds } = await startStateOf(product);
      assert.deepEqual(errors, []);

      return sectionRounds.flatMap(({ alternatives }) =>
        alternatives.map(({ id, section, component }) => {
          assert.equal(component.error, undefined);

          return [id, section.after];
        }),
      );
    };
    const take = (id, round = 1) =>
      adoptOption(product, {
        step: 'startseite',
        section: 'new-sections',
        after: true,
        round,
        id,
        change: changeOf(id),
      });

    return { product, dir, before, ids, open, take };
  };

  test(`${name}: two of three proposals are taken at their places, the third stays, an undo opens the last one`, async (t) => {
    const { product, before, ids, open, take } = await opened(t, ([first, second, third]) => ({
      a: { id: 'neu-a', after: first },
      b: { id: 'neu-b', after: second },
      c: { id: 'neu-c', after: third },
    }));
    const [first, second, third, ...rest] = before;
    await take('a');
    assert.deepEqual(await open(), [
      ['b', second],
      ['c', third],
    ]);
    const afterFirst = await ids();
    await take('c');
    assert.deepEqual(await ids(), [first, 'neu-a', second, third, 'neu-c', ...rest]);
    assert.deepEqual(await open(), [['b', second]]);

    await undoChange(product, 'c');
    assert.deepEqual(await ids(), afterFirst);
    assert.deepEqual(await open(), [
      ['b', second],
      ['c', third],
    ]);
    await take('b');
    await take('c');
    assert.deepEqual(await ids(), [first, 'neu-a', second, 'neu-b', third, 'neu-c', ...rest]);
    assert.deepEqual(await open(), []);
  });

  test(`${name}: taking one version of a section closes its other version only`, async (t) => {
    const { ids, open, take } = await opened(t, ([first, second]) => ({
      a: { id: 'neu', after: first },
      b: { id: 'neu', after: first },
      c: { id: 'anders', after: second },
    }));
    const [, second] = await ids();
    await take('b');
    assert.deepEqual(await open(), [['c', second]]);
    await assert.rejects(take('a'), /nicht gefunden/u);
  });

  test(`${name}: a proposal finds its place when the section it follows was left out, also the first of the page`, async (t) => {
    const { product, before, ids, open, take } = await opened(t, ([first, , third]) => ({
      a: { id: 'neu-a', after: first },
      c: { id: 'neu-c', after: third },
    }));
    const [first, second, third, ...rest] = before;
    await dropSection(product, third);
    await dropSection(product, second);
    await dropSection(product, first);
    assert.deepEqual(await open(), [
      ['a', null],
      ['c', null],
    ]);
    await take('a');
    assert.deepEqual(await ids(), ['neu-a', ...rest]);
    const preview = await readFile(join(product, 'pages/start/new-sections-round-1/c.page.html'), 'utf8');
    await open();
    assert.ok(preview.includes('data-section="neu-c"'));
    await take('c');
    assert.deepEqual(new Set((await ids()).slice(0, 2)), new Set(['neu-a', 'neu-c']));
  });

  test(`${name}: a proposal follows its section when that one was moved or replaced`, async (t) => {
    const { product, before, ids, open, take } = await opened(t, ([, , , fourth]) => ({
      a: { id: 'neu', after: fourth },
    }));
    const [first, second, third, fourth, ...rest] = before;
    await moveSection(product, fourth, -1);
    await writeFiles(product, {
      [`pages/start/${fourth}-round-1/z.json`]: JSON.stringify({ name: 'Z', why: 'Weil.', replace: true }),
      [`pages/start/${fourth}-round-1/z.html`]: '<h2>Ersetzt</h2>',
      [`pages/start/${fourth}-round-1/z.css`]: '',
    });
    await adoptOption(product, { step: 'startseite', section: fourth, round: 1, id: 'z' });
    assert.deepEqual(await open(), [['a', fourth]]);
    await take('a');
    assert.deepEqual(await ids(), [first, second, fourth, 'neu', third, ...rest]);
  });

  test(`${name}: a later round ends the older ones only, what was left out stays known`, async (t) => {
    const { product, before, dir, open, take } = await opened(t, ([first, second]) => ({
      a: { id: 'neu-a', after: first },
      b: { id: 'neu-b', after: second },
    }));
    const [first, second, third] = before;
    const changes = async () => JSON.parse(await readFile(join(product, 'pages/start/changes.json'), 'utf8'));
    const later = dir.replace(/1$/u, '2');
    await writeFiles(product, {
      ...proposal(later, 'c', { id: 'neu-c', after: first }),
      ...proposal(later, 'd', { id: 'neu-d', after: second }),
    });
    await dropSection(product, third);
    const { gone } = await changes();
    assert.ok(Object.hasOwn(gone, third));
    await take('a');
    assert.deepEqual(
      (await open()).map(([id]) => id),
      ['b', 'c', 'd'],
    );

    const round = { pageId: 'start', number: 2, after: true };
    await settleNewSections(product, [round]);
    assert.deepEqual(
      (await open()).map(([id]) => id),
      ['c', 'd'],
    );
    assert.deepEqual((await changes()).gone, gone);
    await settleNewSections(product, [round]);
    assert.equal((await open()).length, 2);

    await settleNewSections(product, [{ pageId: 'start', number: 1, after: false }]);
    assert.deepEqual(await open(), []);
    assert.deepEqual((await changes()).gone, gone);
  });

  test(`${name}: a proposal that follows an unknown section is refused, the others stay`, async (t) => {
    const { product } = await opened(t, ([first]) => ({
      a: { id: 'neu-a', after: first },
      b: { id: 'neu-b', after: 'gibt-es-nicht' },
    }));
    const { errors, sectionRounds } = await startStateOf(product);
    assert.match(errors.join('\n'), /b\.json ist ungültig: Abschnitt "gibt-es-nicht" aus "after"/u);
    assert.deepEqual(
      sectionRounds[0].alternatives.map(({ id, unreadable = false }) => [id, unreadable]),
      [
        ['a', false],
        ['b', true],
      ],
    );
  });
}
