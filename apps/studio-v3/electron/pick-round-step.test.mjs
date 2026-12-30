import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { ROUND_BRIEF } from './fixtures/round-brief.mjs';
import { stepFactsOf } from './agent-session.mjs';
import { stepOf } from './product-state.mjs';
import { productWritesSettled } from './queue.mjs';
import { shownProjectOf } from './shown-copy.mjs';

const STEP_ROUNDS = fileURLToPath(
  new URL('./fixtures/cases/r2-tomflix/.ethlete/design/tomflix/start', import.meta.url),
);
const ROUND = 'pages/start/layouts-round-1';
const VARIANTS = ['a', 'b', 'c'];
const PICKED = 'c';
const STEPS = [
  { step: 'farben', name: 'colors' },
  { step: 'schrift', name: 'typography' },
  { step: 'abstaende', name: 'spacing' },
  { step: 'icons', name: 'icons' },
  { step: 'logo', name: 'logo' },
];

/** Plans a page round; its drawer `a` ends at once, the others leave a half page until the file `go` is there. */
const DRAWING_CLAUDE = (dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const { dir, round, brief } = ${JSON.stringify({ dir, round: ROUND, brief: ROUND_BRIEF })};
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
let count = 0;
const write = (file, text) => {
  const id = 'w' + process.pid + '-' + ++count;
  line({ type: 'assistant', message: { id: 'm' + id, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: file, content: text } }] } });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
};
const end = (text) => {
  line({ type: 'assistant', message: { id: 'a' + process.pid + '-' + ++count, content: [{ type: 'text', text }] } });
  line({ type: 'result', is_error: false, duration_ms: 1, result: text });
};
const page = (id) => '<main><section data-section="' + id + '" data-name="Teil"><h1>Seite ' + id + '</h1><p>Text</p></section></main>';
const act = (text) => {
  if (text.includes('answer with only this JSON')) return end(brief);
  const id = /Your variant: id .([a-z]+)./.exec(text)?.[1];
  if (!id) return end('Gut.');
  const file = path.join(process.cwd(), round, id + '.html');
  if (id !== 'a') write(file, '<main>');
  const draw = () => {
    if (id !== 'a' && !fs.existsSync(path.join(dir, 'go'))) return setTimeout(draw, 30);
    write(file, page(id));
    end('Fertig.');
  };
  draw();
};
process.on('SIGTERM', () => process.exit(0));
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  for (const one of chunk.split('\\n').filter(Boolean)) {
    const { content } = JSON.parse(one).message;
    act(typeof content === 'string' ? content : content.map(({ text }) => text ?? '').join('\\n'));
  }
});
setInterval(() => undefined, 1000);
`;

const withStepRounds = async (folder) => {
  const files = (await readdir(STEP_ROUNDS)).filter((file) => /-round-1\b/u.test(file));
  await Promise.all(files.map((file) => cp(join(STEP_ROUNDS, file), join(folder, 'start', file))));
};

const drawing = async (t, one) => {
  const studio = await studioWith(t, {
    ...one,
    prepare: async (folder) => {
      await rm(join(folder, 'pages/start'), { recursive: true, force: true });
      await withStepRounds(folder);
    },
  });
  await writeFile(join(studio.userData, 'bin/claude'), DRAWING_CLAUDE(studio.userData), { mode: 0o755 });
  const shown = join(shownProjectOf(studio.userData, studio.project), '.ethlete/design/tomflix');
  await studio.call('chat:send', { text: 'Zeichne die Seite.', step: 'startseite' });
  await until(() => ['b', 'c'].every((id) => existsSync(join(studio.folder, ROUND, `${id}.html`))), 'the drawers');
  await until(() => existsSync(join(shown, ROUND, 'a.html')), 'the landed variant');
  await productWritesSettled();

  return {
    ...studio,
    isBusy: () => studio.events.findLast(({ type }) => type === 'busy')?.busy,
    pickedIn: (name) =>
      Promise.all(
        [studio.folder, shown].map(async (folder) => {
          const text = await readFile(join(folder, `foundations/${name}/${name}.json`), 'utf8').catch(() => '{}');

          return JSON.parse(text).id;
        }),
      ),
    variants: () =>
      studio.events
        .findLast(({ type }) => type === 'start')
        .layoutRounds.find(({ number }) => number === 1)
        .variants.map(({ id, drawing: placeholder }) => [id, !placeholder]),
  };
};

for (const one of CASES) {
  for (const { step, name } of STEPS) {
    test(`${one.id}: round 1 of ${step} is picked while page round 1 is drawn`, async (t) => {
      const studio = await drawing(t, one);
      assert.notDeepEqual(await studio.pickedIn(name), [PICKED, PICKED]);

      await studio.call('option:adopt', { step, round: 1, id: PICKED, text: 'Gewählt.' });
      await productWritesSettled();
      assert.deepEqual(await studio.pickedIn(name), [PICKED, PICKED]);
      assert.equal(studio.isBusy(), true, 'the page round is still being drawn');
      for (const id of VARIANTS)
        await assert.rejects(
          studio.call('option:adopt', { step: 'startseite', round: 1, id, text: 'Gewählt.' }),
          /Die Runde ist noch in Arbeit/u,
        );

      await studio.open('go');
      await until(() => studio.isBusy() === false, 'the end of the page round');
      await productWritesSettled();
      assert.deepEqual(
        studio.variants(),
        VARIANTS.map((id) => [id, true]),
      );
      assert.deepEqual(await studio.pickedIn(name), [PICKED, PICKED], 'the pick stands after the page round');
    });

    test(`${one.id}: round 1 of ${step} is dropped while page round 1 is drawn, the page round is not`, async (t) => {
      const studio = await drawing(t, one);
      const start = () => studio.events.findLast(({ type }) => type === 'start');
      const picked = await studio.pickedIn(name);

      await studio.call('option:adopt', { step, round: 1, drop: true, text: 'Verworfen.' });
      await productWritesSettled();
      await until(() => start().adoptedUpTo[step] === 1, 'the dropped round');
      assert.deepEqual(await studio.pickedIn(name), picked);
      await assert.rejects(
        studio.call('option:adopt', { step: 'startseite', round: 1, drop: true, text: 'Verworfen.' }),
        /Die Runde ist noch in Arbeit/u,
      );
      assert.equal(start().adoptedUpTo.startseite, undefined);
      assert.equal(studio.isBusy(), true, 'the page round is still being drawn');
    });

    test(`${one.id}: ${step} is still undecided after its only round is dropped`, async (t) => {
      const studio = await studioWith(t, {
        ...one,
        prepare: async (folder) => {
          for (const path of ['pages', 'foundations', 'assets', 'start/direction.json'])
            await rm(join(folder, path), { recursive: true, force: true });
          await withStepRounds(folder);
        },
      });
      const start = () => studio.events.findLast(({ type }) => type === 'start');
      await until(start, 'the first state');
      const standing = async () => ({
        window: [start().step, start()[name]],
        next: await stepOf(studio.folder),
        agent: stepFactsOf(studio.folder, step),
      });
      const before = await standing();
      assert.deepEqual([before.window, before.next], [['logo', null], 'logo']);

      await studio.call('option:adopt', { step, round: 1, drop: true, text: 'Verworfen.' });
      await productWritesSettled();
      await until(() => start().adoptedUpTo[step] === 1, 'the dropped round');
      assert.deepEqual(await standing(), before);

      await studio.open('chat');
      await studio.call('chat:send', { text: 'Weiter.', step });
      await until(async () => (await studio.chats()).length, 'the message at the agent');
      const [{ text }] = await studio.chats();
      assert.ok(text.includes('Verworfen.'));
      assert.ok(!text.includes(`foundations/${name}/`) && !text.includes('assets/logo.svg'), 'no pick is named');
    });
  }
}
