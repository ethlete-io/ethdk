#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { appendFile, chmod, cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const { values: args } = parseArgs({
  options: {
    brief: { type: 'string' },
    project: { type: 'string' },
    out: { type: 'string' },
    agent: { type: 'string', default: 'fake' },
    'turn-timeout-min': { type: 'string', default: '15' },
    record: { type: 'string' },
    pages: { type: 'string' },
    steps: { type: 'string' },
    'flash-log': { type: 'string' },
  },
});

if (!args.brief || !args.out || !['fake', 'claude', 'codex'].includes(args.agent)) {
  console.error(
    'Usage: real-run.mjs --brief <file> [--project <dir>] --out <dir> [--agent fake|claude|codex] [--turn-timeout-min 15] [--record <dir>] [--pages <n>] [--steps <file.json>] [--flash-log <file>]',
  );
  process.exit(2);
}

if (args.agent === 'fake') await import('../electron/fixtures/agent-free-path.mjs');
const { chromium } = await import('playwright');
const { stopApp } = await import('../electron/fixtures/stop-app.mjs');
const { dragIntoView } = await import('../electron/fixtures/drag-into-view.mjs');
const { NotPossible, recordingFrom, stepActionsOf, stepsOf, stepsSummaryOf } = await import('./real-run-steps.mjs');

const human = process.env.RUN_ANSWERS ? JSON.parse(await readFile(process.env.RUN_ANSWERS, 'utf8')) : {};
const pictureDir = process.env.RUN_PICTURES;
const headless = fileURLToPath(new URL('../electron/headless.mjs', import.meta.url));
const fakeAgent = fileURLToPath(new URL('./fake-agent.mjs', import.meta.url));
const out = resolve(args.out);
const furtherSteps = args.steps ? stepsOf(await readFile(resolve(args.steps), 'utf8')) : [];
const furtherPages = Number(args.pages ?? (furtherSteps.length ? 0 : 1));
const turnTimeoutMs = Number(args['turn-timeout-min']) * 60_000;
const record = resolve(args.record ?? join(homedir(), '.cache', 'studio-runs', `${basename(out)}-${Date.now()}`));
const work = join(homedir(), '.cache', 'studio-run-work', `${basename(out)}-${Date.now()}`);
const project = join(work, 'project');

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const freePort = () =>
  new Promise((done, fail) => {
    const server = createServer();
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });

const steps = [];
const furtherRecords = [];
const ipcCases = new Set();
const clock = (ms) => `${(ms / 1000).toFixed(1)}s`;
let stopReason = null;
let app = null;
let sampler = null;
let browser = null;
let flashes = null;

const stop = (reason) => {
  stopReason ??= reason;
};

const SET_KEYS = {
  logo: ['logoRounds', 'logos'],
  farben: ['colorRounds', 'palettes'],
  schrift: ['typographyRounds', 'pairings'],
  abstaende: ['spacingRounds', 'scales'],
  icons: ['iconRounds', 'sets'],
  startseite: ['layoutRounds', 'variants'],
};

const pickOf = (items) => items.find((item) => item.recommended) ?? items[0];

const answersOf = (set) => {
  const answers = {};
  const labels = [];
  for (const question of set.questions) {
    const said = question.options.filter(({ label }) => human.labels?.includes(label)).map(({ id }) => id);
    const chosen = !question.options.length
      ? [human.open ?? '']
      : set.picturesFor
        ? [pictureDir ? 'add' : 'skip']
        : said.length
          ? question.choice === 'single'
            ? said.slice(0, 1)
            : said
          : question.recommended.length
            ? question.choice === 'single'
              ? question.recommended.slice(0, 1)
              : question.recommended
            : question.options.slice(0, 1).map(({ id }) => id);
    answers[question.id] = chosen;
    labels.push(
      `${question.text} ${chosen.map((id) => question.options.find((option) => option.id === id)?.label ?? id).join(', ')}`,
    );
  }

  return { answers, text: `Antworten übernommen. ${labels.join(' ')}` };
};

const nextActionOf = (state, questions, answered) => {
  if (questions?.questions.length && !answered.has(JSON.stringify(questions))) {
    const { answers, text } = answersOf(questions);

    return {
      name: `Fragen (${questions.step})`,
      mark: JSON.stringify(questions),
      ui: { kind: 'answer', questions, answers },
      request: { answers, text },
    };
  }
  if (!state) return null;
  for (const round of state.sectionRounds ?? []) {
    const alternative = pickOf(round.alternatives);
    const after = round.after === true;

    return {
      name: `Abschnitt ${round.section} Runde ${round.number}`,
      channel: 'option:adopt',
      ipcReason: 'section pick needs a canvas pointer hit inside the frame',
      request: {
        step: 'startseite',
        round: round.number,
        id: alternative.id,
        section: round.section,
        ...(after ? { after } : {}),
        text: `${round.section} „${alternative.name}“ übernommen.`,
      },
    };
  }
  for (const [step, keys] of Object.entries(SET_KEYS)) {
    const newest = (state[keys[0]] ?? []).at(-1);
    if (!newest || newest.number <= (state.adoptedUpTo?.[step] ?? 0)) continue;
    const alternative = pickOf(newest[keys[1]]);

    return {
      name: `${step} Runde ${newest.number}`,
      ui: { kind: 'adopt', step, round: newest.number, id: alternative.id },
      request: {
        step,
        round: newest.number,
        id: alternative.id,
        text: `„${alternative.name ?? alternative.id}“ übernommen.`,
      },
    };
  }

  return null;
};

class UiError extends Error {}

const clickOrFail = async (locator, what) => {
  try {
    await locator.click({ timeout: 8000 });
  } catch (error) {
    throw new UiError(`${what} (${error.message.split('\n')[0]})`);
  }
};

/** Clicks the first shown answer button of the last question, the chosen answer before the others; false when the question has fields to choose in. */
const answerByButton = async (page, { questions, answers }) => {
  const panel = page.locator('et-chat-panel');
  const [question] = questions.questions;
  if (!question.options.length) return false;
  const card = panel
    .locator('div')
    .filter({ has: page.getByText(question.text, { exact: true }) })
    .filter({ has: page.getByRole('button') })
    .last();
  await card.waitFor({ timeout: 8000 }).catch(() => {
    throw new UiError(`question "${question.text}" in et-chat-panel`);
  });
  if (await card.locator('[role="radio"], [role="checkbox"], input').count()) return false;
  const chosen = answers[question.id];
  const options = question.options.toSorted((a, b) => chosen.includes(b.id) - chosen.includes(a.id));
  for (const { label } of options) {
    const button = card.getByRole('button', { name: label, exact: true });
    if (!(await button.count())) continue;
    await clickOrFail(button, `button "${label}" under "${question.text}"`);

    return true;
  }
  throw new UiError(`no button for an answer of "${question.text}"`);
};

const attachPictures = async (page) => {
  const files = (await readdir(pictureDir)).toSorted().map((name) => join(resolve(pictureDir), name));
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.id = 'run-pictures';
    input.style.display = 'none';
    document.body.append(input);
  });
  const cdp = await page.context().newCDPSession(page);
  const { root } = await cdp.send('DOM.getDocument');
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#run-pictures' });
  await cdp.send('DOM.setFileInputFiles', { nodeId, files });
  const paths = await page.evaluate(() => {
    const input = document.querySelector('#run-pictures');
    const data = new DataTransfer();
    for (const file of input.files) data.items.add(file);
    const paths = [...data.files].filter((file) => window.studioV3.picturePath(file)).length;
    document
      .querySelector('et-chat-panel')
      .dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
    input.remove();

    return paths;
  });
  console.log(`pictures dropped: ${files.length}, with a path: ${paths}`);
};

const answerByClick = async (page, { questions, answers }) => {
  if (questions.picturesFor) {
    const panel = page.locator('et-chat-panel');
    if (pictureDir) {
      await attachPictures(page);
      await page.screenshot({ path: join(out, 'pictures-attached.png') });
      const go = panel.getByRole('button', { name: 'Mit Bildern weiter' }).last();
      await go.waitFor({ timeout: 60_000 });
      await sleep(3000);
      await clickOrFail(go, 'button "Mit Bildern weiter"');
    } else await clickOrFail(panel.getByRole('button', { name: 'Ohne Bilder weiter' }).last(), 'skip pictures');

    return;
  }
  const open = questions.questions.filter((question) => !question.options.length);
  if (open.length && human.open) {
    const panel = page.locator('et-chat-panel');
    for (const question of open) {
      const block = panel
        .locator('div.flex-col.gap-1')
        .filter({ has: page.getByText(question.text, { exact: true }) })
        .last();
      await block.locator('textarea, input').first().fill(human.open);
    }
    if (open.length === questions.questions.length) {
      await clickOrFail(
        panel.getByRole('button', { name: /^(?:Antworten|Überspringen)$/u }).last(),
        'button "Antworten"',
      );

      return;
    }
  }
  if (await answerByButton(page, { questions, answers })) return;
  const panel = page.locator('et-chat-panel');
  for (const question of questions.questions.filter(({ options }) => options.length)) {
    for (const id of answers[question.id]) {
      const label = question.options.find((option) => option.id === id).label;
      if (question.choice === 'single') {
        const group = panel.getByRole('radiogroup', { name: question.text }).last();
        await clickOrFail(
          group.getByRole('radio', { name: label }).first(),
          `radio "${label}" in group "${question.text}"`,
        );
      } else {
        const block = panel
          .locator('div.flex-col.gap-1')
          .filter({ has: page.getByText(question.text, { exact: true }) })
          .last();
        await clickOrFail(
          block.getByRole('checkbox', { name: label }).first(),
          `checkbox "${label}" under "${question.text}"`,
        );
      }
    }
  }
  await clickOrFail(
    panel.getByRole('button', { name: /^(?:Antworten|Überspringen)$/u }).last(),
    'button "Antworten" in et-chat-panel',
  );
};

let firstPagesChecked = false;
const checkFirstPages = async (page, round) => {
  const state = await page.evaluate(() => window.__run.start);
  const variants = state.layoutRounds.at(-1).variants;
  console.log(
    `first pages: ${variants.length} variants: ${variants.map(({ id, name }) => `${id} ${name}`).join('; ')}`,
  );
  for (const { id } of variants) {
    const chipId = await page.evaluate(
      ([number, optionId]) =>
        [...document.querySelectorAll('[data-chip]')]
          .map((element) => element.getAttribute('data-chip'))
          .find((chip) => {
            const parts = chip.split(':');
            const at = parts.indexOf(`r${number}`);

            return at >= 0 && parts[at + 1] === encodeURIComponent(optionId);
          }) ?? null,
      [round, id],
    );
    if (!chipId) {
      console.log(`first page ${id}: NO CHIP`);
      continue;
    }
    const chip = page.locator(`[data-chip="${chipId}"] [role="button"]`).first();
    await dragIntoView(page, () => chip.boundingBox());
    await chip.click({ timeout: 8000 }).catch((error) => console.log(error.message.split('\n')[0]));
    const adopt = page.getByRole('button', { name: 'Übernehmen', exact: true });
    await sleep(800);
    console.log(
      `first page ${id}: Übernehmen ${(await adopt.isVisible()) && (await adopt.isEnabled()) ? 'offered' : 'NOT offered'}`,
    );
    await page.keyboard.press('Escape');
    await sleep(500);
  }
};

const adoptByClick = async (page, { round, id }) => {
  const chipId = await page.evaluate(
    ([number, optionId]) => {
      const segments = [`r${number}`, encodeURIComponent(optionId)];
      const chips = [...document.querySelectorAll('[data-chip]')].map((element) => element.getAttribute('data-chip'));

      return (
        chips.find((chip) => {
          const parts = chip.split(':');
          const at = parts.indexOf(segments[0]);

          return at >= 0 && parts[at + 1] === segments[1];
        }) ?? null
      );
    },
    [round, id],
  );
  if (!chipId) throw new UiError(`[data-chip] for round ${round} option ${id}`);
  const chip = page.locator(`[data-chip="${chipId}"] [role="button"]`).first();
  await dragIntoView(page, () => chip.boundingBox());
  await clickOrFail(chip, `[data-chip="${chipId}"] [role=button]`);
  await clickOrFail(
    page.getByRole('button', { name: 'Übernehmen', exact: true }),
    'button "Übernehmen" on the canvas toolbar',
  );
};

const isFurtherPage = (state) => Boolean(state?.pageId) && state.pageId !== 'start';

const furtherPageAction = (state) => {
  const newest = state.layoutRounds?.at(-1);
  if (!newest || state.pages?.find((entry) => entry.id === state.pageId)?.page) return null;
  const alternative = pickOf(newest.variants);

  return {
    name: `Seite ${state.pageId} Runde ${newest.number}`,
    ui: { kind: 'adopt', step: 'startseite', round: newest.number, id: alternative.id },
  };
};

const isFinished = (state) => {
  if (isFurtherPage(state)) {
    return (
      Boolean(state.pages?.find((entry) => entry.id === state.pageId)?.page) && !(state.sectionRounds ?? []).length
    );
  }
  const newest = state?.layoutRounds?.at(-1);

  return (
    Boolean(newest) && (state.adoptedUpTo?.startseite ?? 0) >= newest.number && !(state.sectionRounds ?? []).length
  );
};

const shoot = async (page, prefix) => {
  const paths = [];
  try {
    const window = `${prefix}-window.png`;
    await page.screenshot({ path: window });
    paths.push(window);
    const canvas = page.frames().find((frame) => frame.url().includes('canvas.html'));
    if (!canvas) return paths;
    await page.setViewportSize({ width: 3000, height: 2200 });
    await sleep(800);
    await page
      .locator('button[aria-label*="Einpassen"], button:has(i[etIcon*="fit"])')
      .first()
      .click({ timeout: 3000 })
      .catch(() => undefined);
    await sleep(1000);
    const boxes = await canvas.evaluate(() =>
      [...document.querySelectorAll('[data-frame-box]')].map((element) => [
        element.getAttribute('data-frame-box'),
        element.getBoundingClientRect().toJSON(),
      ]),
    );
    const offset = await page.locator('iframe').first().boundingBox();
    const groups = {};
    for (const [id, rect] of boxes.filter(([, box]) => box.width > 0 && box.height > 0))
      (groups[id.split(':').slice(0, -1).join(':') || id] ??= []).push(rect);
    for (const [key, rects] of Object.entries(groups)) {
      const x = Math.max(0, Math.min(...rects.map((rect) => rect.x)) + offset.x - 4);
      const y = Math.max(0, Math.min(...rects.map((rect) => rect.y)) + offset.y - 4);
      const width = Math.max(...rects.map((rect) => rect.x + rect.width)) + offset.x - x + 4;
      const height = Math.max(...rects.map((rect) => rect.y + rect.height)) + offset.y - y + 4;
      const path = `${prefix}-${key.replace(/[^a-z0-9]+/giu, '-')}.png`;
      const clip = { x, y, width: Math.min(width, 3000 - x), height: Math.min(height, 2200 - y) };
      if (clip.width > 0 && clip.height > 0) {
        await page.screenshot({ path, clip });
        paths.push(path);
      }
    }
  } catch (error) {
    paths.push(`shot failed: ${error.message.split('\n')[0]}`);
  } finally {
    await page.setViewportSize({ width: 1440, height: 900 }).catch(() => undefined);
  }

  return paths;
};

const summaryOf = (recordDir) =>
  [
    '# Real run summary',
    '',
    `- stop reason: ${stopReason}`,
    `- agent: ${args.agent}`,
    `- recorder dir: ${recordDir}`,
    `- output dir: ${out}`,
    `- via IPC (not clickable): ${[...ipcCases].join('; ') || 'none'}`,
    '',
    '| # | step | duration | shots |',
    '| - | ---- | -------- | ----- |',
    ...steps.map((step, index) => `| ${index + 1} | ${step.name} | ${clock(step.ms)} | ${step.shots.join('<br>')} |`),
    '',
    ...stepsSummaryOf(furtherRecords),
  ].join('\n');

try {
  await mkdir(out, { recursive: true });
  await mkdir(project, { recursive: true });
  if (args.project) await cp(resolve(args.project), project, { recursive: true });
  const brief = (await readFile(resolve(args.brief), 'utf8')).trim();
  const bin = join(work, 'bin');
  const cdp = await freePort();
  const port = await freePort();
  const env = {
    ...process.env,
    XDG_CONFIG_HOME: join(work, 'config'),
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_PORT: String(port),
    STUDIO_V3_RECORD: record,
  };
  delete env.WAYLAND_DISPLAY;
  if (args.agent === 'fake') {
    await mkdir(bin, { recursive: true });
    await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
    await chmod(join(bin, 'claude'), 0o755);
    env.PATH = `${bin}:${dirname(process.execPath)}:${process.env.PATH}`;
    env.FAKE_AGENT_PROJECT = project;
    env.CLAUDE_CONFIG_DIR = join(work, 'claude-config');
    env.CODEX_HOME = join(work, 'codex-config');
  }
  app = spawn('node', [headless, `--remote-debugging-port=${cdp}`], { env, stdio: 'ignore', detached: true });
  const waitFor = async (check, what, ms = 90_000) => {
    const end = Date.now() + ms;
    for (;;) {
      const value = await (async () => check())().catch(() => null);
      if (value) return value;
      if (Date.now() > end) throw new Error(`timed out: ${what}`);
      await sleep(300);
    }
  };
  browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdp}`), 'CDP');
  const page = await waitFor(
    async () =>
      browser
        .contexts()
        .flatMap((context) => context.pages())
        .find((candidate) => candidate.url().startsWith('http')),
    'Studio window',
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  if (args['flash-log']) {
    const { recordFlashes } = await import('./flash-recorder.mjs');
    flashes = await recordFlashes({ page, project, file: resolve(args['flash-log']) });
  }
  await page.evaluate(() => {
    window.__run = { start: null, questions: null, errors: [], busy: false, ended: 0, key: null, product: null };
    window.studioV3.onEvent((event) => {
      const run = window.__run;
      if (event.type === 'start') run.start = event;
      if (event.type === 'questions') run.questions = event.set;
      if (event.type === 'error') run.errors.push(event.text);
      if (event.type === 'product') run.product = event.productId;
      if (event.type === 'busy') {
        run.busy = event.busy;
        run.key ??= event.key;
        if (!event.busy) run.ended++;
      }
    });
  });
  await mkdir(join(out, 'pics'), { recursive: true });
  const begun = Date.now();
  let sampling = false;
  sampler = setInterval(async () => {
    if (sampling) return;
    sampling = true;
    try {
      const at = Math.round((Date.now() - begun) / 1000);
      await page.screenshot({
        path: join(out, 'pics', `${String(at).padStart(5, '0')}.jpg`),
        type: 'jpeg',
        quality: 45,
        caret: 'initial',
      });
      const canvas = page.frames().find((frame) => frame.url().includes('canvas.html'));
      const notes = canvas ? await canvas.locator('[data-design-error]').allInnerTexts() : [];
      const alerts = await page.locator('[role="alert"]').allInnerTexts();
      const run = await page.evaluate(() => ({ busy: window.__run.busy, errors: window.__run.errors }));
      await appendFile(join(out, 'watch.log'), `${JSON.stringify({ at, ...run, notes, alerts })}\n`);
    } catch {
      // the window is gone or resizing
    } finally {
      sampling = false;
    }
  }, 5000);
  if (args.agent === 'codex') await page.evaluate(() => window.studioV3.setAgentSettings({ cli: 'codex' }));
  const read = () => page.evaluate(() => window.__run);

  const turnEnd = async (endedBefore, what, { stopsAtError = true } = {}) => {
    const begin = Date.now();
    for (;;) {
      const run = await read();
      if (stopsAtError && run.errors.length) {
        stop(`${/ungültig|abgelehnt|refus/iu.test(run.errors[0]) ? 'refusal' : 'error line'}: ${run.errors[0]}`);

        return Date.now() - begin;
      }
      if (!run.busy && run.ended > endedBefore) {
        await sleep(2500);
        const again = await read();
        if (!again.busy && !(stopsAtError && again.errors.length)) return Date.now() - begin;
      }
      if (!stopsAtError && run.errors.length && !run.busy && Date.now() - begin > 15_000) return Date.now() - begin;
      if (Date.now() - begin > turnTimeoutMs) {
        stop(`timeout: ${what} over ${args['turn-timeout-min']} min`);

        return Date.now() - begin;
      }
      await sleep(400);
    }
  };

  let index = 0;
  const finishStep = async (name, ms) => {
    index++;
    const shots = await shoot(
      page,
      join(out, `${String(index).padStart(2, '0')}-${name.replace(/[^a-z0-9]+/giu, '-')}`),
    );
    steps.push({ name, ms, shots });
    console.log(`step ${index}: ${name} ${clock(ms)}`);
  };

  const newProduct = page.getByRole('button', { name: 'Neues Produkt' });
  await waitFor(() => newProduct.isVisible(), 'Studio is ready');
  await newProduct.click();
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await waitFor(async () => (await read()).key, 'chat key');
  let ended = 0;
  let ms = await turnEnd(ended, 'kickoff');
  await finishStep('Start', ms);

  if (!stopReason) {
    ended = (await read()).ended;
    const input = page.locator('et-chat-panel textarea').last();
    await input.fill(brief);
    await input.press('Enter');
    ms = await turnEnd(ended, 'brief');
    await finishStep('Brief', ms);
  }

  const answered = new Set();
  const productFolder = async () => {
    const { product, start } = await read();

    return join(project, '.ethlete', 'design', product ?? start?.productId ?? '');
  };

  /** Answers the questions a further step brought, each as recommended, until the agent asks no more; not the one for the next page. */
  const answerQuestions = async (record) => {
    while (!stopReason) {
      const { questions, ended: before } = await read();
      const mark = JSON.stringify(questions);
      if (!questions?.questions.length || answered.has(mark)) return;
      answered.add(mark);
      if (questions.questions.some(({ id }) => id === 'next-page')) {
        record.questions.push(...questions.questions.map(({ text }) => ({ text, answer: null })));

        return;
      }
      const { answers } = answersOf(questions);
      for (const { id, text, options } of questions.questions)
        record.questions.push({
          text,
          answer: answers[id].map((one) => options.find((option) => option.id === one)?.label).join(', '),
        });
      await answerByClick(page, { questions, answers });
      await turnEnd(before, `answer of step ${furtherRecords.length + 1}`, { stopsAtError: false });
    }
  };

  const runFurtherSteps = async () => {
    const studio = stepActionsOf({ page, read, folder: productFolder });
    answered.add(JSON.stringify((await read()).questions));
    for (const [at, step] of furtherSteps.entries()) {
      const name = `Schritt ${at + 1} ${step.do}`;
      const recorded = recordingFrom(record);
      const own = { step, questions: [], wishesBefore: await studio.wishes() };
      const begin = Date.now();
      let failure = null;
      await page.evaluate(() => (window.__run.errors = []));
      const before = (await read()).ended;
      try {
        own.done = await studio.act[step.do](step);
        if (!['undo', 'redo'].includes(step.do)) {
          await turnEnd(before, name, { stopsAtError: false });
          await answerQuestions(own);
        }
      } catch (error) {
        failure = error;
        if (error instanceof NotPossible) own.notPossible = error.message;
      }
      const seconds = Math.round((Date.now() - begin) / 100) / 10;
      index++;
      const shown = await studio.drawings(join(out, `${String(index).padStart(2, '0')}-step-${at + 1}-${step.do}`));
      const { errors, ...rest } = recorded();
      const all = [...new Set([...errors, ...(await read()).errors])];
      const refusal = await page.locator('et-canvas [role="alert"]').allInnerTexts();
      furtherRecords.push({
        ...own,
        seconds,
        ...rest,
        errors: [...all, ...refusal, ...(failure && !own.notPossible ? [failure.message.split('\n')[0]] : [])],
        wishesAfter: await studio.wishes(),
        ...shown,
      });
      steps.push({ name, ms: seconds * 1000, shots: Object.values(shown.shots) });
      await writeFile(join(out, 'steps.json'), `${JSON.stringify(furtherRecords, null, 2)}\n`);
      console.log(`step ${index}: ${name} ${seconds}s${own.notPossible ? ` not possible: ${own.notPossible}` : ''}`);
      if (failure && !(own.notPossible && step.optional))
        throw new UiError(`${name}: ${failure.message.split('\n')[0]}`);
      if (stopReason) return;
    }
  };

  let pagesBuilt = 0;
  while (!stopReason) {
    const run = await read();
    if (isFinished(run.start)) {
      const open = run.start.openWishes ?? [];
      if (pagesBuilt >= furtherPages || !open.length) {
        await runFurtherSteps();
        stop('fertig');
        break;
      }
      const asked = run.questions?.questions.find((question) => question.id === 'next-page');
      if (!asked) throw new UiError(`no question for the next wish, "${open[0]}" is open`);
      answered.add(JSON.stringify(run.questions));
      ended = run.ended;
      await answerByClick(page, {
        questions: run.questions,
        answers: { [asked.id]: [`wish:${open[0]}`] },
      });
      pagesBuilt++;
      const started = await waitFor(
        async () => {
          const now = await read();

          return now.busy || now.ended > ended;
        },
        'turn start',
        15_000,
      ).catch(() => false);
      if (!started) throw new UiError(`next page "${open[0]}" answered, no turn started`);
      ms = await turnEnd(ended, `Seite ${open[0]}`);
      await finishStep(`Seite ${open[0]} bauen`, ms);
      continue;
    }
    const action =
      (isFurtherPage(run.start) && furtherPageAction(run.start)) || nextActionOf(run.start, run.questions, answered);
    if (!action) {
      console.log(
        JSON.stringify({
          rounds: Object.fromEntries(Object.values(SET_KEYS).map(([k]) => [k, run.start?.[k]?.length])),
          up: run.start?.adoptedUpTo,
          errors: run.start?.errors,
        }),
      );
      stop(`stuck: no open option at step ${run.start?.step ?? 'none'}`);
      break;
    }
    if (action.mark) answered.add(action.mark);
    ended = run.ended;
    if (action.ui) {
      if (action.ui.kind === 'answer') await answerByClick(page, action.ui);
      else {
        if (action.ui.step === 'startseite' && !firstPagesChecked) {
          firstPagesChecked = true;
          await checkFirstPages(page, action.ui.round);
        }
        await adoptByClick(page, action.ui);
      }
      const started = await waitFor(
        async () => {
          const now = await read();

          return now.busy || now.ended > ended;
        },
        'turn start',
        15_000,
      ).catch(() => false);
      if (!started) {
        throw new UiError(
          action.ui.kind === 'answer'
            ? 'question answered, no turn started'
            : 'button "Übernehmen" clicked, no turn started',
        );
      }
    } else {
      ipcCases.add(`${action.name}: ${action.ipcReason}`);
      await page.evaluate(
        ([channel, request, key, productId]) => {
          const api = window.studioV3;
          const full = { key, productId, ...request };

          return channel === 'chat:answer' ? api.answer(full) : api.adopt(full);
        },
        [action.channel, action.request, run.key, run.product ?? run.start?.productId ?? null],
      );
    }
    ms = await turnEnd(ended, action.name);
    await finishStep(action.name, ms);
  }
} catch (error) {
  stop(error instanceof UiError ? `ui: ${error.message}` : `script error: ${error.message}`);
} finally {
  clearInterval(sampler);
  await flashes?.stop().catch((error) => console.error(error.message));
  await browser?.close().catch(() => undefined);
  if (app) await stopApp(app).catch((error) => console.error(error.message));
  const runDirs = await readdir(record).catch(() => []);
  await writeFile(join(out, 'summary.md'), summaryOf(runDirs.length ? join(record, runDirs[0]) : record));
  await rm(work, { recursive: true, force: true });
  console.log(`stop: ${stopReason}`);
}
process.exit(stopReason === 'fertig' ? 0 : 1);
