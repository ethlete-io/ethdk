import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { test } from 'node:test';
import { agentOf } from './agent-process.mjs';
import { LOGO_PICK, TEST_LIMIT_MS, lastStart, studioWith, until, workersOf } from './fixtures/fan-out-studio.mjs';
import { fixtureLooks } from './fixtures/looks.mjs';

const VIEW_LINE = 'Die Ansicht zeigt vielleicht nicht den neuesten Stand. Sie lädt mit der nächsten Änderung neu.';

const failingOn = (call, run = () => undefined) => {
  let calls = 0;

  return (...args) => {
    if (++calls === call) throw new Error('kaputt');

    return run(...args);
  };
};

const FAILURES = [
  {
    name: 'the hidden window cannot open',
    options: () => ({ openRender: failingOn(1), renderCheck: async () => ({ frames: [], findings: [] }) }),
  },
  { name: 'its second draft cannot start', options: () => ({ spawnAgent: failingOn(2, agentOf) }), launched: 1 },
  { name: 'the check after its plan fails', blocksFolder: true },
];

for (const { product, names } of [
  { product: 'lagerleitstand', names: { schicht: 'Schichtplan', tor: 'Torbelegung' } },
  { product: 'tischlerei', names: { eiche: 'Eiche hell', werkbank: 'Werkbank' } },
]) {
  const brief = {
    variants: Object.entries(names).map(([id, name], at) => ({
      id,
      name,
      direction: `${name} steht vorn.`,
      why: `${name} zuerst.`,
      recommended: at === 0,
      foundations: fixtureLooks()[at],
    })),
  };

  for (const { name, options = () => ({}), launched = 0, blocksFolder = false } of FAILURES) {
    test(`${product}: a round leaves when ${name}, and the next one starts`, { timeout: TEST_LIMIT_MS }, async (t) => {
      const studio = await studioWith({ brief, ...options() });
      t.after(() => studio.close());
      const errors = () =>
        studio.events
          .filter(({ type, text }) => type === 'error' && !(blocksFolder && text === VIEW_LINE))
          .map(({ text }) => text);
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await until(async () => (await studio.turns()).length === 1, 'the plan');
      const pageFolder = dirname(studio.roundDir);
      if (blocksFolder) {
        await rm(pageFolder, { recursive: true, force: true });
        await writeFile(pageFolder, '');
      }
      await studio.open('parent-1');
      await until(() => errors().length, 'the chat says so');
      await until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the chat is free');

      assert.deepEqual(errors(), ['Die Entwürfe der Startseite sind nicht gelungen.']);
      assert.ok(!existsSync(studio.roundDir));
      if (blocksFolder) await rm(pageFolder);
      await until(() => !lastStart(studio.events).layoutRounds.length, 'no placeholder is left');

      await studio.open('parent-2');
      const before = workersOf(await studio.launches()).length;
      assert.ok(before <= launched);
      await studio.call('chat:send', {
        ...studio.request,
        text: 'Zeichne die Startseite noch einmal.',
        step: 'startseite',
        context: null,
        contextSection: null,
        commentIds: [],
      });
      await until(async () => workersOf(await studio.launches()).length === before + 2, 'two new drafts');
      assert.equal(errors().length, 1);
    });
  }
}
