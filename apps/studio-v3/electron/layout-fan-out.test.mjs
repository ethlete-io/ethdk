import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { agentsEnded } from './fixtures/agents-ended.mjs';
import { copyOfCase } from './fixtures/case-dir.mjs';
import { fixtureLooks } from './fixtures/looks.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { START_PAGE_ID } from './page.mjs';
import { serialized } from './queue.mjs';
import { landsLater } from './shown-copy.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';
import { repairPromptOf } from './round-look.mjs';

const BRIEF = {
  variants: [
    {
      id: 'kopfleiste',
      name: 'Abendkino',
      direction: 'Für Paare am Abend, ruhig und dunkel; zählt: schnell etwas finden.',
      why: 'Ein ruhiger Abend zu zweit.',
    },
    {
      id: 'pille',
      name: 'Familiensofa',
      recommended: true,
      direction: 'Für Familien am Wochenende, warm und verspielt; zählt: was die Kinder sehen dürfen.',
      why: 'Ein Sofa für die ganze Familie.',
      meets: ['Schnell etwas finden', 7],
    },
    {
      id: 'seitenleiste',
      name: 'Sammlerregal',
      direction: 'Für Filmfans, die stöbern, sachlich wie ein Archiv; zählt: Tiefe statt Neuheit.',
      why: 'Ein Regal zum Stöbern.',
    },
  ].map((variant, at) => ({ ...variant, foundations: fixtureLooks()[at] })),
};

const freeHtmlOf = (variant, valid) =>
  `<header ${valid ? 'data-section="kopf"' : 'class="kopf"'}><nav class="links"><a href="#">Start</a></nav></header>\n<main ${valid ? 'data-section="regal"' : 'class="regal"'}><h1>${variant}</h1><img src="./assets/images/poster.png" alt=""></main>\n`;
const freeCssOf = (variant) =>
  `.${variant} { display: grid; }\nmain { background: url('assets/images/poster.png'); }\n`;

const FAKE_CLAUDE = (dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const dir = ${JSON.stringify(dir)};
const freeHtmlOf = ${freeHtmlOf.toString()};
const freeCssOf = ${freeCssOf.toString()};
const brief = ${JSON.stringify(JSON.stringify(BRIEF))};
const argv = process.argv.slice(2);
const flag = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
const sessionId = flag('--session-id') ?? flag('--resume');
const role = flag('--tools') === 'Read,Write,Edit,Glob,Grep' ? 'worker' : 'parent';
fs.appendFileSync(path.join(dir, 'launches.jsonl'), JSON.stringify({ sessionId, role, tools: flag('--tools'), fresh: argv.includes('--session-id'), cwd: process.cwd(), addDir: flag('--add-dir') }) + '\\n');
process.on('SIGTERM', () => setTimeout(() => process.exit(0), 3000));
let variant = null;
let n = 0;
let buffer = '';
let queue = Promise.resolve();
const gate = (name) => new Promise((resolve) => {
  const check = () => (fs.existsSync(path.join(dir, 'gates', name)) ? resolve() : setTimeout(check, 20));
  check();
});
const reply = (text) => {
  const id = 'msg-' + sessionId + '-' + n;
  process.stdout.write(JSON.stringify({ type: 'assistant', message: { id, content: [{ type: 'text', text }] } }) + '\\n');
  process.stdout.write(JSON.stringify({ type: 'result', is_error: false, duration_ms: 1, result: text }) + '\\n');
};
let files = null;
const emit = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
const streamSteps = async () => {
  const id = 'msg-' + sessionId + '-steps';
  emit({ type: 'stream_event', event: { type: 'message_start', message: { id } } });
  emit({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } } });
  emit({ type: 'system', subtype: 'thinking_tokens', estimated_tokens: 400, estimated_tokens_delta: 400 });
  await gate(variant + '-thought');
  emit({ type: 'stream_event', event: { type: 'content_block_stop', index: 0 } });
  const html = path.join(process.cwd(), files.html);
  emit({ type: 'assistant', message: { id, content: [{ type: 'tool_use', id: 'tool-' + sessionId, name: 'Write', input: { file_path: html } }] } });
  emit({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tool-' + sessionId }] } });
};
const variantReply = () => {
  const bad = JSON.parse(fs.readFileSync(path.join(dir, 'bad.json'), 'utf8'))[variant] ?? 0;
  const drafts = fs.existsSync(path.join(dir, 'drafts.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'drafts.json'), 'utf8'))[variant] : null;
  fs.writeFileSync(path.join(process.cwd(), files.html), drafts ? (drafts[n - 1] ?? drafts.at(-1)) : freeHtmlOf(variant, n > bad));
  fs.writeFileSync(path.join(process.cwd(), files.css), freeCssOf(variant));
  const classes = fs.existsSync(path.join(dir, 'classes.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'classes.json'), 'utf8'))[variant] : null;
  if (classes) fs.writeFileSync(path.join(process.cwd(), files.html.replace(/\\.html$/u, '.component.ts')), classes[n - 1] ?? classes.at(-1));
  const sets = fs.existsSync(path.join(dir, 'data.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'))[variant] : null;
  if (sets && files.data) {
    fs.mkdirSync(path.dirname(path.join(process.cwd(), files.data)), { recursive: true });
    fs.writeFileSync(path.join(process.cwd(), files.data), JSON.stringify({ sets: sets[n - 1] ?? sets.at(-1) }));
  }
  return 'Die Seite steht.';
};
const answer = async (text) => {
  n++;
  if (role === 'worker' && !variant) {
    variant = /id \`([a-z0-9-]+)\`/.exec(text)[1];
    files = { html: /\`([^\`]+\\.html)\`/.exec(text)[1], css: /\`([^\`]+\\.css)\`/.exec(text)[1], data: /\`([^\`]+\\/data\\/[^\`]+\\.json)\`/.exec(text)?.[1] };
  }
  fs.appendFileSync(path.join(dir, 'turns.jsonl'), JSON.stringify({ sessionId, role, variant, n, text }) + '\\n');
  if (role === 'parent' && n > 1 && !text.includes('answer with only this JSON')) return reply('Gut, die Startseite steht.');
  await gate(role === 'parent' ? 'parent-' + n : variant + '-' + n);
  if (role === 'worker' && n === 1 && fs.existsSync(path.join(dir, 'steps'))) await streamSteps();
  reply(role === 'parent' ? brief : variantReply());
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

const hashesOf = async (folder) => {
  const hash = async (path) =>
    createHash('sha256')
      .update(await readFile(path))
      .digest('hex');
  const data = (await readdir(join(folder, 'data'))).sort();

  return Object.fromEntries(
    await Promise.all(data.map(async (name) => [name, await hash(join(folder, 'data', name))])),
  );
};

const copyOfFixture = async (fixture) => {
  const project = await mkdtemp(join(tmpdir(), 'studio-v3-fan-out-project-'));
  await cp(fixture, project, { recursive: true });

  return project;
};

const studioWith = async ({
  bad = {},
  dialog = {},
  renderCheck = null,
  openRender = null,
  fixture = null,
  steps = false,
  workerTimeoutMs,
  recordRoot = '',
  prepare = () => undefined,
} = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-fan-out-'));
  const project = fixture
    ? await copyOfFixture(fixture)
    : copyOfCase('STUDIO_V3_FAN_OUT_CASE', 'studio-v3-fan-out-project-');
  const folder = join(project, '.ethlete', 'design', 'tomflix');
  if (!fixture) {
    await rm(join(folder, 'pages', 'start'), { recursive: true, force: true });
    await rm(join(folder, 'start', 'direction.json'));
    await rm(join(folder, 'start', 'adopted.json'));
    await rm(join(folder, 'foundations'), { recursive: true });
    await rm(join(folder, 'start', 'agent-sessions.json'), { force: true });
  }
  await prepare(folder);
  const bin = join(dir, 'bin');
  await mkdir(bin);
  await mkdir(join(dir, 'gates'));
  await writeFile(join(dir, 'bad.json'), JSON.stringify(bad));
  if (steps) await writeFile(join(dir, 'steps'), '');
  await writeFile(join(bin, 'claude'), FAKE_CLAUDE(dir), { mode: 0o755 });
  await writeFile(join(dir, 'studio-v3-agent.json'), JSON.stringify({ cli: 'claude' }));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: recordRoot,
    STUDIO_V3_AGENT_LOG: '',
    CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
    CODEX_HOME: join(dir, 'codex-config'),
  });
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog,
    app: { getPath: () => dir },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_name, event) => events.push(event) },
    },
    layoutFanOut: {
      ...(renderCheck ? { renderCheck } : {}),
      ...(openRender ? { openRender } : {}),
      ...(workerTimeoutMs ? { workerTimeoutMs } : {}),
    },
  });
  const jsonl = (name) => readFile(join(dir, name), 'utf8').then(completeJsonlLines, () => []);
  const call = (name, request) => handlers.get(name)({}, request);
  const roundDir = join(folder, 'pages', 'start', 'layouts-round-1');

  return {
    dir,
    folder,
    events,
    call,
    roundDir,
    request: { key: 'tomflix', productId: 'tomflix' },
    launches: () => jsonl('launches.jsonl'),
    turns: () => jsonl('turns.jsonl'),
    open: (name) => writeFile(join(dir, 'gates', name), ''),
    published: (id) => existsSync(join(roundDir, `${id}.json`)),
    close: async () => {
      await stop();
      await agentsEnded();
      process.env = previous;
      await rm(dir, { recursive: true, force: true });
      await rm(project, { recursive: true, force: true });
    },
  };
};

const logoPickOf = (id) => ({ step: 'logo', round: 1, id, text: `Logo „${id}“ übernommen.` });
const LOGO_PICK = logoPickOf('a');
const roundFilesOf = (ids) =>
  ids.flatMap((id) => [`${id}.component.ts`, `${id}.css`, `${id}.html`, `${id}.json`]).sort();
const workersOf = (launches) => launches.filter(({ role }) => role === 'worker');
const busyEnds = (events) => events.filter((event) => event.type === 'busy' && !event.busy).length;
const announcements = (events) =>
  events.filter((event) => event.type === 'text' && /^(?:Drei|Zwei) Seiten zur Auswahl/u.test(event.text));
const statuses = (events) => [
  ...new Set(events.filter((event) => event.type === 'status').map(({ text }) => text.replace(/ · \d+ s$/u, ''))),
];
const roundRows = (events) =>
  events.filter((event) => event.type === 'status' && event.round).map(({ round }) => round.variants);
const rowIs = (row, { name, why }, state) => row.name === name && row.why === why && row.state === state;
const lastStart = (events) => events.findLast((event) => event.type === 'start');
const roundOneOf = (start) => start?.layoutRounds?.find(({ number }) => number === 1) ?? null;
const drawnOf = (start) => (roundOneOf(start)?.variants ?? []).filter(({ drawing }) => !drawing);
const emptyVariantsOf = (events) =>
  events
    .filter(({ type }) => type === 'start')
    .flatMap((start) => roundOneOf(start)?.variants ?? [])
    .filter(({ drawing, page }) => !drawing && !page);
const shownOf = (start) =>
  (roundOneOf(start)?.variants ?? []).map(({ id, name, drawing, page }) => [
    id,
    name,
    drawing ? 'placeholder' : !!page,
  ]);

test(
  'the round shows at once with a placeholder per variant, each replaced alone once done',
  { timeout: 60_000 },
  async () => {
    const studio = await studioWith({ steps: true });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => workersOf(await studio.launches()).length === 3, 'three workers');
      await until(
        () => roundOneOf(lastStart(studio.events))?.variants.every(({ drawing }) => /^Wird gezeichnet/u.test(drawing)),
        'the round with a placeholder per variant, before any variant is done',
      );
      assert.equal(studio.published('pille'), false);
      assert.deepEqual(shownOf(lastStart(studio.events)), [
        ['kopfleiste', 'Abendkino', 'placeholder'],
        ['pille', 'Familiensofa', 'placeholder'],
        ['seitenleiste', 'Sammlerregal', 'placeholder'],
      ]);
      for (const variant of roundOneOf(lastStart(studio.events)).variants) {
        assert.equal(variant.inWork, true);
        assert.equal(variant.recommended, false);
      }

      await studio.open('pille-1');
      await until(
        () => /\nÜberlegt$/u.test(roundOneOf(lastStart(studio.events)).variants[1].drawing),
        'the agent state inside the placeholder',
      );
      await studio.open('pille-thought');
      await until(() => drawnOf(lastStart(studio.events)).length === 1, 'pille replaces its placeholder');
      assert.deepEqual(shownOf(lastStart(studio.events)), [
        ['kopfleiste', 'Abendkino', 'placeholder'],
        ['pille', 'Familiensofa', true],
        ['seitenleiste', 'Sammlerregal', 'placeholder'],
      ]);

      for (const gate of ['kopfleiste-1', 'kopfleiste-thought', 'seitenleiste-1', 'seitenleiste-thought'])
        await studio.open(gate);
      await until(() => announcements(studio.events).length === 1, 'the announcement');
      await until(() => drawnOf(lastStart(studio.events)).length === 3, 'every variant drawn');
      assert.ok(roundOneOf(lastStart(studio.events)).variants.every(({ drawing }) => !drawing));
      assert.deepEqual(emptyVariantsOf(studio.events), [], 'no variant ever has neither text nor page');
    } finally {
      await studio.close();
    }
  },
);

test(
  'the first start page layout round runs one read-only session per variant and announces it once',
  { timeout: 60_000 },
  async () => {
    const studio = await studioWith({ bad: { seitenleiste: 1 } });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await until(async () => (await studio.turns()).length === 1, 'the shared turn');
      const [shared] = await studio.turns();
      assert.equal(shared.role, 'parent');
      assert.match(shared.text, /answer with only this JSON/u);
      await delay(300);
      assert.deepEqual(workersOf(await studio.launches()), [], 'no worker before the shared turn ends');
      const hashes = await hashesOf(studio.folder);
      const busyBefore = busyEnds(studio.events);

      await studio.open('parent-1');
      await until(async () => workersOf(await studio.launches()).length === 3, 'three workers');
      assert.deepEqual(statuses(studio.events).slice(-2), ['Plant die Startseite', 'Zeichnet 3 Seiten']);
      const workers = workersOf(await studio.launches());
      const parent = (await studio.launches()).find(({ role }) => role === 'parent');
      assert.equal(new Set([parent.sessionId, ...workers.map(({ sessionId }) => sessionId)]).size, 4);
      for (const worker of workers) {
        assert.equal(worker.fresh, true);
        assert.equal(worker.tools, 'Read,Write,Edit,Glob,Grep');
        assert.equal(worker.cwd, studio.folder);
      }
      await until(async () => (await studio.turns()).length === 4, 'three worker prompts');
      const prompts = (await studio.turns()).filter(({ role }) => role === 'worker');
      assert.deepEqual(prompts.map(({ variant }) => variant).sort(), ['kopfleiste', 'pille', 'seitenleiste']);
      const productBrief = JSON.parse(await readFile(join(studio.folder, 'start', 'brief.json'), 'utf8'));
      delete productBrief.principles;
      const brief = JSON.stringify(productBrief);
      for (const prompt of prompts) {
        assert.ok(
          prompt.text.includes(
            `\`pages/start/layouts-round-1/${prompt.variant}.html\`, \`pages/start/layouts-round-1/${prompt.variant}.css\``,
          ),
          `${prompt.variant}: its files`,
        );
        assert.match(prompt.text, /Write no other file/u);
        assert.equal(
          prompt.text.includes('The wishes the person can meet on it: „Schnell etwas finden“'),
          prompt.variant === 'pille',
        );
        const own = BRIEF.variants.find(({ id }) => id === prompt.variant);
        assert.ok(prompt.text.includes(`Direction: ${own.direction}`), `${prompt.variant}: its own direction`);
        for (const sibling of BRIEF.variants.filter(({ id }) => id !== prompt.variant)) {
          assert.ok(
            prompt.text.includes(`„${sibling.name}“: ${sibling.direction}`),
            `${prompt.variant}: ${sibling.id}`,
          );
        }
        assert.ok(prompt.text.includes(`- start/brief.json: ${brief}`), `${prompt.variant}: the whole product brief`);
        assert.match(prompt.text, /The message that opened this round: Logo „a“ übernommen\./u);
        assert.match(prompt.text, /Design this page/u);
      }

      await studio.open('pille-1');
      await until(() => studio.published('pille'), 'pille published');
      assert.equal(studio.published('kopfleiste'), false, 'pille is published before kopfleiste');
      await studio.open('kopfleiste-1');
      await until(() => studio.published('kopfleiste'), 'kopfleiste published');
      await until(
        () => statuses(studio.events).includes('Zeichnet 3 Seiten · 2 von 3 fertig'),
        'two of three done in the status',
      );
      assert.ok(statuses(studio.events).includes('Zeichnet 3 Seiten · 1 von 3 fertig'));
      const rows = roundRows(studio.events);
      const [kopf, pille, seiten] = BRIEF.variants;
      assert.deepEqual(
        rows[0].map((row, index) => rowIs(row, BRIEF.variants[index], 'zeichnet')),
        [true, true, true],
        'every variant draws at first',
      );
      const last = rows.at(-1);
      assert.ok(rowIs(last[0], kopf, 'fertig'), 'kopfleiste is done');
      assert.ok(rowIs(last[1], pille, 'fertig'), 'pille is done');
      assert.ok(rowIs(last[2], seiten, 'zeichnet'), 'seitenleiste still draws');
      assert.equal(busyEnds(studio.events), busyBefore, 'the chat stays busy while the round runs');
      await assert.rejects(
        studio.call('option:adopt', { ...studio.request, step: 'startseite', round: 1, id: 'pille', text: 'Pille.' }),
        /Die Runde ist noch in Arbeit/u,
      );

      await studio.open('seitenleiste-1');
      await until(
        async () => (await studio.turns()).some(({ variant, n }) => variant === 'seitenleiste' && n === 2),
        'the seitenleiste repair',
      );
      const repair = (await studio.turns()).find(({ variant, n }) => variant === 'seitenleiste' && n === 2);
      const seitenleiste = prompts.find(({ variant }) => variant === 'seitenleiste');
      assert.equal(repair.sessionId, seitenleiste.sessionId, 'the repair goes to the same worker session');
      assert.match(repair.text, /seitenleiste\.html: Kein Teil der Seite trägt data-section/u);
      assert.match(repair.text, /Korrigiere `pages\/start\/layouts-round-1\/seitenleiste\.html`, /u);
      assert.doesNotMatch(repair.text, /kopfleiste|pille/u);
      assert.equal(studio.published('seitenleiste'), false, 'a page without data-section is not published');
      await until(() => drawnOf(lastStart(studio.events)).length === 2, 'the state of two variants');
      assert.deepEqual(
        drawnOf(lastStart(studio.events))
          .map(({ id, inWork: marked }) => [id, marked])
          .sort(),
        [
          ['kopfleiste', false],
          ['pille', false],
        ],
      );
      assert.equal(busyEnds(studio.events), busyBefore);

      await studio.open('seitenleiste-2');
      await until(() => announcements(studio.events).length === 1, 'the announcement');
      await delay(300);
      const ids = ['kopfleiste', 'pille', 'seitenleiste'];
      const files = Object.fromEntries(
        await Promise.all(
          ids.map(async (id) => [id, JSON.parse(await readFile(join(studio.roundDir, `${id}.json`), 'utf8'))]),
        ),
      );
      assert.deepEqual((await readdir(studio.roundDir)).sort(), roundFilesOf(ids));
      assert.deepEqual(files.pille, {
        name: 'Familiensofa',
        why: BRIEF.variants[1].why,
        meets: ['Schnell etwas finden'],
        recommended: true,
        place: 1,
        foundations: BRIEF.variants[1].foundations,
      });
      assert.deepEqual(
        Object.entries(files)
          .filter(([, file]) => file.recommended)
          .map(([id]) => id),
        ['pille'],
      );
      for (const id of ids) {
        assert.equal(await readFile(join(studio.roundDir, `${id}.html`), 'utf8'), freeHtmlOf(id, true), `${id}.html`);
        assert.equal(await readFile(join(studio.roundDir, `${id}.css`), 'utf8'), freeCssOf(id), `${id}.css`);
      }
      await until(
        () => lastStart(studio.events)?.layoutRounds?.[0]?.variants.length === 3,
        'the state of three variants',
      );
      const shown = lastStart(studio.events).layoutRounds[0].variants;
      assert.deepEqual(
        shown.find(({ id }) => id === 'seitenleiste').page.free,
        { html: freeHtmlOf('seitenleiste', true), css: freeCssOf('seitenleiste') },
        'the state carries the free page as written',
      );
      assert.deepEqual(shown.find(({ id }) => id === 'pille').page.sections, [
        { id: 'kopf', name: 'kopf' },
        { id: 'regal', name: 'regal' },
      ]);
      assert.deepEqual(await hashesOf(studio.folder), hashes, 'workers leave data/ alone');
      assert.equal(announcements(studio.events).length, 1);
      assert.match(announcements(studio.events)[0].text, /Empfohlen: „Familiensofa“/u);
      await until(() => busyEnds(studio.events) > busyBefore, 'the chat is free after the round');
      await delay(300);
      assert.equal(busyEnds(studio.events), busyBefore + 1, 'one busy:false when the round closes');
      assert.deepEqual(emptyVariantsOf(studio.events), [], 'no variant ever has neither text nor page');
      const texts = studio.events.filter((event) => event.type === 'text').map(({ text }) => text);
      assert.ok(
        texts.every((text) => !text.includes('"variants"') && !text.includes('"page"')),
        'no JSON in the chat',
      );
      const chat = await readFile(join(studio.folder, 'start', 'chat.json'), 'utf8');
      assert.doesNotMatch(chat, /layoutCss|"variants"/u);
      assert.ok(
        lastStart(studio.events).layoutRounds[0].variants.every(({ inWork: marked }) => !marked),
        'every variant is ready',
      );
    } finally {
      await studio.close();
    }
  },
);

test(
  'a variant whose render failed while another task keeps its writes for later still shows its page',
  { timeout: 60_000 },
  async () => {
    const studio = await studioWith({
      renderCheck: async (_state, _round, variantId) => {
        if (variantId !== 'kopfleiste') return { frames: [], findings: [] };
        const entered = Promise.withResolvers();
        const held = Promise.withResolvers();
        void serialized(studio.folder, () =>
          landsLater(studio.folder, () => {
            entered.resolve();

            return held.promise;
          }),
        );
        await entered.promise;
        // The worker asks for its copy in the microtasks after the throw, so the other task still holds the product then.
        setImmediate(held.resolve);
        throw new Error('round render timed out after 30000 ms');
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      await studio.open('kopfleiste-1');
      await until(() => statuses(studio.events).includes('Zeichnet 3 Seiten · 1 von 3 fertig'), 'kopfleiste done');
      await until(() => drawnOf(lastStart(studio.events)).some(({ inWork }) => !inWork), 'the state of kopfleiste');

      assert.deepEqual(
        drawnOf(lastStart(studio.events)).map(({ id, inWork: marked, page }) => [id, marked, !!page]),
        [['kopfleiste', false, true]],
      );
    } finally {
      await studio.close();
    }
  },
);

test(
  'each variant row carries its own usage and steps while the head carries the round time once',
  { timeout: 60_000 },
  async () => {
    const studio = await studioWith({ steps: true });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      await studio.open('kopfleiste-1');
      // The label runs 20 ms ahead of the clock: at "1 s" the thought can still end below one second, and its row is gone.
      await until(
        () =>
          /^Überlegt · ([2-9]|\d{2,}) s · ↓ 400 Tokens$/u.test(roundRows(studio.events).at(-1)?.[0].steps.at(-1) ?? ''),
        'kopfleiste thinks for more than a second',
      );
      await studio.open('kopfleiste-thought');
      await until(() => statuses(studio.events).includes('Zeichnet 3 Seiten · 1 von 3 fertig'), 'kopfleiste done');

      const head = studio.events.findLast((event) => event.type === 'status');
      assert.match(head.text, /^Zeichnet 3 Seiten · 1 von 3 fertig · \d+ s$/u);
      const [kopf, pille] = head.round.variants;
      assert.ok(rowIs(kopf, BRIEF.variants[0], 'fertig'));
      assert.match(kopf.usage, /^[1-9]\d* s · ↓ 400 Tokens$/u);
      assert.equal(kopf.steps.length, 3, kopf.steps.join(' | '));
      assert.match(kopf.steps[0], /^Überlegt · [1-9]\d* s · ↓ 400 Tokens$/u);
      assert.match(kopf.steps[1], /^Zeichnet eine Variante · \d+ s$/u);
      assert.match(kopf.steps[2], /^Schreibt die Antwort · \d+ s$/u);
      assert.ok(rowIs(pille, BRIEF.variants[1], 'zeichnet'));
      assert.deepEqual(pille.steps, []);
      assert.match(pille.usage, /^\d+ s$/u);
    } finally {
      await studio.close();
    }
  },
);

test(
  'a worker that fails twice is dropped and a project switch discards a late reply',
  { timeout: 60_000 },
  async () => {
    const elsewhere = copyOfCase('STUDIO_V3_FAN_OUT_OTHER', 'studio-v3-fan-out-other-');
    const studio = await studioWith({
      bad: { seitenleiste: 2 },
      dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [elsewhere] }) },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      await studio.open('kopfleiste-1');
      await studio.open('seitenleiste-1');
      await until(
        async () => (await studio.turns()).some(({ variant, n }) => variant === 'seitenleiste' && n === 2),
        'the seitenleiste repair',
      );
      await studio.open('seitenleiste-2');
      await until(() => studio.published('kopfleiste'), 'kopfleiste published');
      await until(
        () => statuses(studio.events).includes('Zeichnet 2 Seiten · 1 von 2 fertig'),
        'a dropped worker counts down',
      );
      const seiten = BRIEF.variants[2];
      const rounds = roundRows(studio.events);
      assert.ok(
        rounds.some((rows) => rowIs(rows[2], seiten, 'prüft')),
        'a variant in its repair turn is checked',
      );
      assert.ok(rowIs(rounds.at(-1)[2], seiten, 'abgebrochen'), 'the dropped variant says so');
      assert.equal(studio.published('seitenleiste'), false);
      await until(
        () =>
          drawnOf(lastStart(studio.events)).length === 1 &&
          shownOf(lastStart(studio.events)).every(([id]) => id !== 'seitenleiste'),
        'the state without the dropped worker',
      );
      assert.equal(
        (await studio.turns()).filter(({ variant }) => variant === 'seitenleiste').length,
        2,
        'one repair only',
      );

      await studio.call('project:open');
      await studio.open('pille-1');
      await delay(800);
      assert.equal(studio.published('pille'), false, 'a reply after the switch publishes nothing');
      assert.deepEqual(
        (await readdir(studio.roundDir)).filter((name) => name.endsWith('.json')),
        ['kopfleiste.json'],
      );
      assert.equal(announcements(studio.events).length, 0);
      assert.equal(workersOf(await studio.launches()).length, 3, 'no worker is started again');
    } finally {
      await studio.close();
      await rm(elsewhere, { recursive: true, force: true });
    }
  },
);

const pickedBefore = async (folder, picks) => {
  for (const pick of picks)
    await adoptOption(folder, {
      ...pick,
      change: { id: `vorher-${pick.step}`, text: pick.text, pageId: START_PAGE_ID, pick: true, forAgent: {} },
    });
};

test(
  'another logo, once the logo before it was taken back, starts the first start page round',
  { timeout: 60_000 },
  async () => {
    const studio = await studioWith();
    try {
      await studio.call('product:watch', studio.request);
      await pickedBefore(join(studio.roundDir, '../../..'), [logoPickOf('b')]);
      assert.deepEqual(await studio.call('state:undo', studio.request), { undo: false, redo: true });
      await studio.call('option:adopt', { ...studio.request, ...logoPickOf('c') });
      await studio.open('parent-1');
      await until(async () => workersOf(await studio.launches()).length === 3, 'three workers');
    } finally {
      await studio.close();
    }
  },
);

test(
  'another logo picked while the first start page round is planned leaves that one round',
  { timeout: 60_000 },
  async () => {
    const studio = await studioWith();
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await until(async () => (await studio.turns()).length === 1, 'the shared turn');
      await studio.call('option:adopt', { ...studio.request, ...logoPickOf('c') });
      await studio.open('parent-1');
      await studio.open('parent-2');
      await until(async () => workersOf(await studio.launches()).length === 3, 'three workers');
      await delay(300);
      assert.equal(workersOf(await studio.launches()).length, 3);
      const briefs = (await studio.turns()).filter(({ text }) => /answer with only this JSON/u.test(text));
      assert.equal(briefs.length, 1);
    } finally {
      await studio.close();
    }
  },
);

test('the render window opens when the round starts, before a variant is drawn', { timeout: 60_000 }, async () => {
  const calls = [];
  const studio = await studioWith({
    openRender: () => calls.push('open'),
    renderCheck: async (_state, _round, variantId) => {
      calls.push(variantId);

      return { frames: [], findings: [] };
    },
  });
  try {
    await studio.call('product:watch', studio.request);
    await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
    assert.deepEqual(calls, [], 'no window before the round');
    await studio.open('parent-1');
    await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
    assert.deepEqual(calls, ['open']);
    await Promise.all(['kopfleiste-1', 'pille-1', 'seitenleiste-1'].map((gate) => studio.open(gate)));
    await until(() => announcements(studio.events).length === 1, 'the announcement');
    assert.deepEqual(calls.filter((call) => call === 'open').length, 1);
  } finally {
    await studio.close();
  }
});

test(
  'the measured phone defects of a rendered variant go to its worker in the one repair turn and settle after it',
  { timeout: 60_000 },
  async () => {
    const renders = [];
    const cut = {
      device: 'phone',
      kind: 'cut',
      sectionId: 'kopf',
      element: 'nav.links',
      selector: '[data-section-id="kopf"] > nav:nth-child(1)',
      text: 'StartFilmeSerien',
      numbers: { boxWidth: 201, boxHeight: 24, textWidth: 229 },
    };
    const studio = await studioWith({
      renderCheck: async (state, round, variantId) => {
        renders.push({ round, variantId, variants: state.layoutRounds[0].variants.map(({ id }) => id) });

        return { frames: [], findings: variantId === 'pille' ? [cut] : [] };
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      await Promise.all(['kopfleiste-1', 'pille-1', 'seitenleiste-1', 'pille-2'].map((gate) => studio.open(gate)));
      await until(() => announcements(studio.events).length === 1, 'the announcement');

      const turnsOf = async (id) => (await studio.turns()).filter(({ variant }) => variant === id);
      const [, repair] = await turnsOf('pille');
      assert.match(
        repair.text,
        /Mobil, Abschnitt „kopf“, nav\.links: Text abgeschnitten \(Box 201×24 px, Text 229 px breit\) – „StartFilmeSerien“/u,
      );
      assert.equal((await turnsOf('pille')).length, 2, 'one repair; the leftover finding settles');
      assert.equal((await turnsOf('kopfleiste')).length, 1, 'a clean render sends no repair');
      assert.equal((await turnsOf('seitenleiste')).length, 1);
      assert.deepEqual(
        renders.map(({ variantId }) => variantId).sort(),
        ['kopfleiste', 'pille', 'seitenleiste'],
        'each variant is rendered once, before its repair',
      );
      assert.ok(renders.every(({ round, variantId, variants }) => round === 1 && variants.includes(variantId)));
      assert.deepEqual((await readdir(studio.roundDir)).sort(), roundFilesOf(['kopfleiste', 'pille', 'seitenleiste']));
    } finally {
      await studio.close();
    }
  },
);

test(
  'a failed round render shows in the status line of its variant, which settles without a repair',
  { timeout: 60_000 },
  async () => {
    const studio = await studioWith({
      renderCheck: async (_state, _round, variantId) => {
        if (variantId === 'pille') throw new Error('round render timed out after 30000 ms');

        return { frames: [], findings: [] };
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      await Promise.all(['kopfleiste-1', 'pille-1', 'seitenleiste-1'].map((gate) => studio.open(gate)));
      await until(() => announcements(studio.events).length === 1, 'the announcement');

      const failed = roundRows(studio.events)
        .flat()
        .filter(({ error }) => error);
      assert.ok(failed.length > 0, 'the failure is in the row of its variant');
      assert.ok(failed.every(({ error }) => error === 'Bildprüfung ging nicht'));
      assert.ok(failed.every(({ id }) => id === 'pille'));
      assert.equal((await studio.turns()).filter(({ variant }) => variant === 'pille').length, 1);
    } finally {
      await studio.close();
    }
  },
);

test(
  'each worker gets the desktop and the phone shot of its rendered variant in its one review turn and may keep it',
  { timeout: 60_000 },
  async () => {
    const shotDirs = new Set();
    const studio = await studioWith({
      renderCheck: async (state, round, variantId, { shotDir }) => {
        shotDirs.add(shotDir);
        const shots = [
          { device: 'desktop', width: 1280, height: 2400 },
          { device: 'phone', width: 390, height: 3100 },
          { device: 'phone', screen: true, width: 390, height: 844 },
        ].map((shot) => ({
          ...shot,
          path: join(shotDir, `${variantId}-${shot.device}${shot.screen ? '-screen' : ''}.png`),
        }));
        await Promise.all(shots.map(({ path, device }) => writeFile(path, `png ${variantId} ${device}`)));

        return { frames: [], findings: [], shots };
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      const ids = ['kopfleiste', 'pille', 'seitenleiste'];
      await Promise.all(ids.flatMap((id) => [`${id}-1`, `${id}-2`]).map((gate) => studio.open(gate)));
      await until(() => announcements(studio.events).length === 1, 'the announcement');

      assert.equal(shotDirs.size, 1, 'one shot folder per round');
      const [shotDir] = shotDirs;
      assert.ok(!shotDir.startsWith(studio.folder), 'no shot goes into the product folder');
      for (const worker of workersOf(await studio.launches())) assert.equal(worker.addDir, shotDir);
      for (const id of ids) {
        const turns = (await studio.turns()).filter(({ variant }) => variant === id);
        assert.equal(turns.length, 2, `${id}: exactly one review turn`);
        const review = turns[1].text;
        assert.match(review, /je als ganze Seite/u);
        assert.match(review, /Lies alle Bilder/u);
        assert.match(review, /mit Edit, oder lass sie unverändert/u);
        assert.doesNotMatch(review, /nicht übernommen/u, 'a clean variant is reviewed, not rejected');
        for (const [device, size] of [
          ['Desktop', '1280×2400'],
          ['Mobil', '390×3100'],
          ['Mobil, erster Bildschirm', '390×844'],
        ]) {
          assert.ok(review.includes(`- ${device} (${size} px): ${join(shotDir, id)}`), `${id}: ${device} shot`);
        }
      }
      assert.deepEqual((await readdir(studio.roundDir)).sort(), roundFilesOf(['kopfleiste', 'pille', 'seitenleiste']));
      await until(() => !existsSync(shotDir), 'the temporary shot folder is removed with the round');
    } finally {
      await studio.close();
    }
  },
);

test(
  'the review turn names the data-only nodes the render found, also ones the template only creates at runtime',
  { timeout: 60_000 },
  async () => {
    const studio = await studioWith({
      renderCheck: async (_state, _round, variantId, { shotDir }) => {
        const path = join(shotDir, `${variantId}-desktop.png`);
        await writeFile(path, `png ${variantId}`);

        return {
          frames: [],
          findings: [],
          shots: [{ device: 'desktop', width: 1280, height: 2400, path }],
          only: { phone: ['Laufzeit-Leiste'], desktop: ['nav.oben'] },
        };
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      const ids = ['kopfleiste', 'pille', 'seitenleiste'];
      await Promise.all(ids.flatMap((id) => [`${id}-1`, `${id}-2`]).map((gate) => studio.open(gate)));
      await until(() => announcements(studio.events).length === 1, 'the announcement');

      for (const id of ids) {
        const [, review] = (await studio.turns()).filter(({ variant }) => variant === id);
        assert.match(review.text, /Nur Mobil: Laufzeit-Leiste\. Nur Desktop: nav\.oben\./u, id);
      }
    } finally {
      await studio.close();
    }
  },
);

test(
  "Tom's chat request for the start page on a project already at Startseite runs the fan-out, render check and shot review (test-5)",
  { timeout: 60_000 },
  async () => {
    const renders = [];
    const studio = await studioWith({
      fixture: fileURLToPath(new URL('./fixtures/b1958-test-5/', import.meta.url)),
      renderCheck: async (_state, round, variantId, { shotDir }) => {
        renders.push(variantId);
        const shots = [
          { device: 'desktop', width: 1280, height: 2400 },
          { device: 'phone', width: 390, height: 3100 },
        ].map((shot) => ({ ...shot, path: join(shotDir, `${variantId}-${shot.device}.png`) }));
        await Promise.all(shots.map(({ path, device }) => writeFile(path, `png ${variantId} ${device}`)));

        return { frames: [], findings: [], shots };
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('chat:send', {
        ...studio.request,
        text: 'lass uns nun die startseite gestalten',
        step: 'startseite',
        context: null,
        contextSection: null,
        commentIds: [],
      });
      await until(async () => (await studio.turns()).length === 1, 'the shared turn');
      const [sharedTurn] = await studio.turns();
      assert.equal(sharedTurn.role, 'parent');
      assert.match(sharedTurn.text, /lass uns nun die startseite gestalten/u);
      assert.match(sharedTurn.text, /answer with only this JSON/u, 'the shared turn writes no variant file');
      const parent = (await studio.launches()).find(({ role }) => role === 'parent');
      assert.notEqual(parent.tools, 'Read,Write,Edit,Glob,Grep');

      await studio.open('parent-1');
      await until(async () => workersOf(await studio.launches()).length === 3, 'one worker per variant');
      const ids = ['kopfleiste', 'pille', 'seitenleiste'];
      await Promise.all(ids.flatMap((id) => [`${id}-1`, `${id}-2`]).map((gate) => studio.open(gate)));
      await until(() => announcements(studio.events).length === 1, 'the announcement');

      assert.deepEqual(renders.sort(), ids, 'each variant is rendered once');
      for (const id of ids) {
        const turns = (await studio.turns()).filter(({ variant }) => variant === id);
        assert.equal(turns.length, 2, `${id}: drawn, then judged on its desktop and phone shot`);
        assert.match(turns[1].text, /je als ganze Seite/u);
      }
      assert.deepEqual((await readdir(studio.roundDir)).sort(), roundFilesOf(['kopfleiste', 'pille', 'seitenleiste']));
    } finally {
      await studio.close();
    }
  },
);

test('the review turn names the phone first screen as its own shot', () => {
  const shots = [
    { device: 'desktop', width: 1280, height: 2400, path: '/s/a-desktop.png' },
    { device: 'phone', width: 390, height: 3100, path: '/s/a-phone.png' },
    { device: 'phone', screen: true, width: 390, height: 844, path: '/s/a-phone-screen.png' },
  ];
  const review = repairPromptOf([], { shots, files: 'a.html und a.css' });

  assert.ok(review.includes('- Mobil, erster Bildschirm (390×844 px): /s/a-phone-screen.png'), review);
});

test(
  'the data sets each variant session plans stay with the round, a refused one comes back to it, a dropped variant leaves none, the product keeps its own',
  { timeout: 60_000 },
  async () => {
    const studio = await studioWith({
      bad: { seitenleiste: 9 },
      fixture: fileURLToPath(new URL('./fixtures/b1958-test-5/', import.meta.url)),
    });
    const set = (name, rows = [{ titel: 'Nordlicht' }]) => ({ name, fields: { titel: 'Titel' }, rows });
    const dataOf = async () => {
      const names = (await readdir(join(studio.folder, 'data')).catch(() => [])).sort();

      return Object.fromEntries(
        await Promise.all(
          names.map(async (name) => [name, JSON.parse(await readFile(join(studio.folder, 'data', name), 'utf8'))]),
        ),
      );
    };
    try {
      await mkdir(join(studio.folder, 'data'), { recursive: true });
      await writeFile(join(studio.folder, 'data', 'bestand.json'), JSON.stringify(set('Bestand')));
      const before = await dataOf();
      await writeFile(
        join(studio.dir, 'data.json'),
        JSON.stringify({
          kopfleiste: [{ 'kopfleiste-filme': set('Filme'), bestand: set('Überschrieben') }],
          pille: [{ 'pille-filme': set('Kaputt', 'keine') }, { 'pille-filme': set('Serien') }],
          seitenleiste: [{ 'seitenleiste-filme': set('Weg') }],
        }),
      );
      await studio.call('product:watch', studio.request);
      await studio.call('chat:send', {
        ...studio.request,
        text: 'lass uns nun die startseite gestalten',
        step: 'startseite',
        context: null,
        contextSection: null,
        commentIds: [],
      });
      const gates = ['kopfleiste', 'pille', 'seitenleiste'].flatMap((id) => [`${id}-1`, `${id}-2`]);
      await Promise.all(['parent-1', ...gates].map((gate) => studio.open(gate)));
      await until(() => announcements(studio.events).length === 1, 'the announcement');

      assert.deepEqual(await dataOf(), before);
      const roundData = join(studio.roundDir, 'data');
      assert.deepEqual((await readdir(roundData)).sort(), ['kopfleiste.json', 'pille.json']);
      const setsOf = async (id) => JSON.parse(await readFile(join(roundData, `${id}.json`), 'utf8')).sets;
      assert.deepEqual(await setsOf('kopfleiste'), { 'kopfleiste-filme': set('Filme'), bestand: set('Überschrieben') });
      assert.deepEqual(await setsOf('pille'), { 'pille-filme': set('Serien') });
      const repair = (await studio.turns()).find(({ variant, n }) => variant === 'pille' && n === 2);
      assert.match(repair.text, /layouts-round-1\/data\/pille\.json: "pille-filme": rows: "rows" braucht eine Liste/u);
    } finally {
      await studio.close();
    }
  },
);

const draftOf = (body) => `<main data-section="regal"><h1>Pille</h1>${body}</main>\n`;

/** Runs a round in which `pille` hands over `drafts` turn by turn, and returns its turns, the pages of it that were rendered and the page it ends with. */
const lookedRoundOf = async (
  drafts,
  { findingsOf = () => [], answers = 5, workerTimeoutMs, classes = null, shots = true } = {},
) => {
  const rendered = [];
  const studio = await studioWith({
    workerTimeoutMs,
    renderCheck: async (state, _round, variantId, { shotDir }) => {
      const { html } = state.layoutRounds[0].variants.find(({ id }) => id === variantId).page.free;
      if (variantId === 'pille') rendered.push(html);
      const path = join(shotDir, `${variantId}-desktop.png`);
      await writeFile(path, html);

      return {
        frames: [],
        findings: variantId === 'pille' ? findingsOf(html) : [],
        shots: shots ? [{ device: 'desktop', width: 1280, height: 2400, path }] : [],
      };
    },
  });
  try {
    await writeFile(join(studio.dir, 'drafts.json'), JSON.stringify({ pille: drafts }));
    if (classes) await writeFile(join(studio.dir, 'classes.json'), JSON.stringify({ pille: classes }));
    await studio.call('product:watch', studio.request);
    await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
    const gates = ['kopfleiste', 'pille', 'seitenleiste'].flatMap((id) =>
      Array.from({ length: id === 'pille' ? answers : 5 }, (_, n) => `${id}-${n + 1}`),
    );
    await Promise.all(['parent-1', ...gates].map((gate) => studio.open(gate)));
    await until(() => announcements(studio.events).length === 1, 'the announcement');
    assert.ok(
      lastStart(studio.events).layoutRounds[0].variants.every(({ inWork }) => !inWork),
      'the round opens',
    );

    return {
      turns: (await studio.turns()).filter(({ variant }) => variant === 'pille').map(({ text }) => text),
      rendered,
      errors: studio.events.filter(({ type }) => type === 'error').map(({ text }) => text),
      final: await readFile(join(studio.roundDir, 'pille.html'), 'utf8'),
      finalClass: await readFile(join(studio.roundDir, 'pille.component.ts'), 'utf8'),
    };
  } finally {
    await studio.close();
  }
};

const FINDING = {
  device: 'phone',
  kind: 'broken-image',
  sectionId: 'regal',
  element: 'img',
  selector: 'img',
  text: null,
  numbers: {},
};

const NOT_DRAWN = { ...FINDING, kind: 'not-drawn', sectionId: null, element: 'Seite', text: 'boom' };
const notDrawnWhenBroken = (html) => (html.includes('kaputt') ? [NOT_DRAWN] : []);

test(
  'a repair that breaks a class is rendered and seen again, and its fix is rendered too',
  { timeout: 60_000 },
  async () => {
    const drafts = ['shrink-0 pr-3 text-inherit', 'shrink-0text-inherit', 'shrink-0 text-inherit'].map((classes) =>
      draftOf(`<a class="${classes}">Film</a>`),
    );
    const { turns, rendered, final } = await lookedRoundOf(drafts);

    assert.equal(turns.length, 3, 'drawn, looked at, looked at again; no third look');
    assert.match(turns[1], /pille-desktop\.png/u);
    assert.match(turns[2], /nach deiner Änderung/u);
    assert.match(turns[2], /pille-desktop\.png/u);
    assert.deepEqual(rendered, drafts, 'every version was rendered, the last one included');
    assert.equal(final, drafts[2]);
  },
);

test(
  'a page Studio cannot draw goes back as text without a picture, and the drawn page still gets its look',
  { timeout: 60_000 },
  async () => {
    const refused = draftOf('@for (one of fehlt(); track $index) {<p>Film</p>}');
    const drawn = draftOf('<p>Film</p>');
    const { turns, rendered, final } = await lookedRoundOf([refused, drawn]);

    assert.equal(turns.length, 3);
    assert.match(turns[1], /fehlt der Datensatz "fehlt" \(pages\/start\/layouts-round-1\/data\/pille\.json\)/u);
    assert.doesNotMatch(turns[1], /\.png/u, 'the error line is no picture');
    assert.match(turns[2], /je als ganze Seite/u);
    assert.match(turns[2], /pille-desktop\.png/u);
    assert.deepEqual(rendered, [drawn], 'the kept page is not rendered again');
    assert.equal(final, drawn);
  },
);

test(
  'a page Studio cannot split goes back to its worker with the reason, before the person can pick it',
  { timeout: 60_000 },
  async () => {
    const stuck = '<form #f="ngForm" data-section="regal"><h1>Pille</h1></form>\n';
    const drawn = draftOf('<p>Film</p>');
    const { turns, final } = await lookedRoundOf([stuck, drawn]);

    assert.match(turns[1], /pille\.html: Diese Bereiche lassen sich nicht herauslösen: regal: its tag has to stay/u);
    assert.equal(final, drawn);
  },
);

test(
  'a marked component that would stay markup goes to its worker with the look, and the chat stays silent',
  { timeout: 60_000 },
  async () => {
    const markedOf = (inner) => draftOf(`<div data-component="Pillenzeile">${inner}<b>Eins</b><i>Zwei</i></div>`);
    const fixed = markedOf('<p>Drei</p>');
    const { turns, final, errors } = await lookedRoundOf([markedOf('@let drei = 3; <p>{{ drei }}</p>'), fixed, fixed]);

    assert.equal(turns.length, 3, 'no turn of its own');
    assert.match(turns[1], /„Pillenzeile“ \(data-component\) bleibt einfaches Markup/u);
    assert.match(turns[1], /pille-desktop\.png/u);
    assert.doesNotMatch(turns[2], /bleibt einfaches Markup/u);
    assert.equal(final, fixed);
    assert.deepEqual(errors, []);
  },
);

const LACKING = '<studio-icon name="gibtsnicht"></studio-icon>';

test(
  'a missing icon or field goes to the worker in the one repair with its pictures, and the chat stays silent once it is fixed',
  { timeout: 60_000 },
  async () => {
    const drawn = draftOf('<p>Film</p>');
    const { turns, final, errors } = await lookedRoundOf([draftOf(LACKING), drawn, drawn]);

    assert.match(turns[1], /"gibtsnicht"> gibt es im Iconset nicht/u);
    assert.match(turns[1], /pille-desktop\.png/u);
    assert.doesNotMatch(turns[1], /data-shared/u, 'what nobody sees is no repair');
    assert.doesNotMatch(turns[2], /gibt es im Iconset nicht/u);
    assert.equal(final, drawn);
    assert.deepEqual(errors, []);
  },
);

test(
  'a missing icon that no picture shows gets one repair, and what stays after it is named in the chat',
  { timeout: 60_000 },
  async () => {
    const { turns, errors } = await lookedRoundOf([draftOf(LACKING), draftOf(`<p>Film</p>${LACKING}`)], {
      shots: false,
    });

    assert.equal(turns.length, 2, 'drawn and repaired once');
    assert.match(turns[1], /"gibtsnicht"> gibt es im Iconset nicht/u);
    assert.deepEqual(errors, ['In der Variante „Familiensofa“ fehlt ein Icon. Du kannst sie trotzdem wählen.']);
  },
);

test(
  'a page Studio cannot draw goes back with its missing icons in the same message',
  { timeout: 60_000 },
  async () => {
    const { turns } = await lookedRoundOf([
      draftOf(`@for (one of fehlt(); track $index) {<p>Film</p>}${LACKING}`),
      draftOf('<p>Film</p>'),
    ]);

    assert.match(turns[1], /fehlt der Datensatz "fehlt"/u);
    assert.match(turns[1], /"gibtsnicht"> gibt es im Iconset nicht/u);
  },
);

for (const [what, broken, findingsOf] of [
  ['has more findings', '<p>kaputt</p>', (html) => (html.includes('kaputt') ? [FINDING] : [])],
  [
    'fails to render',
    '<p>kaputt</p>',
    (html) => {
      if (html.includes('kaputt')) throw new Error('round render timed out after 30000 ms');

      return [];
    },
  ],
  ['Studio cannot draw', '@for (one of fehlt(); track $index) {<p>Film</p>}', () => []],
  ['is not drawn', '<p>kaputt</p>', (html) => (html.includes('kaputt') ? [NOT_DRAWN] : [])],
]) {
  test(`a repair that ${what} does not replace the version before it`, { timeout: 60_000 }, async () => {
    const first = draftOf('<p>Film</p>');
    const { turns, final } = await lookedRoundOf([first, draftOf(broken)], { findingsOf });

    assert.equal(final, first);
    assert.ok(turns.length <= 3, 'no open loop');
  });
}

test(
  'the one repair names the errors of the template and of the class together, and the variant stays',
  { timeout: 60_000 },
  async () => {
    const classOf = (body) => `export class Page {\n  filme = () => ['Film'];\n  film = () => 'Film';\n${body}}\n`;
    const clash = draftOf('@for (film of filme(); track $index) {<p>{{ film }}</p>}<b>{{ film() }}</b>');
    const drawn = draftOf('@for (one of filme(); track $index) {<p>{{ one }}</p>}<b>{{ film() }}</b>');
    const { turns, final } = await lookedRoundOf([clash, drawn], {
      classes: [classOf('  breit = () => window.innerWidth;\n  oben = () => document.title;\n'), classOf('')],
    });

    assert.match(turns[1], /film is also a name of the template/u);
    assert.match(turns[1], /"window" ist im Design-Code nicht erlaubt/u);
    assert.match(turns[1], /"document" ist im Design-Code nicht erlaubt/u);
    assert.match(turns[1], /Korrigiere .*`pages\/start\/layouts-round-1\/pille\.component\.ts`/u);
    assert.equal(final, drawn);
  },
);

test('the version before a worse repair comes back with its class', { timeout: 60_000 }, async () => {
  const first = draftOf('<p>{{ before() }}</p>');
  const { final, finalClass } = await lookedRoundOf([first, draftOf('<p>kaputt {{ after() }}</p>')], {
    classes: ['before', 'after'].map((name) => `export class Page {\n  ${name} = () => 'Film';\n}\n`),
    findingsOf: (html) => (html.includes('kaputt') ? [FINDING] : []),
  });

  assert.equal(final, first);
  assert.match(finalClass, /before = /u);
  assert.doesNotMatch(finalClass, /after = /u);
});

test(
  'a first version that is not drawn goes back with its error and no picture, and its repair gets the look',
  { timeout: 60_000 },
  async () => {
    const fixed = draftOf('<p>Film</p>');
    const { turns, final } = await lookedRoundOf([draftOf('<p>kaputt</p>'), fixed], {
      findingsOf: notDrawnWhenBroken,
    });

    assert.match(turns[1], /nicht gezeichnet, sie zeigt nur diesen Fehler: boom/u);
    assert.doesNotMatch(turns[1], /\.png/u);
    assert.match(turns[2], /je als ganze Seite/u);
    assert.equal(final, fixed);
  },
);

test(
  'a variant whose only version is not drawn is dropped, and the run record holds both refusals',
  { timeout: 60_000 },
  async () => {
    await mkdir(join(homedir(), '.cache'), { recursive: true });
    const recordRoot = await mkdtemp(join(homedir(), '.cache', 'studio-fan-out-record-'));
    const studio = await studioWith({
      recordRoot,
      renderCheck: async (_state, _round, variantId) => ({
        frames: [],
        findings: variantId === 'pille' ? [NOT_DRAWN] : [],
      }),
    });
    try {
      await writeFile(
        join(studio.dir, 'classes.json'),
        JSON.stringify({ pille: ['export class Pille {\n  protected readonly offen = true;\n}\n'] }),
      );
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      const gates = ['kopfleiste', 'pille', 'seitenleiste'].flatMap((id) => [`${id}-1`, `${id}-2`, `${id}-3`]);
      await Promise.all(['parent-1', ...gates].map((gate) => studio.open(gate)));
      await until(() => announcements(studio.events).length === 1, 'the announcement');

      const pille = (await studio.turns()).filter(({ variant }) => variant === 'pille');
      assert.equal(pille.length, 2, 'drawn and repaired once');
      assert.deepEqual(
        (await readdir(studio.roundDir, { recursive: true })).filter((name) => name.includes('pille')),
        [],
        'no file of it stays, also not its class',
      );
      const { name } = BRIEF.variants.find(({ id }) => id === 'pille');
      assert.ok(
        announcements(studio.events)[0].text.endsWith(
          ` „${name}“ ist nicht dabei, weil der Entwurf nicht gelungen ist.`,
        ),
        'the chat says that it is missing',
      );
      assert.deepEqual(
        lastStart(studio.events).layoutRounds[0].variants.map(({ id }) => id),
        ['kopfleiste', 'seitenleiste'],
      );
      assert.equal(studio.published('pille'), false);
      const [run] = await readdir(recordRoot);
      const recorded = async (name) =>
        completeJsonlLines(await readFile(join(recordRoot, run, name), 'utf8')).filter(({ key, event }) =>
          (key ?? event.key)?.endsWith('/pille'),
        );
      assert.match((await recorded('sent.jsonl'))[1].message, /nur diesen Fehler: boom/u, 'the refusal it repairs');
      const refused = (await recorded('verdicts.jsonl')).filter(({ event }) => event.type === 'round-refused');
      assert.equal(refused.length, 1);
      assert.match(refused[0].event.lines[0], /nur diesen Fehler: boom/u, 'the refusal that drops it');
      await until(async () => existsSync(join(recordRoot, run, 'meta.json')), 'the end of the record');
    } finally {
      await studio.close();
      await rm(recordRoot, { recursive: true, force: true });
    }
  },
);

test('a variant whose time ends during a look keeps its rendered version', { timeout: 60_000 }, async () => {
  const first = draftOf('<p>Film</p>');
  const { turns, final } = await lookedRoundOf([first], { answers: 1, workerTimeoutMs: 4000 });

  assert.equal(turns.length, 2, 'the look got no answer');
  assert.equal(final, first);
});
