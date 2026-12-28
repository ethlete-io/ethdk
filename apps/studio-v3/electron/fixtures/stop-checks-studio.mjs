import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { studioWith, until } from './names-turn-studio.mjs';
import { writeSectionPick } from './section-pick.mjs';
import { productWritesSettled } from '../queue.mjs';
import { historyOf, statesDirOf } from '../states.mjs';

export const OLD = 'assets/images/alt.svg';
export const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg"/>\n';
export const REPAIR = /Antworte nicht darauf/u;
const ASKED = JSON.stringify({
  step: 'startseite',
  questions: [
    {
      id: 'ton',
      text: 'Welcher Ton passt?',
      choice: 'single',
      options: [
        { id: 'ruhig', label: 'Ruhig' },
        { id: 'laut', label: 'Laut' },
      ],
      recommended: ['ruhig'],
      why: 'Ruhig passt zum Rest.',
    },
  ],
});
/** The rounds a turn on foundations writes: of each list only the option `ganz` is drawn. */
export const FOUNDATION_ROUNDS = {
  logo: 'start/logo-round-7',
  icons: 'start/icons-round-7',
  colors: 'start/colors-round-7',
};
const colors = { primary: '#5b7553', background: '#f7f4ec', text: '#2b2f28' };
const LOGOS = ['halb', 'leer', 'ganz'].map((id) => ({
  id,
  name: id,
  why: 'Passt.',
  recommended: id === 'halb',
  colors,
}));
const SETS = ['leer', 'ganz'].map((id) => ({
  id,
  set: 'drawn',
  name: id,
  style: 'ruhig',
  why: 'Passt.',
  recommended: id === 'leer',
}));
const LOGO_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect x="1" y="1" width="6" height="6" fill="#5b7553"/></svg>';
const ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M1 1h6" stroke="currentColor"/></svg>';
const COLORS_ROUND = readFileSync(new URL('./colors-round-1.json', import.meta.url), 'utf8');
const FAKE = (cli, dir, folder) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const { dir, folder, cli } = ${JSON.stringify({ dir, folder, cli })};
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
let count = 0;
const put = (name, text) => {
  const file = path.join(folder, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const write = (name, text) => {
  const file = path.join(folder, name);
  const id = 'w' + process.pid + '-' + ++count;
  if (cli === 'claude') {
    line({ type: 'assistant', message: { id: 'm' + id, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: file, content: text } }] } });
    put(name, text);
    line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
  } else {
    const item = { id, type: 'file_change', changes: [{ path: file, kind: 'update' }] };
    line({ type: 'item.started', item });
    put(name, text);
    line({ type: 'item.completed', item: { ...item, status: 'completed' } });
  }
};
const copyRound = (to) => {
  const from = path.join(folder, 'pages/start/layouts-round-1');
  for (const name of fs.readdirSync(from).filter((one) => one.startsWith('seite.')))
    write('pages/start/' + to + '/' + name, fs.readFileSync(path.join(from, name), 'utf8'));
};
const reached = () => setTimeout(() => fs.writeFileSync(path.join(dir, 'reached'), ''), 300);
const end = (text) => {
  if (cli === 'claude') {
    line({ type: 'assistant', message: { id: 'a' + process.pid + Date.now(), content: [{ type: 'text', text }] } });
    line({ type: 'result', is_error: false, duration_ms: 1, result: text });
  } else {
    line({ type: 'item.completed', item: { id: 'i0', type: 'agent_message', text } });
    line({ type: 'turn.completed' });
    process.exit(0);
  }
};
const act = (text) => {
  // Codex gets the agent prompt with the message, and the prompt quotes „Baue, was …“.
  const builds = /Baue(?!, was)/u.test(text);
  fs.appendFileSync(path.join(dir, 'log.jsonl'), JSON.stringify({ kind: 'chat', text, pid: process.pid }) + '\\n');
  if (cli === 'codex') line({ type: 'thread.started', thread_id: 'thread-1' });
  if (${REPAIR}.test(text)) {
    write('${OLD}', 'repaired');
    write('elements/weiteres/element.html', 'half');
    return reached();
  }
  if (text.includes('Frag mich')) {
    write('start/questions.json', ${JSON.stringify(ASKED)});
    if (builds) copyRound('layouts-round-2');
    return end('Gefragt.');
  }
  if (text.includes('Nachtrag')) {
    write('${OLD}', 'zwei');
    write('elements/drittes/element.html', 'zwei');
    if (text.includes('läuft')) return reached();
    if (text.includes('Fragen')) write('start/questions.json', '{ kaputt');
    else copyRound('layouts-round-3');
    return end('Auch gut.');
  }
  if (text.includes('Entwürfe')) {
    const from = path.join(folder, 'pages/start/layouts-round-1');
    const to = 'pages/start/layouts-round-2/';
    if (!text.includes('nur halb'))
      for (const name of fs.readdirSync(from).filter((one) => one.startsWith('seite.')))
        write(to + name.replace('seite', 'eins'), fs.readFileSync(path.join(from, name), 'utf8'));
    write(to + 'zwei.html', fs.readFileSync(path.join(from, 'seite.html'), 'utf8'));
    write(to + 'icons/zwei/pfeil.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
    return reached();
  }
  if (text.includes('Grundlagen')) {
    const { logo, icons, colors } = ${JSON.stringify(FOUNDATION_ROUNDS)};
    const isHalf = text.includes('nur halb');
    write(logo + '.json', ${JSON.stringify(JSON.stringify({ note: 'Neu', replies: ['Andere'], logos: LOGOS }))});
    write(logo + '-halb-small.svg', '${LOGO_SVG}');
    write(icons + '.json', ${JSON.stringify(JSON.stringify({ note: 'Neu', replies: ['Andere'], sets: SETS }))});
    write(colors + '.json', isHalf ? '{"palettes": [' : ${JSON.stringify(COLORS_ROUND)});
    if (!isHalf) {
      write(logo + '-ganz.svg', '${LOGO_SVG}');
      write(logo + '-ganz-small.svg', '${LOGO_SVG}');
      write(icons + '/ganz/pfeil.svg', '${ICON_SVG}');
    }
    return reached();
  }
  if (text.includes('Befehl')) {
    line({ type: 'item.started', item: { id: 'c1', type: 'command_execution', command: 'x' } });
    put('${OLD}', 'half');
    return reached();
  }
  if (text.includes('Bereich gewählt')) {
    const own = fs.readdirSync(path.join(folder, 'elements')).filter((name) => fs.existsSync(path.join(folder, 'elements', name, name + '.html')));
    for (const name of own) write('elements/' + name + '/' + name + '.html', 'half');
    if (!builds) {
      write('elements/neues/element.html', 'half');
      return reached();
    }
  }
  if (builds) {
    write('${OLD}', 'half');
    write('elements/neues/element.html', 'half');
    if (text.includes('Fragen')) {
      write('start/questions.json', '{ kaputt');
      return end('Gut gemacht.');
    }
    copyRound('layouts-round-2');
  }
  end('Gut gemacht.');
};
let input = '';
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  if (cli === 'codex') return (input += chunk);
  for (const one of chunk.split('\\n').filter(Boolean)) act(JSON.stringify(JSON.parse(one).message.content));
}).on('end', () => cli === 'codex' && act(input));
setInterval(() => undefined, 1000);
`;

export const filesOf = async (folder) => {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = entries.filter((entry) => entry.isFile()).map(({ parentPath, name }) => join(parentPath, name));
  const own = paths
    .filter((path) => !/\/(?:comments\/|start\/(?:chat|agent-sessions)\.json(?:\.[\w.-]+\.tmp)?$)/u.test(path))
    .sort();

  return Object.fromEntries(await Promise.all(own.map(async (path) => [path, await readFile(path, 'utf8')])));
};

export const begun = async (t, one, cli, { prepare = () => undefined, more = {} } = {}) => {
  const looks = { begun: 0, rounds: [], end: Promise.withResolvers() };
  // Before the hooks of the fixture: closing Studio waits for the check this holds.
  t.after(() => looks.end.resolve());
  const renderCheck = async (state, round) => {
    looks.begun++;
    looks.rounds.push(round);
    await looks.end.promise;

    return { shots: [], findings: [], only: null };
  };
  const studio = await studioWith(t, {
    ...one,
    more: { layoutFanOut: { renderCheck }, ...more },
    prepare: async (folder) => {
      await mkdir(join(folder, 'assets/images'), { recursive: true });
      await writeFile(join(folder, OLD), PICTURE);
      await prepare(folder);
    },
  });
  await writeFile(join(studio.userData, 'bin', cli), FAKE(cli, studio.userData, studio.folder), { mode: 0o755 });
  await writeFile(join(studio.userData, 'studio-v3-agent.json'), JSON.stringify({ cli }));
  const dir = statesDirOf(studio.userData, studio.project, 'tomflix');
  await until(async () => (await historyOf(dir)).states.length === 1, 'the first state');
  await studio.untilShown('start', 1);
  const idle = async () => {
    await until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the end of the work');
    await productWritesSettled();
  };
  const send = (text) => studio.call('chat:send', { text, step: 'startseite' });
  await send('Hallo.');
  await idle();
  const note = () =>
    studio.call('comment:add', {
      comment: { step: 'startseite', round: null, option: 'start', optionName: 'Start', x: 0.5, y: 0.5, text: 'Luft.' },
    });

  return {
    ...studio,
    looks,
    dir,
    idle,
    send,
    note,
    read: (path) => readFile(join(studio.folder, path), 'utf8'),
    reached: () => until(() => existsSync(join(studio.userData, 'reached')), 'the work'),
    before: await filesOf(studio.folder),
  };
};

/** Asserts that of the rounds in `FOUNDATION_ROUNDS` only the drawn options stand, on disk and for the person. */
export const assertWholeFoundations = async ({ folder, events }) => {
  const files = Object.keys(await filesOf(join(folder, 'start'))).map((path) => relative(folder, path));
  assert.deepEqual(
    files.filter((path) => path.includes('-round-7')),
    [
      `${FOUNDATION_ROUNDS.colors}.json`,
      `${FOUNDATION_ROUNDS.icons}.json`,
      `${FOUNDATION_ROUNDS.icons}/ganz/pfeil.svg`,
      `${FOUNDATION_ROUNDS.logo}-ganz-small.svg`,
      `${FOUNDATION_ROUNDS.logo}-ganz.svg`,
      `${FOUNDATION_ROUNDS.logo}.json`,
    ],
  );
  const state = events.findLast(({ type }) => type === 'start');
  const optionsOf = (rounds, key) =>
    rounds.find(({ number }) => number === 7)?.[key].map(({ id, recommended }) => [id, recommended]);
  assert.deepEqual(optionsOf(state.logoRounds, 'logos'), [['ganz', false]]);
  assert.deepEqual(optionsOf(state.iconRounds, 'sets'), [['ganz', false]]);
  assert.ok(optionsOf(state.colorRounds, 'palettes')?.length);
  assert.ok(state.logoSvgs['7:ganz']);
};

export const checksBegun = ({ looks }) => until(() => looks.begun > 0, 'the checks');

export const pickBegun = (t, one, cli) =>
  begun(t, one, cli, {
    prepare: (folder) =>
      writeSectionPick(folder, { name: one.id, section: one.section, piece: one.component }, { replaces: true }),
  });

export const askedIn = (studio) =>
  studio.events.filter(({ type, set }) => type === 'questions' && set.questions.length);
