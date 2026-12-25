import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, ROUND, studioWith, until } from './fixtures/names-turn-studio.mjs';

for (const one of CASES) {
  test(`${one.id}: the better names land after the pick and the renderer hears of them`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.open('names');
    await studio.pick(1);

    await until(studio.isNamed, 'names on disk');
    await until(
      () => studio.events.some((event) => event.type === 'start' && JSON.stringify(event).includes('neuer-bereich')),
      'names in a start event',
    );
    await until(async () => !(await studio.ids()).components.includes(one.component), 'the old name is gone');
    assert.equal((await studio.asked()).length, 1);
    assert.deepEqual(
      studio.events.filter(({ type }) => type === 'error'),
      [],
    );
  });

  test(`${one.id}: the names wait for the end of an open turn`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('names');
    await studio.pick(1);
    await until(
      async () => (await studio.chats()).length && (await studio.ended()).length,
      'the names answered, the chat at work',
    );
    const before = await studio.ids();
    await delay(1000);

    assert.deepEqual(await studio.ids(), before);
    assert.ok(before.components.includes(one.component));
    await studio.open('chat');
    await until(studio.isNamed, 'names after the turn');
  });

  test(`${one.id}: an answer without names leaves no component with the id of a class, the reason is only in the log`, async (t) => {
    const studio = await studioWith(t, { ...one, answer: 'Das kann ich nicht.' });
    await studio.open('chat');
    await studio.open('names');
    await studio.pick(1);
    const before = await studio.ids();
    assert.ok(before.components.includes(one.component));

    await until(() => studio.logged.some((line) => /names of tomflix.*no JSON/u.test(line)), 'the reason in the log');
    await until(studio.chatIdle, 'the chat idle');
    await until(async () => !(await studio.ids()).components.includes(one.component), 'the id without a class');
    const after = await studio.ids();
    assert.deepEqual([after.elements, after.components.length], [before.elements, before.components.length]);
    assert.ok(!JSON.stringify(studio.events).includes('no JSON'));
    assert.deepEqual(
      studio.events.filter(({ type }) => type === 'error'),
      [],
    );
  });

  test(`${one.id}: what an answer calls one thing but cannot become one is asked for again, once`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    const dir = join(studio.folder, `${ROUND}1`);
    const kinds = ['tile', 'box'];
    const items = (kind) =>
      ['Eins', 'Zwei'].map((word) => `<div class="${kind}"><h3>${word}</h3><p>${word} mehr</p></div>`).join('');
    const sections = kinds.map(
      (kind) => `<section data-section="${kind}s" data-name="${kind}s">${items(kind)}</section>`,
    );
    const html = await readFile(join(dir, 'seite.html'), 'utf8');
    const at = html.lastIndexOf('</section>') + '</section>'.length;
    await writeFile(join(dir, 'seite.html'), html.slice(0, at) + sections.join('') + html.slice(at));
    const css = await readFile(join(dir, 'seite.css'), 'utf8');
    await writeFile(join(dir, 'seite.css'), `${css}\n[data-section="boxs"] h3 { color: red; }\n`);
    await studio.pick(1);
    await until(async () => (await studio.asked()).length === 1, 'the first question');
    await studio.answerWith({ names: { 'components/tile': 'Angebot' }, same: [['components/tile', 'components/box']] });
    await studio.open('names');

    await until(async () => (await studio.asked()).length === 2, 'the second question');
    await until(async () => (await studio.ids()).components.includes('angebot'), 'the first name');
    await delay(1000);
    assert.equal((await studio.asked()).length, 2);
  });
}
