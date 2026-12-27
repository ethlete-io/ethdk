import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun } from './fixtures/state-steps-studio.mjs';
import { operableIn } from './states-places.mjs';

const NAMED = 'components/neuer-name';
const HTML = `${NAMED}/neuer-name.html`;
const FILE = `${NAMED}/neuer-name.drawings.html`;
const drawing = (name, more = '') => `<div data-drawing="${name}"${more}><p studio-component-neuer-name></p></div>`;
const CONTENT = drawing('Voll');
const USE = drawing('Berührt', ' data-when="a:hover"');
const LINK = '<a href="#" data-page="start">Mehr</a>';
const asksIn = (text) => [...text.matchAll(/## (components\/[a-z0-9-]+)/gu)].map(([, key]) => key);

/** A picked page whose components have their states, `first` those of the renamed one. */
const drawnWith = async (t, one, first) => {
  const studio = await begun(t, one);
  await studio.statesWith({});
  await studio.statesWith({}, 'states-again.txt');
  await studio.pickPage();
  await until(async () => (await studio.states()).length === 1, 'the question for the states');
  const [{ text }] = await studio.states();
  const none = { content: 'none', use: 'none' };
  await studio.statesWith(Object.fromEntries(asksIn(text).map((key) => [key, key === NAMED ? first : none])));
  await studio.open('states-open');
  const ends = () => studio.logged.filter((line) => /states of tomflix after/u.test(line)).length;
  await until(() => ends() === 1, 'the first states');
  await studio.settled();
  const read = (path) =>
    existsSync(join(studio.folder, path)) ? readFileSync(join(studio.folder, path), 'utf8') : null;

  const product = {
    ...studio,
    ends,
    read,
    /** A turn of the chat in which the agent changes the file `path`. */
    turn: async (path, change) => {
      await studio.close('chat');
      studio.events.length = 0;
      const chats = (await studio.chats()).length;
      await studio.call('chat:send', { text: 'Weiter.', step: 'startseite', messageId: `m-${chats}` });
      await until(async () => (await studio.chats()).length > chats, 'the turn');
      await writeFile(join(studio.folder, path), change(read(path)));
      await studio.open('chat');
      await studio.idle();
      await studio.settled();
    },
    quiet: async () => {
      const { length } = await studio.states();
      await delay(800);
      assert.equal((await studio.states()).length, length);

      return length;
    },
  };
  // One of the two products has a component that opens on a press: it starts without that.
  await product.turn(HTML, (html) => html.replace(/<(\/?)(?:details|summary|button)\b/gu, '<$1div'));
  assert.equal(await product.quiet(), 'content' in first ? 1 : 2);

  return product;
};
const linked = (html) => `${html}\n${LINK}`;

for (const one of CASES) {
  test(`${one.id}: a component a turn makes operable is asked for that kind alone`, async (t) => {
    const studio = await drawnWith(t, one, { content: CONTENT, use: 'none' });
    await studio.statesWith({ [NAMED]: { content: drawing('Fremd'), use: USE } });
    await studio.turn(HTML, linked);
    await until(() => studio.ends() === 2, 'the later states');
    const [, later] = await studio.states();
    assert.deepEqual(asksIn(later.text), [NAMED]);
    assert.match(later.text, /Answer for it only \\*"use/u);
    assert.equal(studio.read(FILE), `${CONTENT}\n${USE}\n`);
    await studio.settled();

    await studio.call('state:undo');
    assert.equal(studio.read(FILE), `${CONTENT}\n`);
    await studio.call('state:redo');
    assert.equal(studio.read(FILE), `${CONTENT}\n${USE}\n`);
    assert.equal(await studio.quiet(), 2);
    assert.deepEqual(
      studio.events.filter(({ type }) => type === 'error'),
      [],
    );
  });

  test(`${one.id}: "none" stands, also after a further turn, undo and redo`, async (t) => {
    const studio = await drawnWith(t, one, { content: CONTENT, use: 'none' });
    await studio.statesWith({ [NAMED]: { use: 'none' } });
    await studio.turn(HTML, linked);
    await until(() => studio.ends() === 2, 'the later question');
    await studio.turn(HTML, (html) => `${html}\n<button>Noch</button>`);
    await studio.call('state:undo');
    await studio.call('state:undo');
    await studio.call('state:redo');
    assert.equal(await studio.quiet(), 2);
    assert.equal(studio.read(FILE), `${CONTENT}\n`);
  });

  test(`${one.id}: what stays static or shows both kinds already is not asked for`, async (t) => {
    const studio = await drawnWith(t, one, { content: CONTENT, use: USE });
    await studio.turn(HTML, (html) => `${html}\n<span>Mehr</span>`);
    assert.equal(await studio.quiet(), 1);
    await studio.turn(HTML, linked);
    assert.equal(await studio.quiet(), 1);
  });

  test(`${one.id}: a kind left out twice is no "none": the next question asks for it, none comes for it alone`, async (t) => {
    const studio = await drawnWith(t, one, { use: 'none' });
    await studio.statesWith({ [NAMED]: { content: CONTENT, use: USE } });
    await studio.turn(HTML, linked);
    await until(() => studio.ends() === 2, 'the later question');
    const later = (await studio.states()).at(-1);
    assert.doesNotMatch(later.text, /Answer for it only/u);
    assert.equal(await studio.quiet(), 3);
    assert.equal(studio.read(FILE), `${CONTENT}\n${USE}\n`);
  });

  test(`${one.id}: undo in the middle drops the question, redo asks it again`, async (t) => {
    const studio = await drawnWith(t, one, { content: CONTENT, use: 'none' });
    await studio.statesWith({ [NAMED]: { use: USE } });
    await studio.close('states-open');
    await studio.turn(HTML, linked);
    await until(async () => (await studio.states()).length === 2, 'the later question');
    await studio.call('state:undo');
    await studio.open('states-open');
    assert.equal(await studio.quiet(), 2);
    assert.equal(studio.read(FILE), `${CONTENT}\n`);
    await studio.call('state:redo');
    await until(() => studio.ends() === 2, 'the states after redo');
    assert.equal(studio.read(FILE), `${CONTENT}\n${USE}\n`);
    assert.equal((await studio.states()).length, 3);
  });
}

test('what can be operated is read from the tag, its place, its class, what it holds and the SDK', () => {
  const at = (id) => `components/${id}/${id}.html`;
  const isOperable = (html, { place = '<p studio-component-a></p>', source = '', more = [] } = {}) =>
    operableIn([
      ['pages/start/page.html', place],
      [at('a'), html],
      ['components/a/a.component.ts', source],
      ...more,
    ]).has('components/a');
  for (const html of [
    '<b>x</b>',
    '<a>x</a>',
    '<img (load)="x()">',
    '<i tabindex="-1"></i>',
    '<input type="hidden">',
    '<et-divider />',
  ])
    assert.equal(isOperable(html), false, html);
  for (const html of [
    '@if (x()) { <a [href]="y()">x</a> }',
    '<div (click)="x()"></div>',
    '<summary>x</summary>',
    '<et-checkbox />',
    '<et-select />',
  ])
    assert.equal(isOperable(html), true, html);
  assert.equal(isOperable('x', { place: '<a href="#" studio-component-a></a>' }), true);
  assert.equal(isOperable('x', { place: '<a href="#"><p studio-component-a></p></a>' }), true);
  assert.equal(isOperable('x', { place: '<div (keydown)="x()"><p studio-component-a></p></div>' }), false);
  assert.equal(isOperable('x', { source: "host: { '(click)': 'x()' }," }), true);
  assert.equal(isOperable('<p studio-component-b></p>', { more: [[at('b'), '<button>x</button>']] }), true);
});
