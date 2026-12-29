import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import fsPromises, { chmod, copyFile, mkdir, mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { freshStepTurnOf, resumeKeyOf, storedSessionIdsOf, storeSessionIds, stateLineOf } from './agent-session.mjs';
import { useTextWriter } from './atomic-write.mjs';
import { freeDesignFilesOf, scaffoldDesignComponent } from './design-component.mjs';
import { FIRST_LOOKS, firstPageFiles } from './fixtures/first-page-look.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { adoptedLogoJsonOf } from './logo.mjs';
import { productWritesSettled } from './queue.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

const LOGO_ROUND = JSON.parse(await readFile(fixture('logo-round-1.json'), 'utf8'));

const adoptLogoIn = async (folder) => {
  await mkdir(join(folder, 'foundations', 'logo'), { recursive: true });
  await writeFile(
    join(folder, 'foundations', 'logo', 'logo.json'),
    JSON.stringify(adoptedLogoJsonOf({ number: 1 }, LOGO_ROUND.logos[0])),
  );
};

const openStudio = (project) => {
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => project },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_channel, event) => events.push(event) },
    },
  });

  return { call: (name, request) => handlers.get(name)({}, request), events, stop };
};

const watchReads = () => {
  const finished = [];
  const original = fsPromises.readFile;
  fsPromises.readFile = async (path, ...rest) => {
    try {
      return await original(path, ...rest);
    } finally {
      finished.push(String(path).split('/').slice(-2).join('/'));
    }
  };
  syncBuiltinESMExports();

  return {
    finished,
    stop: () => {
      fsPromises.readFile = original;
      syncBuiltinESMExports();
    },
  };
};

const until = async (check) => {
  for (let tries = 0; tries < 200; tries++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail('timed out');
};

test('each step starts a fresh agent that reads the briefing, a round within a step resumes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-session-'));
  const bin = join(dir, 'bin');
  const project = join(dir, 'project');
  const folder = join(project, '.ethlete', 'design', 'frischling');
  const turnsLog = join(dir, 'turns.jsonl');
  await mkdir(bin);
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'product.json'), '{ "name": "Frischling" }');
  await writeFile(join(folder, 'start', 'questions.json'), '{ "step": "logo", "questions": [] }');
  await writeFile(join(folder, 'start', 'brief.json'), '{ "idea": "Zahnpasta" }');
  await copyFile(fixture('logo-round-1.json'), join(folder, 'start', 'logo-round-1.json'));
  for (const id of ['a', 'b', 'c'])
    for (const kind of ['', '-small'])
      await copyFile(fixture(`logo-round-1-a${kind}.svg`), join(folder, 'start', `logo-round-1-${id}${kind}.svg`));
  await writeFile(
    join(bin, 'claude'),
    `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs');
const argv = process.argv.slice(2);
const flag = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
process.stdin.on('data', (chunk) => {
  const text = JSON.parse(chunk.toString().trim()).message.content;
  appendFileSync(${JSON.stringify(turnsLog)}, JSON.stringify({ pid: process.pid, sessionId: flag('--session-id'), resume: flag('--resume'), text }) + '\\n');
  process.stdout.write(readFileSync(${JSON.stringify(fixture('agent-reply.jsonl'))}, 'utf8'));
});
setInterval(() => undefined, 1000);
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { path: process.env.PATH, project: process.env.STUDIO_V3_PROJECT };
  process.env.PATH = `${bin}:${previous.path}`;
  process.env.STUDIO_V3_PROJECT = project;
  const turns = async () => completeJsonlLines(await readFile(turnsLog, 'utf8').catch(() => ''));
  const idle = (studio, from = 0) =>
    studio.events.slice(from).some((event) => event.type === 'busy' && event.busy === false);
  const request = { key: 'frischling', productId: 'frischling' };

  try {
    const first = openStudio(dir);
    try {
      await first.call('chat:send', { ...request, text: 'Daran weiterarbeiten: wärmer' });
      await until(async () => (await turns()).length === 1);
      await first.call('chat:send', { ...request, text: 'Noch etwas ruhiger' });
      await until(async () => (await turns()).length === 2);
    } finally {
      await first.stop();
    }

    const second = openStudio(dir);
    try {
      await second.call('chat:send', { ...request, text: 'Mehr Weißraum' });
      await until(async () => (await turns()).length === 3);
      await until(() => idle(second));
      const beforePick = second.events.length;
      await second.call('option:adopt', {
        ...request,
        step: 'logo',
        round: 1,
        id: 'a',
        text: 'Logo „Klar“ übernommen.',
      });
      await until(async () => (await turns()).length === 4);
      await until(() => idle(second, beforePick));
      await productWritesSettled();
      const drawn = join(folder, 'pages', 'start', 'layouts-round-1');
      await mkdir(drawn, { recursive: true });
      await writeFile(join(drawn, 'a.json'), '{ "name": "Ruhig", "why": "Ruhe zuerst." }');
      await writeFile(join(drawn, 'a.css'), '');
      // Written together: a read of Studio between the two would write the component at a time of its own.
      writeFileSync(join(drawn, 'a.html'), '<main data-section="inhalt"><h1>Hallo</h1></main>');
      scaffoldDesignComponent(drawn, ['frischling', 'start', 'layouts-round-1', 'a'], {
        root: folder,
        files: freeDesignFilesOf('a'),
      });
      await writeFile(join(drawn, 'b.component.ts'), 'export class B {\n  readonly count = 3;\n}\n');
      await second.call('chat:send', {
        ...request,
        step: 'logo',
        text: 'Daran weiterarbeiten: Logo „Klar“ (aktueller Stand).',
      });
      await until(async () => (await turns()).length === 5);
      await second.call('chat:send', { ...request, step: 'startseite', text: 'Weiter mit der Startseite' });
      await until(async () => (await turns()).length === 6);
      await second.call('option:adopt', {
        ...request,
        step: 'logo',
        round: 1,
        id: 'a',
        text: 'Logo „Klar“ erneut übernommen.',
      });
      await until(async () => (await turns()).length === 7);
    } finally {
      await second.stop();
    }

    const [logo, sameStep, reopened, startseite, back, ahead, readopted] = await turns();
    assert.equal(back.resume, logo.sessionId);
    // `a.component.ts` holds nothing of its own, so there is nothing to read in it.
    const outside = ['a.css', 'a.html', 'a.json', 'b.component.ts']
      .map((name) => `pages/start/layouts-round-1/${name}`)
      .join(', ');
    const picked = 'assets/logo-small.svg, assets/logo.svg, foundations/logo/logo.json';
    assert.equal(
      back.text,
      `Studio hat den Stand gewechselt. Anders als zuletzt: ${picked}, ${outside}. Lies sie neu.\n\nDaran weiterarbeiten: Logo „Klar“ (aktueller Stand).`,
    );
    assert.equal(ahead.resume, startseite.sessionId);
    assert.equal(
      ahead.text,
      `Studio hat den Stand gewechselt. Anders als zuletzt: ${outside}. Lies sie neu.\n\nWeiter mit der Startseite`,
    );
    assert.equal(readopted.resume, logo.sessionId);
    assert.equal(readopted.text, 'Logo „Klar“ erneut übernommen.');
    assert.ok(logo.sessionId);
    assert.match(logo.text, /^Schritt Logo\./);
    assert.match(logo.text, /start\/brief\.json/);
    assert.match(logo.text, /Daran weiterarbeiten: wärmer$/);

    assert.equal(sameStep.pid, logo.pid);
    assert.equal(sameStep.text, 'Noch etwas ruhiger');

    assert.equal(reopened.resume, logo.sessionId);
    assert.equal(reopened.text, 'Mehr Weißraum');

    assert.notEqual(startseite.pid, reopened.pid);
    assert.equal(startseite.resume, null);
    assert.ok(startseite.sessionId && startseite.sessionId !== logo.sessionId);
    assert.match(
      startseite.text,
      /^Schritt Startseite\. Du startest in diesem Schritt neu, ohne den Chat der früheren Schritte\./,
    );
    assert.match(
      startseite.text,
      /\n- start\/brief\.json: \{"idea":"Zahnpasta"\}[^]*\n- foundations\/logo\/logo\.json: \{"round":1,/,
    );
    assert.match(startseite.text, /Logo „Klar“ übernommen\.\n/);
    const { knownStates, ...ids } = JSON.parse(await readFile(join(folder, 'start', 'agent-sessions.json'), 'utf8'));
    assert.deepEqual(ids, {
      [resumeKeyOf({ step: 'logo', settings: { cli: 'claude' } })]: logo.sessionId,
      [resumeKeyOf({ step: 'startseite', settings: { cli: 'claude' } })]: startseite.sessionId,
    });
    assert.deepEqual(Object.keys(knownStates).sort(), Object.keys(ids).sort());

    const chat = JSON.parse(await readFile(join(folder, 'start', 'chat.json'), 'utf8'));
    assert.deepEqual(
      chat.filter((item) => !['agent', 'thinking'].includes(item.kind)).map((item) => [item.kind, item.text]),
      [
        ['user', 'Daran weiterarbeiten: wärmer'],
        ['user', 'Noch etwas ruhiger'],
        ['user', 'Mehr Weißraum'],
        ['event', 'Logo „Klar“ übernommen.'],
        ['user', 'Daran weiterarbeiten: Logo „Klar“ (aktueller Stand).'],
        ['user', 'Weiter mit der Startseite'],
        ['event', 'Logo „Klar“ erneut übernommen.'],
      ],
    );
  } finally {
    process.env.PATH = previous.path;
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
    await rm(dir, { recursive: true });
  }
});

test('picking another page look never exposes a half-written direction.json to the check after a turn', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-session-'));
  const bin = join(dir, 'bin');
  const project = join(dir, 'project');
  const folder = join(project, '.ethlete', 'design', 'frischling');
  const turnsLog = join(dir, 'turns.jsonl');
  const replyGate = join(dir, 'reply-gate');
  await mkdir(bin);
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'product.json'), '{ "name": "Frischling" }');
  await writeFile(join(folder, 'start', 'questions.json'), '{ "step": "startseite", "questions": [] }');
  await writeFile(join(folder, 'start', 'brief.json'), '{ "idea": "Zahnpasta" }');
  await adoptLogoIn(folder);
  await writeFiles(folder, firstPageFiles());
  await writeFile(
    join(bin, 'claude'),
    `#!/usr/bin/env node
const { appendFileSync, existsSync, readFileSync } = require('node:fs');
const argv = process.argv.slice(2);
const flag = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
process.stdin.on('data', (chunk) => {
  const text = JSON.parse(chunk.toString().trim()).message.content;
  if (text.includes('Give names to the building blocks')) {
    for (const entry of [
      { type: 'assistant', message: { id: 'names', content: [{ type: 'text', text: '{"names":{}}' }] } },
      { type: 'result', is_error: false, result: '{"names":{}}' },
    ]) process.stdout.write(JSON.stringify(entry) + '\\n');
    return;
  }
  appendFileSync(${JSON.stringify(turnsLog)}, JSON.stringify({ pid: process.pid, sessionId: flag('--session-id'), resume: flag('--resume'), text }) + '\\n');
  while (text.includes('Weiter mit Startseite') && !existsSync(${JSON.stringify(replyGate)})) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
  process.stdout.write(readFileSync(${JSON.stringify(fixture('agent-reply.jsonl'))}, 'utf8'));
});
setInterval(() => undefined, 1000);
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { path: process.env.PATH, project: process.env.STUDIO_V3_PROJECT };
  process.env.PATH = `${bin}:${previous.path}`;
  process.env.STUDIO_V3_PROJECT = project;
  const turns = async () => completeJsonlLines(await readFile(turnsLog, 'utf8').catch(() => ''));
  const idleCount = (studio) => studio.events.filter((event) => event.type === 'busy' && event.busy === false).length;
  const request = { key: 'frischling', productId: 'frischling' };
  const adopt = { ...request, step: 'startseite', id: 'a' };
  const studio = openStudio(dir);
  const reads = watchReads();
  let restoreWriter = () => undefined;
  const { promise: written, resolve: release } = Promise.withResolvers();

  try {
    await studio.call('chat:send', { ...request, text: 'Daran weiterarbeiten: wärmer' });
    await until(async () => (await turns()).length === 1);
    await until(() => idleCount(studio) === 1);
    await studio.call('option:adopt', { ...adopt, round: 1, text: 'Startseite übernommen.' });
    await until(async () => (await turns()).length === 2);
    await until(() => idleCount(studio) === 2);

    const foundations = FIRST_LOOKS[1];
    await writeFiles(folder, firstPageFiles({ round: 2, foundations }));
    await studio.call('product:watch', request);
    await until(() =>
      studio.events.some((event) => event.type === 'start' && event.layoutRounds.some(({ number }) => number === 2)),
    );
    const { promise: reachedTruncation, resolve: truncated } = Promise.withResolvers();
    restoreWriter = useTextWriter(async (path, text) => {
      const handle = await open(path, 'w');
      try {
        if (path.includes('direction.json')) {
          truncated();
          await written;
        }
        await handle.writeFile(text);
      } finally {
        await handle.close();
      }
    });
    await studio.call('chat:send', { ...request, step: 'startseite', text: 'Weiter mit Startseite' });
    await until(async () => (await turns()).length === 3);
    const adopting = studio.call('option:adopt', { ...adopt, round: 2, text: 'Neue Startseite übernommen.' });
    await Promise.race([
      reachedTruncation,
      adopting.then(() => assert.fail('the pick finished before staging direction.json')),
    ]);
    const readsBefore = reads.finished.length;
    await writeFile(replyGate, '');
    await until(() => {
      const after = reads.finished.slice(readsBefore);
      const questions = after.indexOf('start/questions.json');
      return questions !== -1 && after.indexOf('start/direction.json', questions) !== -1;
    });
    release();
    await adopting;
    await until(async () => (await turns()).length >= 4);
    await new Promise((resolve) => setTimeout(resolve, 300));

    const all = await turns();
    assert.equal(all.length, 4);
    assert.equal(all[3].pid, all[2].pid, 'the session that plans the start page stays');
    assert.match(all[3].text, /^Neue Startseite übernommen\./);
    const direction = JSON.parse(await readFile(join(folder, 'start', 'direction.json'), 'utf8'));
    assert.equal(direction.colors.primary, foundations.colors.primary);
  } finally {
    release();
    reads.stop();
    restoreWriter();
    await studio.stop();
    process.env.PATH = previous.path;
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
    await rm(dir, { recursive: true });
  }
});

test('a half-done write of agent-sessions.json leaves the stored ids readable', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-session-ids-'));
  try {
    const key = resumeKeyOf({ step: 'logo', settings: { cli: 'claude' }, env: {} });
    await storeSessionIds(dir, { [key]: 'alt' });
    const restoreWriter = useTextWriter(async (path, text) => {
      await writeFile(path, text.slice(0, 5));
      throw new Error('exit mid-write');
    });
    try {
      await assert.rejects(storeSessionIds(dir, { [key]: 'neu' }), /exit mid-write/);
    } finally {
      restoreWriter();
    }

    assert.deepEqual(await storedSessionIdsOf(dir), { [key]: 'alt' });
  } finally {
    await rm(dir, { recursive: true });
  }
});

test('the first message of a step carries the product facts, so the agent need not read the adopted files', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-v3-facts-'));
  const put = async (file, value) => {
    await mkdir(join(folder, file, '..'), { recursive: true });
    await writeFile(join(folder, file), typeof value === 'string' ? value : JSON.stringify(value, null, 2));
  };
  await put('start/brief.json', { idea: 'Zahnpasta' });
  await put('foundations/colors/colors.json', { colors: { primary: '#123456' } });
  await put('foundations/icons/icons.json', { set: 'lucide', icons: ['heart', 'star'] });
  await put('assets/logo.svg', '<svg viewBox="0 0 10 10"/>');
  await put('assets/logo-small.svg', '<svg viewBox="0 0 4 4"/>');
  await put('assets/logo-inverse.svg', '<svg viewBox="0 0 8 8"/>');
  await put('data/serien.json', { name: 'Serien', fields: { titel: 'Titel', umfang: 'Umfang' }, rows: [] });
  await writeSplitPage(folder);

  const message = freshStepTurnOf(folder, 'startseite', 'Zeichne die Startseite');

  assert.match(message, /start\/brief\.json: \{"idea":"Zahnpasta"\}/u);
  assert.match(message, /foundations\/colors\/colors\.json: \{"colors":\{"primary":"#123456"\}\}/u);
  assert.match(message, /"icons":\["heart","star"\]/u);
  assert.match(message, /assets\/logo\.svg: <svg viewBox="0 0 10 10"\/>/u);
  assert.match(message, /assets\/logo-small\.svg: <svg viewBox="0 0 4 4"\/>/u);
  assert.match(message, /assets\/logo-inverse\.svg: <svg viewBox="0 0 8 8"\/>/u);
  assert.match(message, /Datensatz data\/serien\.json: Felder titel, umfang/u);
  assert.match(message, /^- Abschnitte in pages\/start\/page\.html: liste \(elements\/liste\/\)$/mu);
  assert.doesNotMatch(message, /page\.json/u);
  assert.doesNotMatch(message, /Lies zuerst/u);
  assert.ok(message.endsWith('\n\nZeichne die Startseite'));
  await rm(folder, { recursive: true, force: true });
});

test('a changed state is told by its files, a long list by their folders, and never what stands elsewhere in the message', () => {
  const goneAt = (path) => (path.startsWith('elements/alt/') ? 'elements/alt/' : path);
  const many = (folder) => Array.from({ length: 13 }, (_, at) => `${folder}/${at}.html`);

  assert.equal(stateLineOf(null), null);
  assert.equal(stateLineOf({ changed: [], gone: [], goneAt }), null);
  assert.equal(
    stateLineOf({ changed: ['a.json'], gone: ['b.json'], goneAt }, { root: 'laden' }),
    'Studio hat den Stand gewechselt. Anders als zuletzt: laden/a.json, weg: laden/b.json. Lies sie neu.',
  );
  assert.equal(
    stateLineOf({ changed: [...many('pages/start'), 'data/x.json'], gone: many('elements/alt'), goneAt }),
    'Studio hat den Stand gewechselt. Anders als zuletzt: pages/start/, data/x.json, weg: elements/alt/. Lies sie neu.',
  );
  assert.equal(stateLineOf({ changed: ['a.json'], gone: [], goneAt }, { isTold: (path) => path === 'a.json' }), null);
  assert.equal(
    stateLineOf({ isUnknown: true }),
    'Studio hat den Stand gewechselt. Lies die Dateien neu, bevor du weiterarbeitest.',
  );
});
