import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawing, KINDS, pickStart } from './fixtures/drop-round-studio.mjs';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';

for (const one of CASES)
  for (const [drawn, dropped] of [
    ['start page', 'foundation'],
    ['start page', 'logo'],
    ['foundation', 'logo'],
    ['logo', 'foundation'],
    ['logo', 'section'],
    ['section', 'logo'],
    ['section', 'component'],
    ['component', 'section'],
  ])
    test(`${one.id}: a ${dropped} round is dropped while a ${drawn} round of the same number is drawn`, async (t) => {
      const [work, open] = [drawn, dropped].map((name) => KINDS.find(({ kind }) => kind === name));
      const round = work.first ?? 1;
      const at = typeof open.at === 'function' ? open.at(one) : open.at;
      const studio = await drawing(t, one, {
        prepare: async (folder) => {
          await pickStart(folder);
          await writeFiles(folder, open.filesOf(one, round));
        },
        files: work.filesOf(one, round),
      });
      const isOpen = () =>
        open
          .roundsOf(one)(studio.shown())
          .some(({ number }) => number === round);
      await until(isOpen, 'the open round');
      await studio.draw();
      await studio.drop(at, round);
      await until(() => !isOpen(), 'the dropped round');
      assert.equal(studio.dropsNoted(), 1);
    });
