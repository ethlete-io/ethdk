import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { pickStart } from './fixtures/drop-round-studio.mjs';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';

const dataOf = (title) =>
  JSON.stringify({ sets: { liste: { name: 'Liste', fields: { titel: 'Titel' }, rows: [{ titel: title }] } } });

for (const one of CASES)
  test(`${one.id}: picking waits for a data-only edit of the open variant`, async (t) => {
    const dir = `pages/start/${one.section}-round-1`;
    const data = `${dir}/data/a.json`;
    const studio = await studioWith(t, {
      ...one,
      prepare: async (folder) => {
        await pickStart(folder);
        await writeFiles(folder, {
          [`${dir}/a.html`]: '<h2>Neu</h2>@for (row of liste(); track row.titel) { <p>{{ row.titel }}</p> }',
          [`${dir}/a.json`]: JSON.stringify({ name: 'Neu', why: 'Weil.' }),
          [`${dir}/a.css`]: '',
          [data]: dataOf('Vorher'),
        });
      },
    });
    const round = () =>
      studio.events
        .findLast(({ type }) => type === 'start')
        ?.sectionRounds.find(({ section, number }) => section === one.section && number === 1);
    const rows = () => round()?.alternatives[0].component?.dataSets?.find(({ id }) => id === 'liste')?.rows;
    await until(() => rows()?.[0]?.titel === 'Vorher', 'the open variant with its original data');
    await studio.call('chat:send', { step: 'startseite', text: 'Bitte nur die Daten der Variante ändern.' });
    await until(() => studio.events.some(({ type }) => type === 'delivered'), 'the open agent turn');
    await writeFiles(studio.folder, { [data]: dataOf('Nachher') });
    assert.equal(rows()[0].titel, 'Vorher');
    const pick = () => studio.pick(1, { section: one.section, id: 'a' });
    await assert.rejects(pick, {
      name: 'PickNotTakenError',
      message: 'Der Agent ändert diese Stelle gerade. Warte, bis er fertig ist.',
    });
    assert.ok(round());
    assert.equal(await readFile(join(studio.folder, data), 'utf8'), dataOf('Nachher'));
  });
