import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { productWritesSettled } from './queue.mjs';

const fixtureOf = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const SPACING = await fixtureOf('spacing-round-1.json');
const LOGOS = {
  '.json': await fixtureOf('logo-round-1.json'),
  '-a.svg': await fixtureOf('logo-round-1-a.svg'),
  '-a-small.svg': await fixtureOf('logo-round-1-a-small.svg'),
};
const SAID = 'Runde verworfen.';
const ALTERNATIVE = { name: 'Anders', why: 'Weil.', recommended: true };

const pageOf = (dir, html) => optionOf(dir, 'seite', html, { page: { name: 'Team' } });
const optionOf = (dir, id, html, more = {}) => ({
  [`${dir}/${id}.html`]: html,
  [`${dir}/${id}.css`]: 'h2 { margin: 4px; }',
  [`${dir}/${id}.json`]: JSON.stringify({ ...ALTERNATIVE, ...more }),
});
const pageRoundsOf = (pageId) => (state) =>
  state.pageId === pageId
    ? state.layoutRounds.filter(({ number }) => number > (state.adoptedUpTo.startseite ?? 0))
    : [];
/** The round the row of page `pageId` names, for the sign beside it. */
const signOf = (state, pageId) =>
  state.pages.find(({ id }) => id === pageId)?.openRounds.find(({ kind }) => kind === 'page')?.number;
const sectionRoundsOf = (key) => (state) =>
  state.sectionRounds.filter(
    ({ section, component, after }) => `${component ? 'component' : after ? 'new' : 'section'}:${section}` === key,
  );
const foundationRoundsOf = (step, key) => (state) =>
  state[key].filter(({ number }) => number > (state.adoptedUpTo[step] ?? 0));
const pickStart = async (folder) => {
  for (const file of await readdir(join(folder, 'start')))
    if (/^(?:logo|spacing)-round-/u.test(file)) await rm(join(folder, 'start', file), { recursive: true });
  await adoptOption(folder, { step: 'startseite', round: 1, id: 'seite' });
};

const KINDS = [
  {
    kind: 'start page',
    at: { step: 'startseite' },
    roundsOf: () => pageRoundsOf('start'),
    first: 2,
    filesOf: ({ further }, number) => pageOf(`pages/start/layouts-round-${number}`, further),
    prepare: pickStart,
  },
  {
    kind: 'further page never picked',
    at: { step: 'startseite', pageId: 'team' },
    page: 'team',
    roundsOf: () => pageRoundsOf('team'),
    filesOf: ({ further }, number) => pageOf(`pages/team/layouts-round-${number}`, further),
    prepare: pickStart,
  },
  {
    kind: 'further page picked before',
    at: { step: 'startseite', pageId: 'team' },
    page: 'team',
    first: 2,
    roundsOf: () => pageRoundsOf('team'),
    filesOf: ({ further }, number) => pageOf(`pages/team/layouts-round-${number}`, further),
    prepare: async (folder, one) => {
      await pickStart(folder);
      await writeFiles(folder, pageOf('pages/team/layouts-round-1', one.further));
      await adoptOption(folder, { step: 'startseite', round: 1, id: 'seite', pageId: 'team' });
    },
  },
  {
    kind: 'section',
    at: ({ section }) => ({ step: 'startseite', section }),
    roundsOf: ({ section }) => sectionRoundsOf(`section:${section}`),
    filesOf: ({ section }, number) =>
      optionOf(`pages/start/${section}-round-${number}`, 'a', '<h2>Anders</h2>', { section: { name: 'Anders' } }),
    prepare: pickStart,
  },
  {
    kind: 'new section',
    at: { step: 'startseite', section: 'new-sections', after: true },
    roundsOf: () => sectionRoundsOf('new:new-sections'),
    filesOf: ({ section }, number) =>
      optionOf(`pages/start/new-sections-round-${number}`, 'a', '<h2>Neu</h2>', {
        section: { id: `neu-${number}`, name: 'Neu', after: section },
      }),
    prepare: pickStart,
  },
  {
    kind: 'component',
    at: ({ component }) => ({ step: 'startseite', section: component, component: true }),
    roundsOf: ({ component }) => sectionRoundsOf(`component:${component}`),
    filesOf: ({ component }, number) =>
      optionOf(`components/${component}/${component}-round-${number}`, 'a', '<h2>Anders</h2>'),
    prepare: pickStart,
  },
  {
    kind: 'foundation',
    at: { step: 'abstaende' },
    roundsOf: () => foundationRoundsOf('abstaende', 'spacingRounds'),
    filesOf: (_one, number) => ({ [`start/spacing-round-${number}.json`]: SPACING }),
    prepare: pickStart,
  },
  {
    kind: 'logo',
    at: { step: 'logo' },
    roundsOf: () => foundationRoundsOf('logo', 'logoRounds'),
    filesOf: (_one, number) =>
      Object.fromEntries(Object.entries(LOGOS).map(([end, text]) => [`start/logo-round-${number}${end}`, text])),
    prepare: pickStart,
  },
];

const PICKED = /^(?:pages\/[^/]+\/(?:page|content)\.|elements\/|foundations\/|components\/[^/]+\/[^/]+$|assets\/)/u;
const SETTLED = /(?:^start\/adopted|\/changes)\.json$/u;
const textsIn = async (folder, isWanted) => {
  const files = (await readdir(folder, { recursive: true, withFileTypes: true })).filter((one) => one.isFile());
  const paths = files.map((one) => relative(folder, join(one.parentPath, one.name))).sort();

  return Object.fromEntries(
    await Promise.all(paths.filter(isWanted).map(async (path) => [path, await readFile(join(folder, path), 'utf8')])),
  );
};
const pickedIn = (folder) => textsIn(folder, (path) => PICKED.test(path) && !SETTLED.test(path));
const settledIn = (folder) => textsIn(folder, (path) => SETTLED.test(path));

/** Writes the files of `plan.json` for the message `Zeichne.`, the ones after the first once the file `go` is there. */
const DRAWING_CLAUDE = (dir, folder) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const { dir, folder } = ${JSON.stringify({ dir, folder })};
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
let count = 0;
const idOf = () => process.pid + '-' + ++count;
const write = ([name, text]) => {
  const id = 'w' + idOf();
  const file = path.join(folder, name);
  line({ type: 'assistant', message: { id: 'm' + id, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: file, content: text } }] } });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
};
const end = (text) => {
  line({ type: 'assistant', message: { id: 'a' + idOf(), content: [{ type: 'text', text }] } });
  line({ type: 'result', is_error: false, duration_ms: 1, result: text });
};
const act = (said) => {
  if (!said.includes('Zeichne.')) return end('Gut.');
  const [first, ...rest] = JSON.parse(fs.readFileSync(path.join(dir, 'plan.json'), 'utf8'));
  write(first);
  const finish = () => {
    if (!fs.existsSync(path.join(dir, 'go'))) return setTimeout(finish, 30);
    rest.forEach(write);
    end('Fertig.');
  };
  finish();
};
process.on('SIGTERM', () => process.exit(0));
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  for (const one of chunk.split('\\n').filter(Boolean)) act(JSON.stringify(JSON.parse(one).message.content));
});
setInterval(() => undefined, 1000);
`;

for (const one of CASES)
  for (const { kind, at, page, roundsOf, first = 1, filesOf, prepare } of KINDS)
    test(`${one.id}, ${kind}: a dropped round is no longer open, a newer one stays, undo brings it back`, async (t) => {
      const [older, newer, later] = [first, first + 1, first + 2];
      const studio = await studioWith(t, {
        ...one,
        prepare: async (folder) => {
          await prepare(folder, one);
          await writeFiles(folder, { ...filesOf(one, older), ...filesOf(one, newer) });
        },
      });
      const shown = () => studio.events.findLast(({ type }) => type === 'start');
      const open = () => roundsOf(one)(shown()).map(({ number }) => number);
      const isOpen = (numbers) =>
        until(() => shown() && open().join() === numbers.join(), `open ${numbers}`).catch((error) => {
          throw new Error(`${error.message}, but ${open()}; ${shown()?.quietErrors}`);
        });
      const drop = async (round) => {
        await studio.call('option:adopt', {
          ...(typeof at === 'function' ? at(one) : at),
          round,
          drop: true,
          text: SAID,
        });
        await productWritesSettled();
      };
      const undo = async () => {
        await studio.call('state:undo');
        await productWritesSettled();
      };
      const told = async (text) => {
        const count = (await studio.chats()).length;
        await studio.call('chat:send', { text, step: 'startseite' });
        await until(async () => (await studio.chats()).length > count, 'the message at the agent');
        await until(() => studio.chatIdle(), 'the answer');

        return (await studio.chats()).at(-1).text.split(SAID).length - 1;
      };
      await studio.open('chat');
      if (page) await studio.call('page:show', { pageId: page });
      await isOpen([older, newer]);
      const before = await pickedIn(studio.folder);
      studio.events.length = 0;

      await drop(older);
      await isOpen([newer]);
      assert.deepEqual(await pickedIn(studio.folder), before, 'the page stands as before');
      assert.equal(studio.events.filter(({ type, text }) => type === 'noted' && text === SAID).length, 1);
      await undo();
      await isOpen([older, newer]);

      await drop(newer);
      await isOpen([]);
      assert.deepEqual(await pickedIn(studio.folder), before, 'the page stands as before');
      if (at.step === 'startseite' && !at.section)
        assert.equal(signOf(shown(), page ?? 'start'), undefined, 'the sign is gone');
      if (kind === 'further page never picked') assert.equal(shown().pageId, 'start');
      await undo();
      await isOpen([older, newer]);
      if (page) assert.equal(shown().pageId, page);
      assert.deepEqual(await studio.chats(), [], 'the agent is not started');
      assert.ok(!studio.events.some(({ type, busy }) => type === 'busy' && busy), 'the agent stays still');

      assert.equal(await told('Hallo.'), 0, 'a drop that was undone is not told');
      studio.events.length = 0;
      await drop(newer);
      await isOpen([]);
      assert.equal(await told('Weiter.'), 1, 'told with the next message');
      assert.equal(await told('Und weiter.'), 0, 'told once');

      await writeFiles(studio.folder, filesOf(one, later));
      await isOpen([later]);
    });

const REFUSAL = /Die Runde ist noch in Arbeit|Der Agent ändert diese Stelle gerade/u;
const isMarkup = ([path]) => path.endsWith('.html') || path.endsWith('.svg');

/** The agent stands in the middle of `files`, its first file is written. */
const drawing = async (t, one, { prepare, files }) => {
  const studio = await studioWith(t, { ...one, prepare });
  await writeFile(join(studio.userData, 'bin/claude'), DRAWING_CLAUDE(studio.userData, studio.folder), { mode: 0o755 });
  const plan = Object.entries(files).sort((a, b) => isMarkup(b) - isMarkup(a));
  await writeFile(join(studio.userData, 'plan.json'), JSON.stringify(plan));
  const [[path, text]] = plan;
  const shown = () => studio.events.findLast(({ type }) => type === 'start');
  await until(shown, 'the first state');

  return {
    ...studio,
    shown,
    draw: async (pageId) => {
      await studio.call('chat:send', { text: 'Zeichne.', step: 'startseite', pageId });
      await until(
        async () => (await readFile(join(studio.folder, path), 'utf8').catch(() => null)) === text,
        'the first file',
      );
    },
    finish: async () => {
      await studio.open('go');
      await until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the end of the turn');
      await productWritesSettled();
    },
    drop: async (at, round) => {
      await studio.call('option:adopt', { ...at, round, drop: true, text: SAID });
      await productWritesSettled();
    },
    dropsNoted: () => studio.events.filter(({ type, text: said }) => type === 'noted' && said === SAID).length,
  };
};
const assertRefused = async (studio, at, round) => {
  const before = await settledIn(studio.folder);
  await assert.rejects(studio.drop(at, round), REFUSAL);
  assert.deepEqual(await settledIn(studio.folder), before, 'nothing is settled');
  assert.equal(studio.dropsNoted(), 0, 'the chat has no line of it');
};
const changedOf = (files) =>
  Object.fromEntries(
    Object.entries(files).map(([path, text]) => [
      path,
      path.endsWith('.html') ? text.replace(/<\/(h1|h2)>/u, ' neu</$1>') : text.replace(/("why": ?")/u, '$1Neu. '),
    ]),
  );

for (const one of CASES)
  for (const { kind, at: place, page, roundsOf, first = 1, filesOf, prepare } of KINDS) {
    const at = typeof place === 'function' ? place(one) : place;
    const drops = async (studio) => {
      const open = () => roundsOf(one)(studio.shown()).map(({ number }) => number);
      await until(() => open().includes(first), 'the finished round');
      await studio.drop(at, first);
      await until(() => !open().includes(first), 'the dropped round');
      assert.equal(studio.dropsNoted(), 1);
    };

    test(`${one.id}, ${kind}: a new round is not dropped while the agent draws it`, async (t) => {
      const files = filesOf(one, first);
      const studio = await drawing(t, one, { prepare: (folder) => prepare(folder, one), files });
      if (page && first > 1) await studio.call('page:show', { pageId: page });
      await studio.draw(page);
      await assertRefused(studio, at, first);
      await studio.finish();
      if (page) await studio.call('page:show', { pageId: page });
      await drops(studio);
    });

    test(`${one.id}, ${kind}: an open round is not dropped while the agent changes it`, async (t) => {
      const files = filesOf(one, first);
      const studio = await drawing(t, one, {
        prepare: async (folder) => {
          await prepare(folder, one);
          await writeFiles(folder, files);
        },
        files: changedOf(files),
      });
      if (page) await studio.call('page:show', { pageId: page });
      await studio.draw(page);
      await assertRefused(studio, at, first);
      await studio.finish();
      await drops(studio);
    });
  }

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
