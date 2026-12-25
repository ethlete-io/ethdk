import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { leftoverRoundCase } from './fixtures/leftover-round.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const request = { key: 'verein', productId: 'verein' };
const REPAIR = 'Korrigiere die Runden-Dateien';
const FINDING = {
  device: 'phone',
  kind: 'cut',
  sectionId: 'kopf',
  element: 'nav',
  selector: 'nav',
  text: 'Termine',
  numbers: { boxWidth: 201, boxHeight: 24, textWidth: 229 },
};

const until = async (check, what) => {
  for (let tries = 0; tries < 400; tries++) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail(`timed out: ${what}`);
};

const studioOf = (dir) => {
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => dir },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_name, event) => events.push(event) },
    },
    layoutFanOut: {
      renderCheck: async (_state, _round, id) => ({ findings: id === 'platz' ? [FINDING] : [] }),
    },
  });

  return {
    events,
    stop,
    call: (name, value) => handlers.get(name)({}, value),
    say: (text) =>
      handlers.get('chat:send')({}, { ...request, text, step: 'startseite', context: null, commentIds: [] }),
    marksOf: (number) =>
      events
        .filter(({ type }) => type === 'start')
        .map(({ layoutRounds }) => layoutRounds?.find((round) => round.number === number)?.variants ?? [])
        .filter((variants) => variants.length === 2 && variants.every(({ drawing }) => !drawing))
        .map((variants) => variants.map(({ inWork }) => inWork)),
  };
};

const withCase = async (run) => {
  const product = await leftoverRoundCase();
  const previous = { ...process.env };
  await writeFile(join(product.dir, 'studio-v3-agent.json'), JSON.stringify({ cli: 'claude' }));
  Object.assign(process.env, {
    PATH: [product.bin, process.env.PATH].join(delimiter),
    STUDIO_V3_PROJECT: product.project,
    STUDIO_V3_RECORD: '',
    STUDIO_V3_AGENT_LOG: '',
    CLAUDE_CONFIG_DIR: join(product.dir, 'claude-config'),
    CODEX_HOME: join(product.dir, 'codex-config'),
  });
  let studio = studioOf(product.dir);
  const restart = async () => {
    await studio.stop();
    studio = studioOf(product.dir);

    return studio;
  };
  try {
    await studio.call('product:watch', request);
    await studio.say('Zeichne die Startseite.');
    await until(
      () => studio.events.some(({ type, text }) => type === 'text' && /Aufbauten für die Startseite/u.test(text)),
      'the announcement',
    );
    await run({ studio, product, restart });
  } finally {
    await studio.stop();
    process.env = previous;
    await product.remove();
  }
};

test(
  'a drawn round whose worker leaves a finding after its repair opens, stays open in later turns and after a restart',
  { timeout: 60_000 },
  () =>
    withCase(async ({ studio, product, restart }) => {
      const workerTurns = (await product.turns()).filter(({ worker }) => worker);
      assert.equal(workerTurns.length, 3, 'two drawings and the one repair');
      assert.match(workerTurns[2].text, /name="wimpel"> gibt es im Iconset nicht/u);
      await until(
        () =>
          studio
            .marksOf(1)
            .at(-1)
            ?.every((mark) => !mark),
        'the round opens',
      );
      const lines = studio.events.filter(({ type }) => type === 'error').map(({ text }) => text);
      assert.deepEqual(lines, ['In der Variante „Auf dem Platz“ fehlt ein Icon. Du kannst sie trotzdem wählen.']);

      const seen = studio.marksOf(1).length;
      await studio.say('Danke.');
      await until(() => studio.events.some(({ type, text }) => type === 'text' && text === 'Gut.'), 'the reply');
      await delay(700);
      assert.ok(
        studio
          .marksOf(1)
          .slice(seen)
          .flat()
          .every((mark) => !mark),
        'a later turn does not lock it',
      );
      assert.ok(!(await product.turns()).some(({ text }) => text.includes(REPAIR)), 'no second repair');

      const again = await restart();
      await again.call('product:watch', request);
      assert.deepEqual(again.marksOf(1).at(-1), [false, false], 'open after a restart');
    }),
);

test(
  'a round of the chat agent shows nothing during its repair and is there, open, when the agent dies in it',
  { timeout: 60_000 },
  () =>
    withCase(async ({ studio, product }) => {
      await studio.say('Zeichne eine zweite Runde.');
      await until(async () => (await product.turns()).some(({ text }) => text.includes(REPAIR)), 'the repair');
      await delay(500);
      assert.deepEqual(studio.marksOf(2), [], 'nothing of the round before the end of the work');
      await until(
        () =>
          studio
            .marksOf(2)
            .at(-1)
            ?.every((mark) => !mark),
        'the round opens',
      );
    }),
);
