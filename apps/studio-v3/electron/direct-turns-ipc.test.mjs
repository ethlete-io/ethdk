import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { moveSection } from './adopt.mjs';
import { chatLogPathOf, readChatLog } from './chat-log.mjs';
import { copyOfCase } from './fixtures/case-dir.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const LEAK = '\n:host { padding-bottom: 91px; }';
const PHONE_ONLY = '\n@media (max-width: 600px) { :host { padding-bottom: 92px; } }';

const pageWith = (section, part) => ({
  'elements/zweite/zweite.json': JSON.stringify({ name: 'zweite', page: 'start', tag: 'section' }),
  'elements/zweite/zweite.html': '<h2>Zwei</h2>',
  'elements/zweite/zweite.css': ':host { display: block; }',
  'pages/start/page.json': JSON.stringify({ free: true, split: true, name: 'Startseite' }),
  'pages/start/page.html': `<section studio-element-${part} data-section="${section}" data-name="${section}"></section><section studio-element-zweite data-section="zweite" data-name="zweite"></section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  'pages/start/changes.json': JSON.stringify({ asked: [section] }),
  [`elements/${part}/${part}.json`]: JSON.stringify({ name: section, page: 'start', tag: 'section' }),
  [`elements/${part}/${part}.html`]: '<h1>Eins</h1>',
  [`elements/${part}/${part}.css`]: ':host { display: block; }',
});

const fakeClaude = (dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const { css, leak, phoneOnly, diesOnRepair, drawings, files } = JSON.parse(fs.readFileSync(${JSON.stringify(join(dir, 'answers.json'))}, 'utf8'));
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  for (const line of chunk.split('\\n').filter(Boolean)) {
    const isRepair = JSON.stringify(JSON.parse(line).message.content).includes('ändert aber auch');
    if (isRepair && diesOnRepair) { setTimeout(() => process.exit(1), 700); continue; }
    const isWish = line.includes('Mehr Platz am Handy');
    if (line.includes('Noch etwas') && !drawings) continue;
    const say = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
    const write = (file, content) => {
      const id = 'tool-' + file;
      if (drawings) say({ type: 'assistant', message: { id: 'msg-' + id, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: file } }] } });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content);
      if (drawings) say({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
    };
    if (isWish && drawings) write(drawings, '<div data-drawing="Leer"></div>');
    if (isWish) for (const [file, text] of Object.entries(files)) write(file, text);
    if (isRepair || isWish) write(css, isRepair ? phoneOnly : leak);
    say({ type: 'assistant', message: { id: 'msg-' + Date.now(), content: [{ type: 'text', text: 'Fertig.' }] } });
    say({ type: 'result', is_error: false, duration_ms: 1, result: 'Fertig.' });
  }
});
setInterval(() => fs.existsSync(${JSON.stringify(join(dir, 'exit'))}) && process.exit(1), 50);
`;

const until = async (check, what) => {
  for (let tries = 0; tries < 800; tries++) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail(`timed out: ${what}`);
};

const studioWith = async (
  t,
  {
    section,
    renderBitmaps,
    diesOnRepair = false,
    isLeaking = true,
    isDrawing = false,
    isRoundOfAgent = false,
    isTwice = false,
    checkLimitMs,
    draws = null,
    standing = null,
    part = section,
  },
) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-direct-turns-'));
  const project = copyOfCase('STUDIO_V3_FAN_OUT_CASE', 'studio-v3-direct-turns-project-');
  const folder = join(project, '.ethlete', 'design', 'tomflix');
  for (const part of ['pages', 'elements', 'components', 'start/adopted.json', 'start/agent-sessions.json'])
    await rm(join(folder, part), { recursive: true, force: true });
  await writeFiles(folder, pageWith(section, part));
  const round = join(folder, `pages/start/${section}-round-1`);
  const element = join(folder, `elements/${part}/${part}`);
  if (standing) await writeFile(`${element}.drawings.html`, standing);
  const css = await readFile(`${element}.css`, 'utf8');
  const reason = JSON.stringify({ name: 'Mehr Abstand', why: 'Weil.', direct: true, only: 'phone' });
  const html = draws ?? (await readFile(`${element}.html`, 'utf8'));
  await writeFile(
    join(dir, 'answers.json'),
    JSON.stringify({
      css: join(round, 'a.css'),
      leak: css + (isLeaking ? LEAK : PHONE_ONLY),
      phoneOnly: css + PHONE_ONLY,
      diesOnRepair,
      drawings: isDrawing ? `${element}.drawings.html` : null,
      files: {
        ...(isRoundOfAgent && { [join(round, 'a.html')]: html, [join(round, 'a.json')]: reason }),
        ...(isTwice && { [join(round, 'b.html')]: html, [join(round, 'b.json')]: reason }),
      },
    }),
  );
  const drawRound = async () => {
    await mkdir(round, { recursive: true });
    await writeFile(join(round, 'a.html'), html);
    await writeFile(join(round, 'a.css'), css);
    await writeFile(join(round, 'a.json'), reason);
  };
  await mkdir(join(dir, 'bin'));
  await writeFile(join(dir, 'bin', 'claude'), fakeClaude(dir), { mode: 0o755 });
  await writeFile(join(dir, 'studio-v3-agent.json'), JSON.stringify({ cli: 'claude' }));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [join(dir, 'bin'), process.env.PATH].join(delimiter),
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: '',
    STUDIO_V3_AGENT_LOG: '',
    CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
  });
  for (const level of ['error', 'info']) t.mock.method(console, level, () => undefined);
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
    renderBitmaps: (state) => renderBitmaps(state, join(round, 'a.css')),
    checkLimitMs,
  });
  t.after(async () => {
    await stop();
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
    await rm(project, { recursive: true, force: true });
  });
  const call = (name, more = {}) => handlers.get(name)({}, { key: 'tomflix', productId: 'tomflix', ...more });
  await call('product:watch');

  const pageHtml = () => readFile(join(folder, 'pages/start/page.html'), 'utf8');

  return {
    call,
    drawRound,
    events,
    round,
    /** What the chat says to the person besides the agent: each line as often as it was shown and as it is kept. */
    told: async (pattern) => ({
      shown: events.filter(({ type, text }) => (type === 'text' || type === 'error') && pattern.test(text)),
      kept: (await readChatLog(chatLogPathOf(folder))).filter(({ text }) => pattern.test(text ?? '')),
    }),
    exitAgent: () => writeFile(join(dir, 'exit'), ''),
    pageHtml,
    /** The section goes behind the one after it, as a direct change of the agent writes it. */
    moveBelowNext: async () => {
      const ids = [...(await pageHtml()).matchAll(/data-section="([^"]+)"/gu)].map(([, id]) => id);
      await moveSection(folder, section, { after: ids[ids.indexOf(section) + 1] });
      await call('page:show', { pageId: 'start' });
    },
    pageMarkup: () => readFile(`${element}.html`, 'utf8'),
    drawings: () => readFile(`${element}.drawings.html`, 'utf8').catch(() => null),
    pageCss: () => readFile(`${element}.css`, 'utf8'),
  };
};

const heldRecheckOf = (section) => {
  const recheck = Promise.withResolvers();
  const held = { isRechecked: false, release: recheck.resolve };
  const renderBitmaps = async ({ layoutRounds }, cssPath) => {
    const css = existsSync(cssPath) ? readFileSync(cssPath, 'utf8') : '';
    const isChange = layoutRounds[0].variants[0].id.startsWith(`${section}-`);
    if (css.includes('92px')) {
      held.isRechecked = true;
      await recheck.promise;
    }

    return {
      shots: [
        { width: 1, height: 1, sections: [], bitmap: Buffer.alloc(4, isChange && css.includes('91px') ? 9 : 200) },
      ],
    };
  };

  return { held, renderBitmaps };
};

const CHECK_LIMIT_MS = 3_600_001;

/** Ends the open checks when the test says so: a limit on the clock can pass before the check has begun. */
const heldCheckLimit = (t) => {
  const start = globalThis.setTimeout;
  const limits = [];
  t.mock.method(globalThis, 'setTimeout', (run, ms, ...more) => {
    if (ms === CHECK_LIMIT_MS) limits.push(run);

    return start(run, ms, ...more);
  });

  return { reach: () => limits.splice(0).forEach((run) => run()) };
};

for (const section of ['angebot', 'stoerungen']) {
  test(`${section}: a repaired direct change waits for the check of its repair, then goes into the page`, async (t) => {
    const { held, renderBitmaps } = heldRecheckOf(section);
    const { call, drawRound, events, round, pageCss } = await studioWith(t, { section, renderBitmaps });
    const failed = () => events.filter(({ type, text }) => type === 'text' && text?.includes('hat nicht geklappt'));
    const before = await pageCss();
    await drawRound();
    await call('chat:send', { text: 'Mehr Platz am Handy' });
    await until(() => held.isRechecked, 'the repair is checked');
    await delay(1000);
    assert.deepEqual(failed(), []);
    assert.equal(await pageCss(), before, 'not taken over before its check is through');
    assert.ok(existsSync(round));

    held.release();
    await until(async () => (await pageCss()).includes('92px'), 'the change is taken over');
    assert.deepEqual(failed(), []);
  });

  test(`${section}: a direct change left to a turn whose agent dies is still taken over`, async (t) => {
    const { held, renderBitmaps } = heldRecheckOf(section);
    const { call, drawRound, events, exitAgent, pageCss } = await studioWith(t, { section, renderBitmaps });
    await drawRound();
    await call('chat:send', { text: 'Mehr Platz am Handy' });
    await until(() => held.isRechecked, 'the repair is checked');
    await delay(1000);
    await exitAgent();
    await until(() => events.some(({ type }) => type === 'error'), 'the agent is gone');

    held.release();
    await until(async () => (await pageCss()).includes('92px'), 'the change is taken over');
  });

  for (const order of ['before', 'after'])
    test(`${section}: a direct change is taken over when the agent dies on the next message, its check through ${order} that`, async (t) => {
      const { held, renderBitmaps } = heldRecheckOf(section);
      const studio = await studioWith(t, { section, renderBitmaps, isLeaking: false });
      const { call, drawRound, events, exitAgent, pageCss } = studio;
      await drawRound();
      await call('chat:send', { text: 'Mehr Platz am Handy' });
      await until(() => held.isRechecked, 'the change is checked');
      await call('chat:send', { text: 'Noch etwas' });
      if (order === 'before') {
        held.release();
        await delay(500);
      }
      await exitAgent();
      await until(() => events.some(({ type }) => type === 'error'), 'the agent is gone');
      held.release();

      await until(async () => (await pageCss()).includes('92px'), 'the change is taken over');
      const noted = () => events.filter(({ type }) => type === 'noted').length;
      await until(noted, 'the change is noted');
      await delay(500);
      assert.equal(noted(), 1);
    });

  test(`${section}: a direct change with a missing icon stands after its repairs, and its undo takes it back`, async (t) => {
    const { held, renderBitmaps } = heldRecheckOf(section);
    held.release();
    const draws = '<h1>Neu</h1><studio-icon name="gibt-es-nicht"></studio-icon>';
    const studio = await studioWith(t, { section, renderBitmaps, draws, isLeaking: false });
    const { call, drawRound, events, pageMarkup, told } = studio;
    const before = await pageMarkup();
    await drawRound();
    await call('chat:send', { text: 'Mehr Platz am Handy' });
    await until(() => events.findLast(({ type }) => type === 'busy')?.busy === false, 'the chat is free');
    await delay(500);
    assert.match(await pageMarkup(), /gibt-es-nicht/u);
    assert.ok(!events.some(({ text }) => text?.includes('hat nicht geklappt')));
    const { shown, kept } = await told(/^In „Mehr Abstand“ /u);
    assert.deepEqual(
      [shown, kept].map((lines) => lines.map(({ text }) => text)),
      Array(2).fill(['In „Mehr Abstand“ fehlt ein Icon.']),
    );
    await call('state:undo');
    assert.equal(await pageMarkup(), before);
  });

  for (const standing of [null, '<div data-drawing="Voll"></div>'])
    test(`${section}: a direct change that cannot be drawn leaves the page${standing ? ' and the drawings from before' : ''}, its files and its drawings stay beside it`, async (t) => {
      const { renderBitmaps } = heldRecheckOf(section);
      const part = standing ? 'teil' : section;
      const studio = await studioWith(t, {
        section,
        renderBitmaps,
        draws: '<h1>Neu</h1',
        isLeaking: false,
        isDrawing: true,
        isRoundOfAgent: true,
        standing,
        part,
      });
      const { call, events, moveBelowNext, round, pageHtml, pageMarkup, drawings, told } = studio;
      const before = await pageMarkup();
      const unmoved = await pageHtml();
      await moveBelowNext();
      const moved = await pageHtml();
      await until(() => events.findLast(({ steps }) => steps)?.steps.undo, 'the move can be undone');
      await call('chat:send', { text: 'Mehr Platz am Handy' });
      await until(() => events.findLast(({ type }) => type === 'busy')?.busy === false, 'the chat is free');
      await delay(500);
      assert.equal(await pageMarkup(), before);
      assert.equal(events.filter(({ text }) => text?.includes('hat nicht geklappt')).length, 1);
      assert.deepEqual((await told(/^In „|liegt bei/u)).shown, []);
      assert.ok(existsSync(join(round, 'a.html')));
      assert.equal(await drawings(), standing);
      assert.match(await readFile(join(round, `${part}.drawings.html`), 'utf8'), /data-drawing="Leer"/u);

      await call('state:undo');
      assert.equal(await pageHtml(), unmoved, 'one step back is the move, not the refused change');
      assert.equal(await drawings(), standing);
      await call('state:redo');
      assert.equal(await pageHtml(), moved);
      assert.equal(await drawings(), standing);
    });

  test(`${section}: a direct change with an open size finding stands when the agent dies on its repair, and its undo takes it back`, async (t) => {
    const { renderBitmaps } = heldRecheckOf(section);
    const { call, drawRound, events, pageCss, told } = await studioWith(t, {
      section,
      renderBitmaps,
      diesOnRepair: true,
    });
    const failed = () => events.filter(({ type, text }) => type === 'text' && text?.includes('hat nicht geklappt'));
    const before = await pageCss();
    await drawRound();
    await call('chat:send', { text: 'Mehr Platz am Handy' });
    await until(async () => (await pageCss()).includes('91px'), 'the change is taken over');
    await until(() => events.findLast(({ type }) => type === 'busy')?.busy === false, 'the chat is free');
    await delay(500);
    assert.deepEqual(failed(), []);
    assert.equal((await told(/^In „Mehr Abstand“ /u)).kept.length, 1);
    await call('state:undo');
    assert.equal(await pageCss(), before);
  });

  test(`${section}: a direct change Studio cannot take over is said to stand to pick from, once`, async (t) => {
    const { held, renderBitmaps } = heldRecheckOf(section);
    held.release();
    const studio = await studioWith(t, {
      section,
      renderBitmaps,
      isLeaking: false,
      isRoundOfAgent: true,
      isTwice: true,
    });
    const { call, events, pageMarkup, told } = studio;
    const before = await pageMarkup();
    await call('chat:send', { text: 'Mehr Platz am Handy' });
    await until(() => events.findLast(({ type }) => type === 'busy')?.busy === false, 'the chat is free');
    await delay(500);
    assert.equal(await pageMarkup(), before);
    const line = `Die Änderung „Mehr Abstand“ liegt bei „${section}“ zur Auswahl.`;
    const { shown, kept } = await told(/liegt bei/u);
    assert.deepEqual(
      [shown, kept].map((lines) => lines.map(({ text }) => text)),
      Array(2).fill([line]),
    );
  });

  for (const diesOnRepair of [false, true])
    test(`${section}: the answer to a direct change with an open finding shows once, before the line about it${diesOnRepair ? ', also when the agent dies' : ''}`, async (t) => {
      const saidAtLook = [];
      const said = () => events.filter(({ type }) => type === 'text').map(({ text }) => text);
      const { call, events, moveBelowNext, pageCss, pageHtml } = await studioWith(t, {
        section,
        renderBitmaps: async ({ layoutRounds }, cssPath) => {
          const isChange = layoutRounds[0].variants[0].id.startsWith(`${section}-`);
          const isWider = isChange && existsSync(cssPath) && /9[12]px/u.test(readFileSync(cssPath, 'utf8'));
          if (isWider) saidAtLook.push(said().length);

          return { shots: [{ width: 1, height: 1, sections: [], bitmap: Buffer.alloc(4, isWider ? 9 : 200) }] };
        },
        diesOnRepair,
        isDrawing: true,
        isRoundOfAgent: true,
      });
      const before = { css: await pageCss(), html: await pageHtml() };
      await moveBelowNext();
      const moved = await pageHtml();
      const stepsOf = () => events.findLast(({ steps }) => steps)?.steps;
      await until(() => stepsOf()?.undo, 'the move can be undone');
      events.length = 0;
      await call('chat:send', { text: 'Mehr Platz am Handy' });
      await until(() => events.findLast(({ type }) => type === 'busy')?.busy === false, 'the chat is free');
      await delay(500);

      assert.ok(saidAtLook.length);
      assert.ok(!saidAtLook.some(Boolean), 'nothing is said while Studio looks');
      assert.deepEqual(said(), ['Fertig.', 'In „Mehr Abstand“ ändert sich auch die Desktop-Ansicht.']);
      assert.equal(events.filter(({ type }) => type === 'noted').length, 1);
      assert.match(await pageCss(), /9[12]px/u);
      assert.equal(await pageHtml(), moved);
      await until(() => stepsOf()?.undo, 'the work is kept');
      assert.deepEqual(stepsOf(), { undo: true, redo: false });

      await call('state:undo');
      assert.deepEqual({ css: await pageCss(), html: await pageHtml() }, { css: before.css, html: moved });
      await call('state:undo');
      assert.equal(await pageHtml(), before.html);
    });

  for (const isLater of [false, true])
    test(`${section}: the drawings beside a direct change with an open finding stay${isLater ? ', also when a later message was sent' : ''}`, async (t) => {
      const { renderBitmaps } = heldRecheckOf(section);
      const first = Promise.withResolvers();
      let isChecked = false;
      t.after(first.resolve);
      const { call, drawRound, pageCss, drawings } = await studioWith(t, {
        section,
        renderBitmaps: async (state, cssPath) => {
          if (isLater && existsSync(cssPath) && readFileSync(cssPath, 'utf8').includes('91px')) {
            isChecked = true;
            await first.promise;
          }

          return renderBitmaps(state, cssPath);
        },
        diesOnRepair: true,
        isDrawing: true,
      });
      await drawRound();
      await call('chat:send', { text: 'Mehr Platz am Handy' });
      await until(drawings, 'the agent draws');
      if (isLater) {
        await until(() => isChecked, 'the change is checked');
        await call('chat:send', { text: 'Noch etwas' });
        await delay(500);
        first.resolve();
      }
      await until(async () => (await pageCss()).includes('91px'), 'the change is taken over');
      await delay(500);
      assert.ok(await drawings());
    });

  test(`${section}: an undo while the last answer is still checked is refused, so its change cannot land over it`, async (t) => {
    const { held, renderBitmaps } = heldRecheckOf(section);
    t.after(held.release);
    const studio = await studioWith(t, { section, renderBitmaps, isLeaking: false });
    const { call, drawRound, events, moveBelowNext, pageCss, pageHtml } = studio;
    const before = await pageHtml();
    await moveBelowNext();
    const moved = await pageHtml();
    assert.notEqual(moved, before);
    await drawRound();
    await call('chat:send', { text: 'Mehr Platz am Handy' });
    await until(() => held.isRechecked, 'the change is checked');
    await assert.rejects(call('state:undo'), /Rückgängig geht wieder, sobald der Agent fertig ist/u);
    assert.equal(await pageHtml(), moved);

    held.release();
    await until(() => events.some(({ type, busy }) => type === 'busy' && !busy), 'the work is over');
    assert.ok((await pageCss()).includes('92px'));
    await call('state:undo');
    assert.ok(!(await pageCss()).includes('92px'), 'undone once the check is through');
  });

  test(`${section}: a check that never ends is given up, and the product is free again`, async (t) => {
    const { held, renderBitmaps } = heldRecheckOf(section);
    t.after(held.release);
    const limit = heldCheckLimit(t);
    const studio = await studioWith(t, { section, renderBitmaps, isLeaking: false, checkLimitMs: CHECK_LIMIT_MS });
    const { call, drawRound, events, pageCss } = studio;
    await drawRound();
    await call('chat:send', { text: 'Mehr Platz am Handy' });
    await until(() => held.isRechecked, 'the change is checked');
    limit.reach();
    await until(() => events.some(({ type, busy }) => type === 'busy' && !busy), 'the chat is free');
    assert.ok((await pageCss()).includes('92px'), 'taken over as if the check were through');
    assert.equal(events.filter(({ type }) => type === 'error').length, 1);
    await call('state:undo');
    const undone = await pageCss();
    assert.ok(!undone.includes('92px'));

    held.release();
    await delay(500);
    assert.equal(await pageCss(), undone, 'the late check changes nothing');
  });
}
