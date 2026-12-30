import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CASES, studioOf } from './fixtures/further-studio.mjs';

const FIRST = 'Die Seite ist gewählt, ich bereite jetzt ihre Fälle vor.';
const DONE = 'Alle Fälle stehen.';

for (const one of CASES)
  test(
    `${one.id}: after a pick the chat says what is prepared while the agent works`,
    { timeout: 280_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const chat = studio.page.locator('et-chat-panel');
      const gate = join(studio.project, 'go-on');
      const file = 'assets/images/neu.svg';
      await studio.script([
        {
          when: 'bernommen',
          steps: [
            { notes: [FIRST] },
            { starts: [file], files: { [file]: '<svg xmlns="http://www.w3.org/2000/svg"/>' } },
          ],
          gate,
          say: DONE,
        },
        { say: 'Gut.' },
      ]);
      await studio.take('r1:seite');
      const isSaid = await waitFor(
        async () => (await chat.innerText()).includes(FIRST),
        'the first sentence',
        20_000,
      ).then(
        () => true,
        () => false,
      );
      await studio.file('working');
      assert.ok(isSaid, 'the first sentence stands while the agent works');
      assert.ok(!(await chat.innerText()).includes(DONE));
      await writeFile(gate, '');
      await chat.getByText(DONE).waitFor({ timeout: 60_000 });
      await studio.file('done');
      assert.equal((await chat.innerText()).split(FIRST).length, 2, 'it stays, once');
    },
  );
