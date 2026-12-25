import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { openPinsOf } from '../src/app/canvas-layout.ts';
import { copyOfCase } from './fixtures/case-dir.mjs';
import { PICKS, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { startStateOf } from './product-state.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const BRIEF = {
  variants: [
    {
      id: 'ruhig',
      name: 'Ruhiger Abend',
      direction: 'Für Paare am Abend; zählt: schnell etwas finden.',
      why: 'Ein ruhiger Abend.',
    },
    {
      id: 'laut',
      name: 'Buntes Sofa',
      recommended: true,
      direction: 'Für Familien; zählt: was Kinder sehen.',
      why: 'Ein Sofa für alle.',
    },
  ],
};

const htmlOf = (title) =>
  `<header data-section="kopf"><nav><a href="#">Start</a></nav></header>\n<main data-section="regal"><h1>${title}</h1></main>\n`;
const cssOf = (id) => `.${id} { display: grid; }\n`;

const FAKE_CLAUDE = (dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const dir = ${JSON.stringify(dir)};
const htmlOf = ${htmlOf.toString()};
const cssOf = ${cssOf.toString()};
const brief = ${JSON.stringify(JSON.stringify(BRIEF))};
const argv = process.argv.slice(2);
const flag = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
const sessionId = flag('--session-id') ?? flag('--resume');
const roles = { '': 'names', 'Read,Write,Edit,Glob,Grep': 'worker' };
const role = roles[flag('--tools')] ?? 'parent';
fs.appendFileSync(path.join(dir, 'launches.jsonl'), JSON.stringify({ sessionId, role }) + '\\n');
process.on('SIGTERM', () => setTimeout(() => process.exit(0), 3000));
const plan = fs.existsSync(path.join(dir, 'plan.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'plan.json'), 'utf8')) : null;
let n = 0;
let variant = null;
let files = null;
let buffer = '';
let queue = Promise.resolve();
const emit = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
const gate = (name) => new Promise((resolve) => {
  const check = () => (fs.existsSync(path.join(dir, 'gates', name)) ? resolve() : setTimeout(check, 20));
  check();
});
const reply = (text) => {
  emit({ type: 'assistant', message: { id: 'msg-' + sessionId + '-' + n, content: [{ type: 'text', text }] } });
  emit({ type: 'result', is_error: false, duration_ms: 1, result: text });
};
const streamWrite = (file) => {
  const id = 'tool-' + sessionId + '-' + n + '-' + file;
  emit({ type: 'assistant', message: { id: 'msg-' + id, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: path.join(process.cwd(), file) } }] } });
};
const runPlan = async (steps) => {
  for (const step of steps) {
    if (step.gate) await gate(step.gate);
    if (step.stream) streamWrite(step.stream);
    if (step.write) {
      fs.mkdirSync(path.dirname(path.join(process.cwd(), step.write)), { recursive: true });
      fs.writeFileSync(path.join(process.cwd(), step.write), step.text);
    }
    if (step.reply) reply(step.reply);
    if (step.exit) process.exit(1);
  }
};
const answer = async (text) => {
  if (role === 'names') return;
  n++;
  if (role === 'worker' && !variant) {
    variant = /id \`([a-z0-9-]+)\`/.exec(text)[1];
    files = { html: /\`([^\`]+\\.html)\`/.exec(text)[1], css: /\`([^\`]+\\.css)\`/.exec(text)[1] };
  }
  fs.appendFileSync(path.join(dir, 'turns.jsonl'), JSON.stringify({ sessionId, role, variant, n }) + '\\n');
  const asked = Object.keys(plan ?? {}).find((key) => key.startsWith('Wunsch ') && text.includes(key)) ?? n;
  if (role === 'parent' && plan?.[asked]) return runPlan(plan[asked]);
  if (role === 'parent' && n > 1) return reply('Gut.');
  await gate(role === 'parent' ? 'parent-' + n : variant + '-' + n);
  if (role === 'parent') return reply(brief);
  fs.writeFileSync(path.join(process.cwd(), files.html), htmlOf(variant));
  fs.writeFileSync(path.join(process.cwd(), files.css), cssOf(variant));
  reply('Die Seite steht.');
};
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  buffer += chunk;
  const lines = buffer.split('\\n');
  buffer = lines.pop();
  for (const line of lines.filter(Boolean)) {
    const text = JSON.parse(line).message.content;
    queue = queue.then(() => answer(text));
  }
});
setInterval(() => undefined, 1000);
`;

const until = async (check, what) => {
  for (let tries = 0; tries < 600; tries++) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail(`timed out: ${what}`);
};

const studioWith = async ({ plan = null, prepare, keepPage = false }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-round-starts-'));
  const project = copyOfCase('STUDIO_V3_FAN_OUT_CASE', 'studio-v3-round-starts-project-');
  const folder = join(project, '.ethlete', 'design', 'tomflix');
  if (!keepPage) await rm(join(folder, 'pages', 'start'), { recursive: true, force: true });
  await rm(join(folder, 'start', 'agent-sessions.json'), { force: true });
  const prepared = await prepare(folder);
  const bin = join(dir, 'bin');
  await mkdir(bin);
  await mkdir(join(dir, 'gates'));
  const steps = typeof plan === 'function' ? plan(prepared) : plan;
  if (steps) await writeFile(join(dir, 'plan.json'), JSON.stringify(steps));
  await writeFile(join(bin, 'claude'), FAKE_CLAUDE(dir), { mode: 0o755 });
  await writeFile(join(dir, 'studio-v3-agent.json'), JSON.stringify({ cli: 'claude' }));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: '',
    STUDIO_V3_AGENT_LOG: '',
    CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
    CODEX_HOME: join(dir, 'codex-config'),
  });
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
  });
  const jsonl = (name) => readFile(join(dir, name), 'utf8').then(completeJsonlLines, () => []);

  return {
    folder,
    events,
    call: (name, request) => handlers.get(name)({}, request),
    request: { key: 'tomflix', productId: 'tomflix' },
    launches: () => jsonl('launches.jsonl'),
    turns: () => jsonl('turns.jsonl'),
    open: (name) => writeFile(join(dir, 'gates', name), ''),
    close: async () => {
      await stop();
      process.env = previous;
      await rm(dir, { recursive: true, force: true });
      await rm(project, { recursive: true, force: true });
    },
  };
};

const starts = (events) => events.filter((event) => event.type === 'start');
const busyEnds = (events) => events.filter((event) => event.type === 'busy' && !event.busy).length;
const lastStart = (events) => starts(events).at(-1);
const layoutRoundOf = (start, number) => start?.layoutRounds?.find((round) => round.number === number) ?? null;
const shownOf = (round, key = 'variants') =>
  (round?.[key] ?? []).map(({ id, name, drawing }) => [id, name, drawing ? drawing.split('\n')[0] : 'drawn']);

const variantFiles = (id, name) => [
  { write: `pages/start/layouts-round-2/${id}.html`, text: htmlOf(name) },
  { write: `pages/start/layouts-round-2/${id}.css`, text: cssOf(id) },
  { write: `pages/start/layouts-round-2/${id}.json`, text: JSON.stringify({ name, why: 'Weil.', recommended: false }) },
];

test(
  'a layout round 2 shows a placeholder per variant before its files land, each replaced alone',
  { timeout: 60_000 },
  async () => {
    const studio = await studioWith({
      plan: {
        1: [
          { stream: 'pages/start/layouts-round-2/ruhig.html' },
          { stream: 'pages/start/layouts-round-2/laut.html' },
          { gate: 'a1' },
          ...variantFiles('ruhig', 'Ruhiger Abend'),
          { gate: 'a2' },
          ...variantFiles('laut', 'Buntes Sofa'),
          { gate: 'a3' },
          { reply: 'Zwei neue Aufbauten.' },
        ],
      },
      prepare: async (folder) => {
        const round = join(folder, 'pages', 'start', 'layouts-round-1');
        await mkdir(round, { recursive: true });
        await writeFile(join(round, 'alt.html'), htmlOf('Alt'));
        await writeFile(join(round, 'alt.css'), cssOf('alt'));
        await writeFile(join(round, 'alt.json'), JSON.stringify({ name: 'Alt', why: 'Weil.', recommended: true }));
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await until(() => layoutRoundOf(lastStart(studio.events), 1), 'round 1 shown');
      await studio.call('chat:send', { ...studio.request, text: 'Noch eine Runde.', step: 'startseite' });
      await until(() => layoutRoundOf(lastStart(studio.events), 2), 'round 2 before any file lands');
      assert.deepEqual(shownOf(layoutRoundOf(lastStart(studio.events), 2)), [
        ['laut', 'Variante 2', 'Wird gezeichnet'],
        ['ruhig', 'Variante 1', 'Wird gezeichnet'],
      ]);
      const since = starts(studio.events).length - 1;
      assert.equal((await studio.launches()).filter(({ role }) => role === 'worker').length, 0);

      await studio.open('a1');
      await until(
        () => shownOf(layoutRoundOf(lastStart(studio.events), 2))[1]?.[2] === 'drawn',
        'ruhig replaces its placeholder',
      );
      assert.deepEqual(shownOf(layoutRoundOf(lastStart(studio.events), 2)), [
        ['laut', 'Variante 2', 'Wird gezeichnet'],
        ['ruhig', 'Ruhiger Abend', 'drawn'],
      ]);

      await studio.open('a2');
      await until(
        () => shownOf(layoutRoundOf(lastStart(studio.events), 2)).every(([, , state]) => state === 'drawn'),
        'laut replaces its placeholder',
      );
      const ends = busyEnds(studio.events);
      await studio.open('a3');
      await until(() => busyEnds(studio.events) > ends, 'turn end');
      await delay(300);
      assert.deepEqual(
        shownOf(layoutRoundOf(lastStart(studio.events), 2)).map(([id, , state]) => [id, state]),
        [
          ['laut', 'drawn'],
          ['ruhig', 'drawn'],
        ],
      );
      assert.ok(
        starts(studio.events)
          .slice(since)
          .every(
            (start) =>
              layoutRoundOf(start, 2)
                ?.variants.map(({ id }) => id)
                .join() === 'laut,ruhig',
          ),
        'round 2 keeps its variants in one order while they land',
      );
    } finally {
      await studio.close();
    }
  },
);

test(
  'the brief turn shows a planning placeholder held past its end until the fan-out shows the variants',
  { timeout: 60_000 },
  async () => {
    const studio = await studioWith({
      prepare: (folder) => rm(join(folder, 'foundations', 'icons', 'icons.json'), { force: true }),
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, step: 'icons', round: 1, id: 'a', text: 'Icons.' });
      await until(async () => (await studio.turns()).length === 1, 'the brief turn');
      await until(() => layoutRoundOf(lastStart(studio.events), 1), 'round 1 at turn start');
      const planning = layoutRoundOf(lastStart(studio.events), 1);
      assert.deepEqual(
        shownOf(planning),
        [1, 2, 3].map((at) => [`plant-${at}`, `Variante ${at}`, 'Wird geplant']),
      );
      assert.equal(planning.variants[0].inWork, true);
      const since = starts(studio.events).length - 1;

      await studio.open('parent-1');
      await until(
        () => shownOf(layoutRoundOf(lastStart(studio.events), 1)).length === 2,
        'the fan-out placeholders take over',
      );
      assert.deepEqual(shownOf(layoutRoundOf(lastStart(studio.events), 1)), [
        ['ruhig', 'Ruhiger Abend', 'Wird gezeichnet'],
        ['laut', 'Buntes Sofa', 'Wird gezeichnet'],
      ]);
      assert.ok(
        starts(studio.events)
          .slice(since)
          .every((start) => layoutRoundOf(start, 1)),
        'round 1 never leaves the canvas between the brief turn end and the fan-out',
      );
      await studio.open('ruhig-1');
      await studio.open('laut-1');
      await until(
        () => shownOf(layoutRoundOf(lastStart(studio.events), 1)).every(([, , state]) => state === 'drawn'),
        'both drawn',
      );
      assert.ok(!shownOf(layoutRoundOf(lastStart(studio.events), 1)).some(([id]) => id.startsWith('plant')));
    } finally {
      await studio.close();
    }
  },
);

test(
  'the direction step opened by the pick of a logo shows its round at turn start until the file lands',
  { timeout: 60_000 },
  async () => {
    const studio = await studioWith({
      plan: ({ round }) => ({
        1: [
          { gate: 'c1' },
          { stream: 'start/round-1.json' },
          { gate: 'c2' },
          { write: 'start/round-1.json', text: round },
          { gate: 'c3' },
          { reply: 'Drei Richtungen.' },
        ],
      }),
      prepare: async (folder) => {
        const fixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
        await rm(join(folder, 'foundations'), { recursive: true, force: true });
        await rm(join(folder, 'start'), { recursive: true, force: true });
        await mkdir(join(folder, 'start'));
        await writeFile(join(folder, 'start', 'questions.json'), '{ "step": "logo", "questions": [] }');
        await writeFile(join(folder, 'start', 'logo-round-1.json'), await fixture('logo-round-1.json'));
        for (const id of ['a', 'b', 'c'])
          for (const size of ['', '-small'])
            await writeFile(
              join(folder, 'start', `logo-round-1-${id}${size}.svg`),
              await fixture(`logo-round-1-a${size}.svg`),
            );

        return { round: await fixture('round-1.json') };
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', {
        ...studio.request,
        step: 'logo',
        round: 1,
        id: 'a',
        text: 'Logo „a“.',
      });
      await until(async () => (await studio.turns()).length === 1, 'the adopt turn');
      await until(() => lastStart(studio.events)?.rounds?.length, 'the direction round at turn start');
      assert.deepEqual(shownOf(lastStart(studio.events).rounds[0], 'directions'), [
        ['plant-1', 'Richtung 1', 'Wird geplant'],
        ['plant-2', 'Richtung 2', 'Wird geplant'],
        ['plant-3', 'Richtung 3', 'Wird geplant'],
      ]);

      await studio.open('c1');
      await until(
        () => /^Wird gezeichnet/u.test(lastStart(studio.events).rounds[0].directions[0].drawing ?? ''),
        'the streamed write turns planning into drawing',
      );
      await studio.open('c2');
      await until(
        () => lastStart(studio.events).rounds[0].directions.every(({ drawing }) => !drawing),
        'the landed file replaces the placeholder',
      );
      const directions = lastStart(studio.events).rounds[0].directions;
      assert.ok(directions.length > 1);
      assert.ok(!directions.some(({ id }) => id.startsWith('plant')));

      const ends = busyEnds(studio.events);
      await studio.open('c3');
      await until(() => busyEnds(studio.events) > ends, 'turn end');
      await delay(300);
      assert.equal(lastStart(studio.events).rounds.length, 1);
      assert.ok(lastStart(studio.events).rounds[0].directions.every(({ drawing }) => !drawing));
    } finally {
      await studio.close();
    }
  },
);

for (const [name, last] of [
  ['its turn ends', { reply: 'Neue Highlights.' }],
  ['the agent process exits with an error', { exit: true }],
]) {
  test(`a section round shows a placeholder until ${name}`, { timeout: 60_000 }, async () => {
    const sectionRoundOf = (start) =>
      start?.sectionRounds?.find(({ section, number }) => section === 'hero' && number === 2) ?? null;
    const studio = await studioWith({
      keepPage: true,
      plan: (alternative) => ({
        1: [
          { stream: 'pages/start/hero-round-2/a.html' },
          { gate: 's1' },
          { write: 'pages/start/hero-round-2/a.html', text: alternative.html },
          { write: 'pages/start/hero-round-2/a.css', text: alternative.css },
          { write: 'pages/start/hero-round-2/a.json', text: alternative.json },
          { gate: 's2' },
          last,
        ],
      }),
      prepare: async (folder) => {
        const changes = join(folder, 'pages', 'start', 'changes.json');
        await writeFile(changes, JSON.stringify({ ...JSON.parse(await readFile(changes, 'utf8')), asked: ['hero'] }));
        const hero = (extension) => readFile(join(folder, 'elements', 'hero', `hero.${extension}`), 'utf8');

        return {
          html: await hero('html'),
          css: await hero('css'),
          json: JSON.stringify({
            name: 'Ruhigere Highlights',
            why: 'Weil.',
            recommended: true,
            section: { name: 'Highlights' },
          }),
        };
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await until(() => lastStart(studio.events), 'the page shown');
      assert.equal(sectionRoundOf(lastStart(studio.events)), null);
      await studio.call('chat:send', { ...studio.request, text: 'Andere Highlights.', step: 'startseite' });
      await until(() => sectionRoundOf(lastStart(studio.events)), 'the section round before its file lands');
      assert.deepEqual(shownOf(sectionRoundOf(lastStart(studio.events)), 'alternatives'), [
        ['a', '', 'Wird gezeichnet'],
      ]);

      await studio.open('s1');
      await until(
        () => shownOf(sectionRoundOf(lastStart(studio.events)), 'alternatives')[0]?.[2] === 'drawn',
        'the landed alternative replaces its placeholder',
      );
      const ends = busyEnds(studio.events);
      await studio.open('s2');
      await until(() => busyEnds(studio.events) > ends, 'turn end');
      const idleAt = studio.events.findIndex(
        (event, index) => event.type === 'busy' && !event.busy && busyEnds(studio.events.slice(0, index)) === ends,
      );
      assert.deepEqual(
        shownOf(sectionRoundOf(lastStart(studio.events.slice(0, idleAt))), 'alternatives').map(([id, , state]) => [
          id,
          state,
        ]),
        [['a', 'drawn']],
        'no placeholder stands once the turn is over',
      );
    } finally {
      await studio.close();
    }
  });
}

test(
  'a further page is shown from the message that asks for it, also behind a running turn, and goes when its turn draws nothing',
  { timeout: 60_000 },
  async () => {
    const studio = await studioWith({
      keepPage: true,
      plan: {
        1: [{ gate: 'talk' }, { reply: 'Gern.' }],
        2: [{ gate: 'page' }, { reply: 'Heute nicht.' }],
      },
      prepare: () => null,
    });
    const listed = () => lastStart(studio.events)?.pages?.find(({ id }) => id === 'oeffnungszeiten') ?? null;
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('chat:send', { ...studio.request, text: 'Kurze Frage.', step: 'startseite' });
      await until(async () => (await studio.turns()).length === 1, 'the running turn');
      await studio.call('chat:send', {
        ...studio.request,
        text: 'Bau die Seite „Öffnungszeiten“.',
        step: 'startseite',
      });
      await until(listed, 'the page at once');
      const start = lastStart(studio.events);
      assert.equal(listed().name, 'Öffnungszeiten');
      assert.equal(start.pageId, 'oeffnungszeiten');
      assert.deepEqual(shownOf(layoutRoundOf(start, 1)), [['plant-1', 'Variante 1', 'Wird geplant']]);

      await studio.open('talk');
      await until(async () => (await studio.turns()).length === 2, 'the turn of the page');
      await delay(600);
      assert.ok(listed(), 'the end of the turn before leaves the page');

      await studio.open('page');
      await until(() => !listed(), 'the page goes with its empty turn');
      assert.equal(lastStart(studio.events).pageId, 'start');
    } finally {
      await studio.close();
    }
  },
);

const alternativeFiles = (dir, id, json) => [
  { write: `${dir}/${id}.html`, text: `<h2>${id}</h2>` },
  { write: `${dir}/${id}.css`, text: ':host { display: block; }' },
  { stream: `${dir}/${id}.html` },
  { write: `${dir}/${id}.json`, text: JSON.stringify({ name: id, why: 'Weil.', ...json }) },
  { stream: `${dir}/${id}.json` },
];

for (const pick of PICKS) {
  test(
    `${pick.name}: a round of new sections stays open through its own turns, a direct change, a pick, talk and a round for something else, and ends with the next one`,
    { timeout: 120_000 },
    async () => {
      const studio = await studioWith({
        keepPage: true,
        plan: ([first, second]) => {
          const newOf = (number, id, after) =>
            alternativeFiles(`pages/start/new-sections-round-${number}`, id, {
              section: { id: `neu-${id}`, name: id, after },
            });

          return {
            'Wunsch 1': [...newOf(1, 'a', first), { reply: 'Eins.' }],
            'Wunsch 2': [...newOf(2, 'b', first), ...newOf(2, 'c', second), { reply: 'Zwei.' }],
            'Wunsch 3': [...newOf(2, 'd', second), { reply: 'Dazu.' }],
            'Wunsch 4': [
              ...alternativeFiles(`pages/start/${first}-round-1`, 'e', { direct: true }),
              { reply: 'Geändert.' },
            ],
            'Wunsch 5': [{ reply: 'Gern.' }],
            'Wunsch 6': [
              ...alternativeFiles(`pages/start/${second}-round-1`, 'f', { recommended: true }),
              { reply: 'Neu.' },
            ],
          };
        },
        prepare: async (folder) => {
          await rm(folder, { recursive: true });
          const { dir } = await writeSectionPick(folder, pick);
          await rm(join(folder, dir), { recursive: true });
          const ids = (await startStateOf(folder)).page.sections.map(({ id }) => id);
          await writeFiles(folder, {
            'pages/start/changes.json': JSON.stringify({ settledAt: {}, gone: { frueher: ids[0] } }),
          });

          return ids;
        },
      });
      const open = async () =>
        (await startStateOf(studio.folder)).sectionRounds
          .filter(({ after }) => after)
          .flatMap(({ alternatives }) => alternatives.map(({ id }) => id));
      let wishes = 0;
      const turn = async () => {
        const ends = busyEnds(studio.events);
        await studio.call('chat:send', { ...studio.request, text: `Wunsch ${++wishes}`, step: 'startseite' });
        await until(() => busyEnds(studio.events) > ends, 'turn end');
      };
      try {
        await studio.call('product:watch', studio.request);
        await until(() => lastStart(studio.events), 'the page shown');
        await turn();
        assert.deepEqual(await open(), ['a'], 'its own turn leaves it open');
        await turn();
        assert.deepEqual(await open(), ['b', 'c'], 'the next round ends the older one');
        await turn();
        assert.deepEqual(await open(), ['b', 'c', 'd'], 'a proposal added to the round ends nothing');
        await turn();
        assert.deepEqual(await open(), ['b', 'c', 'd'], 'a direct change ends nothing');
        await studio.call('option:adopt', {
          ...studio.request,
          step: 'startseite',
          section: 'new-sections',
          after: true,
          round: 2,
          id: 'b',
        });
        assert.deepEqual(await open(), ['c', 'd'], 'a pick ends only what it took');
        await turn();
        assert.deepEqual(await open(), ['c', 'd'], 'talk ends nothing');
        await turn();
        assert.deepEqual(await open(), ['c', 'd'], 'a round about something else ends nothing');
        const { gone } = JSON.parse(await readFile(join(studio.folder, 'pages/start/changes.json'), 'utf8'));
        assert.ok(Object.hasOwn(gone, 'frueher'));
      } finally {
        await studio.close();
      }
    },
  );
}

for (const pick of PICKS) {
  test(`${pick.name}: a round that cannot be ended says so in one German sentence`, { timeout: 60_000 }, async (t) => {
    const logged = t.mock.method(console, 'error', () => undefined);
    const studio = await studioWith({
      keepPage: true,
      plan: ([first]) =>
        Object.fromEntries(
          [1, 2].map((number) => [
            `Wunsch ${number}`,
            [
              ...alternativeFiles(`pages/start/new-sections-round-${number}`, 'a', {
                section: { id: `neu-${number}`, name: 'Neu', after: first },
              }),
              { reply: 'Da.' },
            ],
          ]),
        ),
      prepare: async (folder) => {
        await rm(folder, { recursive: true });
        const { dir } = await writeSectionPick(folder, pick);
        await rm(join(folder, dir), { recursive: true });
        const changes = join(folder, 'pages/start/changes.json');
        await rm(changes, { force: true });
        await mkdir(changes);

        return (await startStateOf(folder)).page.sections.map(({ id }) => id);
      },
    });
    const errors = () => studio.events.filter(({ type }) => type === 'error').map(({ text }) => text);
    try {
      for (const number of [1, 2]) {
        const ends = busyEnds(studio.events);
        await studio.call('chat:send', { ...studio.request, text: `Wunsch ${number}`, step: 'startseite' });
        await until(() => busyEnds(studio.events) > ends, 'turn end');
      }
      const text = 'Studio konnte die Runden nicht aktualisieren. Ältere Vorschläge stehen vielleicht noch da.';
      await until(() => errors().some((one) => one === text || one.includes('EISDIR')), 'the error in the chat');
      assert.ok(errors().includes(text));
      assert.doesNotMatch(errors().join('\n'), /EISDIR/u);
      assert.match(logged.mock.calls.map(({ arguments: [line] }) => line).join('\n'), /EISDIR/u);
    } finally {
      await studio.close();
    }
  });
}

const spacingRound = await readFile(new URL('./fixtures/spacing-round-1.json', import.meta.url), 'utf8');

for (const pick of PICKS) {
  const { section } = pick;
  const sectionDir = `pages/start/${section}-round-1`;
  const onPage = { step: 'startseite', round: 1, option: 'like' };
  const rewriteOf = (dir, id, text = `<h2>${id}</h2>`) => [
    { stream: `${dir}/${id}.html` },
    { write: `${dir}/${id}.html`, text },
  ];
  const pinned = async ({ plan, prepare = () => undefined }) => {
    const studio = await studioWith({
      keepPage: true,
      plan,
      prepare: async (folder) => {
        await rm(folder, { recursive: true });
        await writeSectionPick(folder, pick, { replaces: true });
        await prepare(folder);
      },
    });
    const { call, events, request } = studio;
    const pin = async (text, frame) => {
      await call('comment:add', { ...request, comment: { optionName: 'A', x: 10, y: 10, text, ...frame } });

      return (await startStateOf(studio.folder)).comments.find((comment) => comment.text === text).id;
    };
    const send = (text, commentIds, step = 'startseite') => call('chat:send', { ...request, text, step, commentIds });
    const openPins = (step = 'startseite') => {
      const { comments, layoutRounds, sectionRounds, settled, spacingRounds } = lastStart(events);
      const rounds = [
        ...(step === 'startseite' ? layoutRounds : spacingRounds).map(({ number }) => ({
          kind: null,
          targetId: null,
          number,
        })),
        ...sectionRounds.map((round) => ({
          kind: round.after ? 'new' : 'section',
          targetId: round.section,
          number: round.number,
        })),
        ...settled,
      ];

      return openPinsOf(comments, { step, rounds }).map(({ text }) => text);
    };
    await call('product:watch', request);
    await until(() => lastStart(events), 'the page shown');

    return { ...studio, pin, send, openPins };
  };

  for (const { name, frame, dir, id, text, prepare } of [
    { name: 'section', frame: { ...onPage, sectionId: section }, dir: sectionDir, id: 'like' },
    {
      name: 'new section',
      frame: { ...onPage, sectionId: 'new-sections', newSection: true },
      dir: 'pages/start/new-sections-round-1',
      id: 'like',
      prepare: async (folder) => {
        await rm(join(folder, sectionDir), { recursive: true });
        await writeSectionPick(folder, pick);
      },
    },
    {
      name: 'page',
      frame: { ...onPage, round: 2, option: 'a', sectionId: section, sectionY: 4 },
      dir: 'pages/start/layouts-round-2',
      id: 'a',
      text: htmlOf('Neu'),
      prepare: (folder) =>
        writeFiles(folder, Object.fromEntries(variantFiles('a', 'A').map(({ write, text }) => [write, text]))),
    },
  ]) {
    test(
      `${pick.name}: a sent pin closes when the answer rewrites its open ${name} round`,
      { timeout: 60_000 },
      async () => {
        const studio = await pinned({
          plan: { 'Wunsch 1': [{ gate: 'one' }, ...rewriteOf(dir, id, text), { reply: 'Geändert.' }] },
          prepare,
        });
        try {
          await studio.send('Wunsch 1', [await studio.pin('Breiter', frame)]);
          await until(async () => (await studio.turns()).length === 1, 'the turn');
          assert.deepEqual(studio.openPins(), ['Breiter'], 'open while the agent works');
          await studio.open('one');
          await until(() => !studio.openPins().length, 'the pin closed');
        } finally {
          await studio.close();
        }
      },
    );
  }

  test(
    `${pick.name}: a sent pin closes when the answer rewrites its open foundation round`,
    { timeout: 60_000 },
    async () => {
      const file = 'start/spacing-round-1.json';
      const studio = await pinned({
        plan: { 'Wunsch 1': [{ stream: file }, { write: file, text: spacingRound }, { reply: 'Geändert.' }] },
        prepare: (folder) => writeFiles(folder, { [file]: spacingRound }),
      });
      try {
        const id = await studio.pin('Enger', { step: 'abstaende', round: 1, option: 'a' });
        await until(() => studio.openPins('abstaende').length, 'the pin');
        await studio.send('Wunsch 1', [id], 'abstaende');
        await until(() => !studio.openPins('abstaende').length, 'the pin closed');
      } finally {
        await studio.close();
      }
    },
  );

  test(
    `${pick.name}: a pin sent while the turn runs stays open until its own answer`,
    { timeout: 60_000 },
    async () => {
      const rewrite = rewriteOf(sectionDir, 'like');
      const studio = await pinned({
        plan: {
          'Wunsch 1': [...rewrite, { gate: 'one' }, { reply: 'Eins.' }],
          'Wunsch 2': [{ gate: 'two' }, ...rewrite, { reply: 'Zwei.' }],
        },
      });
      const frame = { ...onPage, sectionId: section };
      try {
        await studio.send('Wunsch 1', [await studio.pin('Zuerst', frame)]);
        await until(async () => (await studio.turns()).length === 1, 'the first turn');
        await studio.send('Wunsch 2', [await studio.pin('Danach', frame)]);
        await studio.open('one');
        await until(() => !studio.openPins().includes('Zuerst'), 'the first pin closed');
        assert.deepEqual(studio.openPins(), ['Danach']);
        await studio.open('two');
        await until(() => !studio.openPins().length, 'the second pin closed');
      } finally {
        await studio.close();
      }
    },
  );

  test(
    `${pick.name}: a quiet repair turn and a round of something else close no pin`,
    { timeout: 60_000 },
    async () => {
      const studio = await pinned({
        plan: {
          'Wunsch 1': [
            ...rewriteOf('pages/start/new-sections-round-1', 'a'),
            { write: 'start/questions.json', text: '{' },
            { reply: 'Eins.' },
          ],
          2: [
            ...rewriteOf(sectionDir, 'like'),
            { write: 'start/questions.json', text: '{"step":"startseite","questions":[]}' },
            { reply: 'Repariert.' },
          ],
        },
      });
      try {
        await studio.send('Wunsch 1', [await studio.pin('Breiter', { ...onPage, sectionId: section })]);
        await until(async () => (await studio.turns()).length >= 2, 'the repair turn');
        await until(
          async () => (await readFile(join(studio.folder, sectionDir, 'like.html'), 'utf8')) === '<h2>like</h2>',
          'the repair written',
        );
        await delay(1500);
        assert.deepEqual(studio.openPins(), ['Breiter']);
      } finally {
        await studio.close();
      }
    },
  );
}
