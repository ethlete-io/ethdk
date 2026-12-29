import { strict as assert } from 'node:assert';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption, dropSection, moveSection, settleNewSections } from './adopt.mjs';
import { keptIn } from './fixtures/kept-state.mjs';
import { PICKS, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { frameIdsOf } from './further-page.mjs';
import { startStateOf } from './product-state.mjs';

const proposal = (dir, key, section) => ({
  [`${dir}/${key}.json`]: JSON.stringify({ name: key, why: 'Weil.', section: { name: section.id, ...section } }),
  [`${dir}/${key}.html`]: `<h2>${key}</h2>`,
  [`${dir}/${key}.css`]: ':host { display: block; }',
});

const FURTHER = {
  'pages/mehr/page.json': '{ "free": true, "split": true, "name": "Mehr" }',
  'pages/mehr/content.html':
    '<div>@if (offen) {<section data-section="eins" data-name="Eins"><h1>Eins</h1></section>}\n<section data-section="zwei" data-name="Zwei"><p>Zwei</p></section></div>',
  'pages/mehr/content.css': '',
  'pages/mehr/content.component.ts': 'export class Mehr { protected readonly offen = true; }',
};

const idsIn = (html) => [...html.matchAll(/data-section="([^"]+)"/gu)].map(([, id]) => id);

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
    const back = await keptIn(t, product);
    await take('c');
    assert.deepEqual(await ids(), [first, 'neu-a', second, third, 'neu-c', ...rest]);
    assert.deepEqual(await open(), [['b', second]]);

    await back();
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
    await assert.rejects(take('a'), /gibt es nicht mehr/u);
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
    await moveSection(product, fourth, { after: second });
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

    await settleNewSections(product, [
      { pageId: 'start', number: 3, after: false },
      { pageId: 'mehr', number: 3, after: true },
    ]);
    assert.deepEqual(
      (await open()).map(([id]) => id),
      ['c', 'd'],
    );
    assert.deepEqual((await changes()).gone, gone);
  });

  for (const pageId of ['start', 'mehr'])
    test(`${name}: a proposal can stand first on the page ${pageId}, below the frame, and an undo opens it again`, async (t) => {
      const { product } = await opened(t, () => ({}));
      await writeFiles(product, {
        ...FURTHER,
        ...proposal(`pages/${pageId}/new-sections-round-1`, 'a', { id: 'neu', after: null }),
      });
      const read = async () => {
        const { errors, page, sectionRounds } = await startStateOf(product, { pageId });
        assert.deepEqual(errors, []);

        return { ids: page.sections.map(({ id }) => id), open: sectionRounds.flatMap((round) => round.alternatives) };
      };
      const html = await readFile(join(product, 'pages/start/page.html'), 'utf8');
      const { ids, open } = await read();
      const first = pageId === 'mehr' ? 'eins' : ids.find((id) => !frameIdsOf(html).includes(id));
      const at = ids.indexOf(first);
      const expected = ids.toSpliced(at, 0, 'neu');
      const preview = await readFile(join(product, `pages/${pageId}/new-sections-round-1/a.page.html`), 'utf8');
      assert.deepEqual(idsIn(preview), expected);
      assert.equal(open[0].component.error, undefined);
      assert.equal(open[0].section.standsAfter, ids[at - 1]);

      const change = changeOf('a');
      const target = { step: 'startseite', section: 'new-sections', after: true, round: 1, id: 'a', pageId, change };
      const back = await keptIn(t, product);
      await adoptOption(product, target);
      assert.deepEqual(await read(), { ids: expected, open: [] });
      if (pageId === 'mehr')
        assert.match(await readFile(join(product, 'pages/mehr/content.html'), 'utf8'), /^<div><section[^>]*"neu"/u);
      await back();
      const undone = await read();
      assert.deepEqual(undone.ids, ids);
      assert.deepEqual(
        undone.open.map(({ id }) => id),
        ['a'],
      );
    });

  test(`${name}: a proposal after any section of the frame says where it stands, in the preview and on the page`, async (t) => {
    const { product } = await opened(t, () => ({}));
    await writeFiles(product, FURTHER);
    const pageOf = async () => (await startStateOf(product, { pageId: 'mehr' })).page.sections.map(({ id }) => id);
    const frame = (await pageOf()).filter((id) => !['eins', 'zwei'].includes(id));
    for (const [index, after] of frame.entries()) {
      const key = `a${index}`;
      const dir = `pages/mehr/new-sections-round-${index + 1}`;
      await writeFiles(product, proposal(dir, key, { id: `neu-${index}`, after }));
      const { sectionRounds } = await startStateOf(product, { pageId: 'mehr' });
      const { section } = sectionRounds.flatMap(({ alternatives }) => alternatives).find(({ id }) => id === key);
      const back = await keptIn(t, product);
      await adoptOption(product, {
        step: 'startseite',
        section: 'new-sections',
        after: true,
        round: index + 1,
        id: key,
        pageId: 'mehr',
        change: changeOf(key),
      });
      const ids = await pageOf();
      assert.equal(section.standsAfter, ids[ids.indexOf(`neu-${index}`) - 1], after);
      await back();
    }
  });

  test(`${name}: a proposal without a place is refused, an empty one too`, async (t) => {
    const { product } = await opened(t, () => ({ a: { id: 'neu-a' }, b: { id: 'neu-b', after: '' } }));
    const { errors } = await startStateOf(product);
    for (const key of ['a', 'b'])
      assert.match(errors.join('\n'), new RegExp(`${key}\\.json ist ungültig: .*"after"`, 'u'));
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
