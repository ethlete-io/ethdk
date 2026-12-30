import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { adoptOption } from '../adopt.mjs';
import { studioWith, until } from './names-turn-studio.mjs';
import { writeFiles } from './section-pick.mjs';
import { productWritesSettled } from '../queue.mjs';

const fixtureOf = (name) => readFile(new URL(`./${name}`, import.meta.url), 'utf8');
const SPACING = await fixtureOf('spacing-round-1.json');
const LOGOS = {
  '.json': await fixtureOf('logo-round-1.json'),
  '-a.svg': await fixtureOf('logo-round-1-a.svg'),
  '-a-small.svg': await fixtureOf('logo-round-1-a-small.svg'),
};
export const SAID = 'Runde verworfen.';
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
const sectionRoundsOf = (key) => (state) =>
  state.sectionRounds.filter(
    ({ section, component, after }) => `${component ? 'component' : after ? 'new' : 'section'}:${section}` === key,
  );
const foundationRoundsOf = (step, key) => (state) =>
  state[key].filter(({ number }) => number > (state.adoptedUpTo[step] ?? 0));
export const pickStart = async (folder) => {
  for (const file of await readdir(join(folder, 'start')))
    if (/^(?:logo|spacing)-round-/u.test(file)) await rm(join(folder, 'start', file), { recursive: true });
  await adoptOption(folder, { step: 'startseite', round: 1, id: 'seite' });
};

export const KINDS = [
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
export const pickedIn = (folder) => textsIn(folder, (path) => PICKED.test(path) && !SETTLED.test(path));
export const settledIn = (folder) => textsIn(folder, (path) => SETTLED.test(path));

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

const isMarkup = ([path]) => path.endsWith('.html') || path.endsWith('.svg');

export const drawing = async (t, one, { prepare, files }) => {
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
