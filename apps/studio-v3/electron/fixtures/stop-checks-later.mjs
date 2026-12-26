import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, until } from './names-turn-studio.mjs';
import { OLD, pickBegun } from './stop-checks-studio.mjs';
import { designRootOf } from '../product-state.mjs';
import { shownProjectOf } from '../shown-copy.mjs';

const LATER_PHASES = {
  'its turn': { text: 'Nachtrag läuft.', reached: (studio) => studio.reached() },
  'the checks': {
    text: 'Nachtrag.',
    reached: ({ looks }) => until(() => looks.rounds.includes(3), 'the checks of the later turn'),
  },
  'a repair turn': { text: 'Nachtrag Fragen.', reached: (studio) => studio.reached() },
};

export const testLaterStops = ({ isPick }) => {
  for (const one of CASES)
    for (const cli of ['claude', 'codex'])
      for (const [phase, { text, reached }] of Object.entries(LATER_PHASES)) {
        const what = isPick ? 'a pick' : 'a message';
        test(`${one.id}, ${cli}: a stop during ${phase} after ${what} sent during checks keeps the work before`, async (t) => {
          const studio = await pickBegun(t, one, cli);
          const page = `elements/${one.section}/${one.section}.html`;
          const old = await studio.read(page);
          await studio.send('Baue um.');
          await until(() => studio.looks.begun > 0, 'the checks');
          if (isPick) await studio.pick(1, { id: 'wide', section: one.section, text });
          else await studio.send(text);
          await reached(studio);
          assert.equal(await studio.read(OLD), phase === 'a repair turn' ? 'repaired' : 'zwei');
          const mark = studio.events.findLast(({ type }) => type === 'delivered');

          const result = await studio.call('chat:stop', { messageId: mark.ids.at(-1) });
          assert.equal(result.isStopped, true, JSON.stringify(result));
          assert.equal(result.text, isPick ? '' : text);
          assert.equal(await studio.read(OLD), 'half', 'the work before');
          const checked = studio.looks.rounds.length;
          studio.looks.end.resolve();
          await studio.idle();

          assert.deepEqual([...new Set(studio.looks.rounds.slice(checked))], [2], 'the work before is checked again');
          assert.equal(await studio.read(OLD), 'half');
          assert.equal(await studio.read('elements/neues/element.html'), 'half');
          assert.ok(existsSync(join(studio.folder, 'pages/start/layouts-round-2')), 'the round before');
          for (const gone of ['elements/drittes', 'elements/weiteres', 'pages/start/layouts-round-3'])
            assert.ok(!existsSync(join(studio.folder, gone)), gone);
          const now = await studio.read(page);
          assert.equal(now !== old && /mitmarke/iu.test(now), isPick, now);
          const log = await studio.read('start/chat.json');
          assert.ok(log.includes('Baue um.') && log.includes('Gut gemacht.'), 'the answer before');
          assert.equal(log.includes(text), isPick);
          assert.deepEqual(
            studio.events.filter(({ type }) => type === 'error'),
            [],
          );
          assert.deepEqual(await studio.call('chat:stop'), { isStopped: false, isRefused: false }, 'landed');
          const shown = join(designRootOf(shownProjectOf(studio.userData, studio.project)), 'tomflix');
          assert.equal(await readFile(join(shown, OLD), 'utf8'), 'half', 'the person sees it');
        });
      }
};
