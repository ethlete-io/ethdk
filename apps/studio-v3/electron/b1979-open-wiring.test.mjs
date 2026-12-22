import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { appendFile, copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { startStateOf } from './product-state.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8', import.meta.url));

const FAKE_CLAUDE = (dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const dir = ${JSON.stringify(dir)};
const argv = process.argv.slice(2);
const tools = argv.includes('--tools') ? argv[argv.indexOf('--tools') + 1] : null;
const role = tools === 'Read,Write,Edit,Glob' ? 'lift' : 'chat';
let n = 0;
let buffer = '';
let queue = Promise.resolve();
const gate = (name) => new Promise((resolve) => {
  const check = () => (fs.existsSync(path.join(dir, 'gates', name)) ? resolve() : setTimeout(check, 20));
  check();
});
const reply = (text) => {
  process.stdout.write(JSON.stringify({ type: 'assistant', message: { id: role + '-' + process.pid + '-' + n, content: [{ type: 'text', text }] } }) + '\\n');
  process.stdout.write(JSON.stringify({ type: 'result', is_error: false, duration_ms: 1, result: text }) + '\\n');
};
const answer = async (text) => {
  n++;
  fs.appendFileSync(path.join(dir, 'turns.jsonl'), JSON.stringify({ role, n, text }) + '\\n');
  if (role === 'lift') await gate('lift');
  reply('Ok.');
};
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  buffer += chunk;
  const lines = buffer.split('\\n');
  buffer = lines.pop();
  for (const line of lines.filter(Boolean)) queue = queue.then(() => answer(JSON.parse(line).message.content));
});
setInterval(() => undefined, 1000);
`;

const until = async (check, what) => {
  for (let tries = 0; tries < 800; tries++) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail(`timed out: ${what}`);
};

const STRAY_TAG = '</b>';

const REPEAT_PAGE = `<header data-section="kopf"><h1>Start</h1></header>
<section data-section="reihe"><studio-repeat set="genres"><p><studio-field name="genre"></studio-field></p></studio-repeat></section>
`;

const projectCopy = async ({ adopted = false, angular = false } = {}) => {
  const project = await mkdtemp(join(tmpdir(), 'studio-v3-open-wiring-project-'));
  await cp(fixture, project, { recursive: true });
  const product = join(project, '.ethlete/design/tomflix');
  const start = join(product, 'pages/start');
  const picked = join(start, 'layouts-round-2/stoebern.html');
  await (angular ? writeFile(picked, REPEAT_PAGE) : appendFile(picked, STRAY_TAG));
  if (adopted) {
    await copyFile(join(start, 'layouts-round-2/stoebern.html'), join(start, 'page.html'));
    await copyFile(join(start, 'layouts-round-2/stoebern.css'), join(start, 'page.css'));
    await writeFile(join(start, 'page.json'), `${JSON.stringify({ free: true }, null, 2)}\n`);
    const path = join(product, 'start/adopted.json');
    await writeFile(path, JSON.stringify({ ...JSON.parse(await readFile(path, 'utf8')), startseite: 2 }));
  }

  return project;
};

const studioWith = async ({ project, dialog = {} }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-open-wiring-'));
  const bin = join(dir, 'bin');
  await mkdir(bin);
  await mkdir(join(dir, 'gates'));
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
  const renders = [];
  const shot = (device) => ({ device, width: 1, height: 1, bitmap: Buffer.alloc(4) });
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog,
    app: { getPath: () => dir },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_name, event) => events.push(event) },
    },
    renderBitmaps: async (...args) => {
      renders.push(args);

      return { shots: [shot('desktop'), shot('phone')] };
    },
  });

  return {
    events,
    renders,
    request: { key: 'tomflix', productId: 'tomflix' },
    call: (name, request) => handlers.get(name)({}, request),
    turns: () => readFile(join(dir, 'turns.jsonl'), 'utf8').then(completeJsonlLines, () => []),
    open: (name) => writeFile(join(dir, 'gates', name), ''),
    close: async () => {
      stop();
      process.env = previous;
      await rm(dir, { recursive: true, force: true });
    },
  };
};

const refusals = (events) =>
  events.filter((event) => event.type === 'text' && event.text.startsWith('Die Seite bleibt eine freie Seite'));
const pageJsonOf = async (project) =>
  JSON.parse(await readFile(join(project, '.ethlete/design/tomflix/pages/start/page.json'), 'utf8'));

test('a project switch during the start page pick splits no page in the new project', { timeout: 60_000 }, async () => {
  const project = await projectCopy();
  const elsewhere = await projectCopy({ adopted: true });
  const studio = await studioWith({
    project,
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [elsewhere] }) },
  });
  try {
    await studio.open('lift');
    const picked = studio
      .call('option:adopt', { ...studio.request, step: 'startseite', round: 2, id: 'stoebern', text: 'Gewählt.' })
      .catch(() => undefined);
    await studio.call('project:open');
    await picked;
    await delay(1500);
    assert.deepEqual(
      (await studio.turns()).filter(({ role }) => role === 'lift'),
      [],
    );
    assert.equal(studio.renders.length, 0);
    assert.deepEqual(await pageJsonOf(elsewhere), { free: true });
    assert.equal(existsSync(join(elsewhere, '.ethlete/design/tomflix/pages/start/extract')), false);
  } finally {
    await studio.close();
    await rm(project, { recursive: true, force: true });
    await rm(elsewhere, { recursive: true, force: true });
  }
});

test('a chat message sent while the lift turn runs waits for the split to end', { timeout: 60_000 }, async () => {
  const project = await projectCopy();
  const studio = await studioWith({ project });
  try {
    await studio.call('product:watch', studio.request);
    await studio.call('option:adopt', {
      ...studio.request,
      step: 'startseite',
      round: 2,
      id: 'stoebern',
      text: 'Gewählt.',
    });
    await until(async () => (await studio.turns()).some(({ role }) => role === 'lift'), 'the lift turn');
    let sent = false;
    const sending = studio
      .call('chat:send', { ...studio.request, text: 'Nach dem Zerlegen', step: 'startseite' })
      .then(() => (sent = true));
    await delay(500);
    assert.equal(sent, false);
    assert.equal((await studio.turns()).filter(({ text }) => text.includes('Nach dem Zerlegen')).length, 0);
    await studio.open('lift');
    await sending;
    await until(
      async () => (await studio.turns()).some(({ text }) => text.includes('Nach dem Zerlegen')),
      'the chat turn',
    );
    const turns = await studio.turns();
    const asked = turns.findIndex(({ text }) => text.includes('Nach dem Zerlegen'));
    assert.ok(
      turns.slice(asked).every(({ role }) => role !== 'lift'),
      JSON.stringify(turns.map(({ role, n }) => [role, n])),
    );
    assert.equal(refusals(studio.events).length, 1);
  } finally {
    await studio.close();
    await rm(project, { recursive: true, force: true });
  }
});

test(
  'a chat message or answer queued behind the split does not go to the project opened meanwhile',
  { timeout: 60_000 },
  async () => {
    const project = await projectCopy();
    const elsewhere = await projectCopy();
    const answersOf = (dir) =>
      readFile(join(dir, '.ethlete/design/tomflix/start/answers.json'), 'utf8').catch(() => null);
    const answersBefore = await answersOf(elsewhere);
    const studio = await studioWith({
      project,
      dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [elsewhere] }) },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', {
        ...studio.request,
        step: 'startseite',
        round: 2,
        id: 'stoebern',
        text: 'Gewählt.',
      });
      await until(async () => (await studio.turns()).some(({ role }) => role === 'lift'), 'the lift turn');
      const sending = studio.call('chat:send', { ...studio.request, text: 'Nur für A', step: 'startseite' });
      const answering = studio.call('chat:answer', { ...studio.request, answers: { ton: 'A' }, text: 'Antwort für A' });
      await delay(300);
      await studio.call('project:open');
      await Promise.all([sending, answering]);
      await delay(1500);
      const texts = (await studio.turns()).map(({ text }) => text);
      assert.equal(texts.filter((text) => text.includes('Nur für A') || text.includes('Antwort für A')).length, 0);
      assert.equal(await answersOf(elsewhere), answersBefore);
    } finally {
      await studio.close();
      await rm(project, { recursive: true, force: true });
      await rm(elsewhere, { recursive: true, force: true });
    }
  },
);

test(
  'opening a product with an adopted free start page splits it once, and a refused split is not retried',
  { timeout: 60_000 },
  async () => {
    const project = await projectCopy({ adopted: true });
    const studio = await studioWith({ project });
    try {
      await studio.open('lift');
      await studio.call('product:watch', studio.request);
      await until(() => refusals(studio.events).length === 1, 'the refusal line');
      assert.ok(
        studio.events.some(
          (event) => event.type === 'status' && event.text.startsWith('Zerlegt die Seite in Bausteine'),
        ),
      );
      await until(
        () => studio.events.some((event) => event.type === 'busy' && !event.busy && event.key === studio.request.key),
        'busy released',
      );
      const lifted = (await studio.turns()).filter(({ role }) => role === 'lift').length;
      assert.ok(lifted >= 1);
      await studio.call('product:watch', studio.request);
      await studio.call('product:watch', { ...studio.request, key: 'other' });
      await delay(1000);
      assert.equal((await studio.turns()).filter(({ role }) => role === 'lift').length, lifted);
      assert.equal(refusals(studio.events).length, 1);
      assert.deepEqual(await pageJsonOf(project), { free: true });
    } finally {
      await studio.close();
      await rm(project, { recursive: true, force: true });
    }
  },
);

test(
  'the busy indicator stays on while the lift runs, also when the pick replaces the chat session',
  {
    timeout: 60_000,
  },
  async () => {
    const project = await projectCopy();
    const studio = await studioWith({ project });
    const released = (from) =>
      studio.events.slice(from).filter((event) => event.type === 'busy' && !event.busy && event.key === 'tomflix');
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('chat:send', { ...studio.request, text: 'Zu den Icons', step: 'icons' });
      await until(() => released(0).length > 0, 'the icons turn');
      await studio.call('option:adopt', {
        ...studio.request,
        step: 'startseite',
        round: 2,
        id: 'stoebern',
        text: 'Gewählt.',
      });
      await until(async () => (await studio.turns()).some(({ role }) => role === 'lift'), 'the lift turn');
      await until(
        async () => (await studio.turns()).some(({ role, text }) => role === 'chat' && text.includes('Gewählt.')),
        'the adoption turn',
      );
      await delay(1500);
      const from = studio.events.findIndex(
        (event) => event.type === 'status' && event.text.startsWith('Zerlegt die Seite in Bausteine'),
      );
      assert.ok(from >= 0);
      assert.deepEqual(released(from), []);
      await studio.open('lift');
      await until(() => released(from).length > 0, 'busy released after the split');
    } finally {
      await studio.close();
      await rm(project, { recursive: true, force: true });
    }
  },
);

const pageAfterASplitCouldRun = async (studio, project) => {
  await studio.call('chat:send', { ...studio.request, text: 'Danach', step: 'startseite' });
  await until(async () => (await studio.turns()).some(({ text }) => text.includes('Danach')), 'the chat turn');
  const { page } = await startStateOf(join(project, '.ethlete/design/tomflix'), { pageId: 'start' });

  return page;
};

const assertStaysAngular = async (studio, project, { split = false } = {}) => {
  const page = await pageAfterASplitCouldRun(studio, project);
  const read = (path) => readFile(join(project, '.ethlete/design/tomflix', path), 'utf8');
  assert.deepEqual(await pageJsonOf(project), split ? { free: true, split: true } : { free: true });
  assert.match(page.component?.file ?? '', /pages\/start\/page\.component\.ts$/u);
  assert.equal(page.component.error, undefined);
  if (split) assert.match(await read('elements/reihe/reihe.html'), /<studio-repeat set="genres">/u);
  else assert.equal(await read('pages/start/page.html'), REPEAT_PAGE, 'the page keeps the picked template');
  assert.deepEqual(
    (await studio.turns()).filter(({ role }) => role === 'lift'),
    [],
  );
  assert.equal(studio.renders.length, 0);
  assert.deepEqual(
    studio.events.filter(({ type, text }) => ['text', 'status'].includes(type) && /Bausteine|freie Seite/u.test(text)),
    [],
  );
};

test(
  'a picked page with a scaffolded component is split by the pick itself: no chat line, no lift turn',
  { timeout: 60_000 },
  async () => {
    const project = await projectCopy({ angular: true });
    const studio = await studioWith({ project });
    try {
      await studio.open('lift');
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', {
        ...studio.request,
        step: 'startseite',
        round: 2,
        id: 'stoebern',
        text: 'Gewählt.',
      });
      await assertStaysAngular(studio, project, { split: true });
    } finally {
      await studio.close();
      await rm(project, { recursive: true, force: true });
    }
  },
);

test(
  'opening a product whose free start page has no component yet scaffolds it and does not split it',
  { timeout: 60_000 },
  async () => {
    const project = await projectCopy({ adopted: true, angular: true });
    const studio = await studioWith({ project });
    try {
      await studio.open('lift');
      await studio.call('product:watch', studio.request);
      await delay(1500);
      await assertStaysAngular(studio, project);
    } finally {
      await studio.close();
      await rm(project, { recursive: true, force: true });
    }
  },
);
