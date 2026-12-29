import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { TEST_LIMIT_MS, announcements, studioWith, until, workersOf } from './fixtures/fan-out-studio.mjs';

const IDS = ['kopfleiste', 'pille', 'seitenleiste'];
const PAGE = { width: 8, height: 1200 };
const window = {
  savePng: (path) => writeFile(path, 'PNG'),
  renderBitmaps: async ({ layoutRounds }, _round, _id, { device }) => {
    const isOpen = !!layoutRounds[0].variants[0].page.component.condition?.press;
    const bitmap = Buffer.alloc(PAGE.width * PAGE.height * 4, isOpen ? 200 : 10);

    return {
      shots: [{ device, ...PAGE, bitmap, ...(isOpen && { opened: { top: 100, bottom: 300, screen: 844 } }) }],
    };
  },
};

const state = 'Teil offen';

test('the one look of a drawer shows each state its page opens', { timeout: TEST_LIMIT_MS }, async (t) => {
  const fixture = fileURLToPath(new URL('./fixtures/b1958-test-5/', import.meta.url));
  const studio = await studioWith({ fixture, renderCheck: async () => ({ findings: [], shots: [] }), window });
  t.after(() => studio.close());
  const drawings = `<page data-drawing="Ruhe"></page><page data-drawing="${state}" data-press="auf"></page>`;
  await writeFile(join(studio.dir, 'drawings.json'), JSON.stringify(drawings));
  await studio.call('product:watch', studio.request);
  await studio.call('chat:send', {
    ...studio.request,
    text: 'Zeichne die Startseite',
    step: 'startseite',
    context: null,
    contextSection: null,
    commentIds: [],
  });
  await studio.open('parent-1');
  await until(async () => workersOf(await studio.launches()).length === 3, 'the drawers');
  await Promise.all(IDS.flatMap((id) => [`${id}-1`, `${id}-2`]).map((gate) => studio.open(gate)));
  await until(() => announcements(studio.events).length === 1, 'the announcement');

  for (const id of IDS) {
    const turns = (await studio.turns()).filter(({ variant }) => variant === id);
    assert.equal(turns.length, 2, 'drawn and looked at once');
    assert.ok(turns[0].text.includes(`${id}.drawings.html`), 'the drawer may name its states');
    assert.ok(turns[1].text.includes(`Desktop, „${state}“ (8×844 px)`), turns[1].text);
    assert.ok(turns[1].text.includes(`Mobil, „${state}“ (8×844 px)`));
    assert.doesNotMatch(turns[1].text, /„Ruhe“/u);
    assert.ok(existsSync(join(studio.roundDir, `${id}.drawings.html`)), 'the pick finds the states');
  }
});
