import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { copyFileSync, readFileSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { productWritesSettled } from './queue.mjs';
import { storeBase } from './sdk-base.mjs';
import { historyOf, statesDirOf } from './states.mjs';

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const TYPOGRAPHY = fixture('typography-round-1.json');
const pictureOf = (name) => `assets/images/${name}.svg`;

const FAKE_CODEX = (dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
let text = '';
process.stdin.setEncoding('utf8').on('data', (chunk) => (text += chunk)).on('end', () => {
  const dir = ${JSON.stringify(dir)};
  const resumed = process.argv.includes('resume');
  fs.appendFileSync(path.join(dir, 'log.jsonl'), JSON.stringify({ kind: 'chat', resumed, text: JSON.stringify(text) }) + '\\n');
  const check = () => {
    if (!fs.existsSync(path.join(dir, 'chat'))) return setTimeout(check, 20);
    for (const entry of [
      { type: 'thread.started', thread_id: 'thread-1' },
      { type: 'turn.started' },
      { type: 'item.completed', item: { id: 'item_0', type: 'agent_message', text: 'Gut.' } },
      { type: 'turn.completed' },
    ]) process.stdout.write(JSON.stringify(entry) + '\\n');
  };
  check();
});
`;

const DIRECTION = JSON.parse(readFileSync(fixture('direction-glass.json'), 'utf8'));
const GLASS = JSON.parse(readFileSync(fixture('colors-round-glass.json'), 'utf8'));
const LIGHT = {
  background: '#f7f1e8',
  surface: '#efe6da',
  border: '#d8cbbb',
  text: '#2a1d16',
  textMuted: '#5c4a3f',
};
const [dark, other] = GLASS.palettes;
const light = { ...other, colors: { ...other.colors, ...LIGHT } };

const withDarkPalette = async (folder) => {
  const write = (name, value) => writeFile(join(folder, 'start', name), JSON.stringify(value));
  await rm(join(folder, 'foundations/colors'), { recursive: true, force: true });
  await write('direction.json', { round: 1, ...DIRECTION });
  await write('colors-round-1.json', { ...GLASS, palettes: [dark, light] });
  await storeBase(dirname(folder), basename(folder), 'sdk');
  await adoptOption(folder, { step: 'farben', round: 1, id: dark.id });
};

const begun = async (t, one, { cli = 'claude', prepare = () => undefined } = {}) => {
  const studio = await studioWith(t, {
    ...one,
    prepare: async (folder) => {
      copyFileSync(TYPOGRAPHY, join(folder, 'start/typography-round-1.json'));
      await rm(join(folder, 'start/logo-round-1.json'), { force: true });
      await prepare(folder);
    },
  });
  await writeFile(join(studio.userData, 'bin/codex'), FAKE_CODEX(studio.userData), { mode: 0o755 });
  await writeFile(join(studio.userData, 'studio-v3-agent.json'), JSON.stringify({ cli }));
  const dir = statesDirOf(studio.userData, studio.project, 'tomflix');
  await until(async () => (await historyOf(dir)).states.length === 1, 'the first state');
  await studio.untilShown('start', 1);
  await studio.open('names');
  const draw = async (name) => {
    await mkdir(join(studio.folder, 'assets/images'), { recursive: true });
    await writeFile(join(studio.folder, pictureOf(name)), '<svg xmlns="http://www.w3.org/2000/svg"/>\n');
  };
  const idle = async () => {
    await until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the end of the work');
    await productWritesSettled();
  };
  let sent = 0;

  return {
    ...studio,
    dir,
    draw,
    idle,
    pickOf: async (act) => {
      await studio.open('chat');
      studio.events.length = 0;
      await act();
      await idle();
      await studio.close('chat');
    },
    told: async ({ step = 'startseite', draws = null } = {}) => {
      const text = `Nachricht ${++sent}.`;
      studio.events.length = 0;
      await studio.call('chat:send', { text, step });
      const found = async () => (await studio.chats()).find((entry) => JSON.stringify(entry).includes(text));
      await until(found, text);
      if (draws) await draw(draws);
      await studio.open('chat');
      await idle();
      await studio.close('chat');

      return JSON.parse((await found()).text);
    },
  };
};

const NOTE = 'Studio hat den Stand gewechselt.';
const goneNote = (name) => `${NOTE} Weg: ${pictureOf(name)}.\n\n`;
const otherNote = (name) => `${NOTE} Anders als zuletzt: ${pictureOf(name)}. Lies sie neu.\n\n`;
const textOf = (message) => (typeof message === 'string' ? message : message.map(({ text = '' }) => text).join(''));

for (const one of CASES)
  for (const cli of ['claude', 'codex'])
    test(`${one.id}, ${cli}: the next message tells a step once, a step there and back never`, async (t) => {
      const studio = await begun(t, one, { cli });
      const told = async (more) => textOf(await studio.told(more));
      assert.ok(!(await told({ draws: 'eins' })).includes(NOTE), 'a fresh session');
      assert.ok(!(await told()).includes(NOTE), 'its own work');

      await studio.call('state:undo');
      assert.ok((await told()).startsWith(goneNote('eins')));
      assert.ok(!(await told()).includes(NOTE), 'told once');

      await studio.call('state:redo');
      assert.ok((await told()).startsWith(otherNote('eins')));

      await studio.call('state:undo');
      await studio.call('state:redo');
      assert.ok(!(await told()).includes(NOTE), 'back at the known state');

      await studio.call('state:undo');
      await studio.restart();
      assert.ok((await told()).startsWith(goneNote('eins')), 'after a restart');
      await studio.restart();
      assert.ok(!(await told()).includes(NOTE), 'told before the restart');

      await studio.draw('fremd');
      assert.ok((await told()).startsWith(otherNote('fremd')), 'an edit from outside');
      assert.ok(!(await told()).includes(NOTE), 'the edit is told once');
    });

for (const one of CASES) {
  test(`${one.id}: each session of a product is told once, and none of the work of the other`, async (t) => {
    const studio = await begun(t, one);
    const told = async (more) => textOf(await studio.told(more));
    await told({ step: 'logo' });
    await told({ draws: 'eins' });
    assert.ok(!(await told({ step: 'logo' })).includes(NOTE), 'the work of the other session');

    await studio.call('state:undo');
    for (const step of ['logo', 'startseite']) {
      assert.ok((await told({ step })).startsWith(goneNote('eins')), step);
      assert.ok(!(await told({ step })).includes(NOTE), `${step}, once`);
    }
  });

  test(`${one.id}: a pick brings no note, its step back names the picked files, and a renamed part stands once`, async (t) => {
    const studio = await begun(t, one);
    const told = async (more) => textOf(await studio.told(more));
    await told();
    await studio.pickOf(() =>
      studio.call('option:adopt', { step: 'schrift', round: 1, id: 'a', text: 'Schrift gewählt.' }),
    );
    assert.ok(!(await told()).includes(NOTE));

    await studio.call('state:undo');
    const undone = await told();
    t.diagnostic(undone);
    assert.ok(
      undone.startsWith(`${NOTE} Anders als zuletzt: foundations/typography/typography.json. Lies sie neu.\n\n`) ||
        undone.startsWith(`${NOTE} Weg: foundations/typography/typography.json.\n\n`),
    );

    await studio.pickOf(() => studio.pick(1));
    await until(studio.isNamed, 'the names');
    await productWritesSettled();
    await studio.draw('fremd');
    const named = await told();
    t.diagnostic(named);
    assert.ok(named.startsWith(otherNote('fremd')));
    assert.ok(named.indexOf('Studio hat Ordner umbenannt') > named.indexOf(NOTE));
    assert.equal(named.split(`components/${one.component}/`).length, 2);
  });

  test(`${one.id}: the state, the names and the levels stand in this order, and each file once`, async (t) => {
    const studio = await begun(t, one, { prepare: withDarkPalette });
    const told = async () => textOf(await studio.told());
    await told();
    await studio.pickOf(() => studio.pick(1));
    await until(studio.isNamed, 'the names');
    await productWritesSettled();
    await studio.pickOf(() =>
      studio.call('option:adopt', { step: 'farben', round: 1, id: light.id, text: 'Palette gewählt.' }),
    );
    await studio.draw('fremd');

    const message = await told();
    const starts = [NOTE, 'Studio hat Ordner umbenannt', 'Jetzt gilt foundations/colors/themes.ts', 'Nachricht '];
    const places = starts.map((start) => message.indexOf(start));
    assert.equal(places[0], 0);
    assert.deepEqual(
      places,
      places.toSorted((a, b) => a - b),
    );
    for (const once of [...starts, pictureOf('fremd'), `components/${one.component}/`])
      assert.equal(message.split(once).length, 2, once);
    const next = await told();
    for (const start of starts.slice(0, 3)) assert.ok(!next.includes(start), `${start}, told once`);
  });

  test(`${one.id}: a state broken on disk is told without a list, and the message goes out`, async (t) => {
    const studio = await begun(t, one);
    const told = async (more) => textOf(await studio.told(more));
    await told({ draws: 'eins' });
    const { current, states } = JSON.parse(await readFile(join(studio.dir, 'history.json'), 'utf8'));
    await studio.call('state:undo');
    await rm(join(studio.dir, 'contents', states.find(({ id }) => id === current).list));

    assert.equal(await told(), `${NOTE} Lies die Dateien neu, bevor du weiterarbeitest.\n\nNachricht 2.`);
    assert.ok(!(await told()).includes(NOTE), 'told once');
  });
}
