import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { PNG } from 'pngjs';

const KINDS = ['wish', 'message', 'pick', 'undo', 'redo'];
const PLACED = ['wish', 'pick'];
const DEVICES = ['desktop', 'phone'];
const RECORDED = ['sent', 'stream', 'verdicts'];
const LABEL = '.et-tree-node-label';
const isPosition = (value) => Number.isInteger(value) && value > 0;
const squeezed = (text) => text.replace(/\s+/gu, ' ').trim();

/** A step that Studio offers no way to do right now. */
export class NotPossible extends Error {}

/** The steps of a steps file: a list of `{ do: 'wish' | 'message' | 'pick' | 'undo' | 'redo' }`; positions count from 1. */
export const stepsOf = (text) => {
  const steps = JSON.parse(text);
  if (!Array.isArray(steps) || !steps.length) throw new Error('the steps file is no list of steps');
  steps.forEach((step, index) => {
    const fail = (what) => {
      throw new Error(`step ${index + 1} of the steps file: ${what}`);
    };
    if (!KINDS.includes(step?.do)) fail(`"do" is one of ${KINDS.join(', ')}`);
    if (PLACED.includes(step.do) && !isPosition(step.at)) fail('"at" is a position from 1');
    if (step.do === 'message' && !step.text?.trim()) fail('"text" is missing');
    for (const key of ['section', 'state', 'round'])
      if (step[key] !== undefined && !isPosition(step[key])) fail(`"${key}" is a position from 1`);
    if (step.section && step.state) fail('"section" and "state" exclude each other');
  });

  return steps;
};

const CHUNK_BYTES = 1024 * 1024;

/** The lines of the file `path`, read in pieces: a record can be longer than the longest string. */
const linesOf = function* (path) {
  const file = openSync(path, 'r');
  try {
    const decoder = new StringDecoder('utf8');
    const buffer = Buffer.alloc(CHUNK_BYTES);
    let rest = '';
    for (let size = readSync(file, buffer); size; size = readSync(file, buffer)) {
      const lines = (rest + decoder.write(buffer.subarray(0, size))).split('\n');
      rest = lines.pop();
      yield* lines.filter(Boolean);
    }
    if (rest) yield rest;
  } finally {
    closeSync(file);
  }
};

const entriesOf = (dir, name, { from = 0, keeps = () => true } = {}) => {
  const path = join(dir, `${name}.jsonl`);
  const entries = [];
  let count = 0;
  for (const line of existsSync(path) ? linesOf(path) : []) {
    if (count++ < from) continue;
    const entry = JSON.parse(line);
    if (keeps(entry)) entries.push(entry);
  }

  return { entries, count };
};

const isNoState = ({ event }) => event?.type !== 'start';

/** The output tokens the agents report in the recorded `chunks`; null when none does. */
export const outputTokensOf = (chunks) => {
  const texts = new Map();
  for (const { key, chunk } of chunks) texts.set(key, `${texts.get(key) ?? ''}${chunk}`);
  const counts = [...texts.values()]
    .flatMap((text) => text.split('\n'))
    .filter((line) => /"type":"(?:result|turn\.completed)"/u.test(line))
    .flatMap((line) => {
      try {
        return [JSON.parse(line).usage?.output_tokens];
      } catch {
        return [];
      }
    })
    .filter(Number.isFinite);

  return counts.length ? counts.reduce((sum, count) => sum + count, 0) : null;
};

/** What the recording below `record` holds from now on; the returned function reads it at the end of a step. */
export const recordingFrom = (record) => {
  const read = (from = []) => {
    const [run] = existsSync(record) ? readdirSync(record).sort().slice(-1) : [];

    return RECORDED.map((name, at) =>
      run ? entriesOf(join(record, run), name, { from: from[at], keeps: isNoState }) : { entries: [], count: 0 },
    );
  };
  const before = read().map(({ count }) => count);

  return () => {
    const [sent, stream, verdicts] = read(before).map(({ entries }) => entries);
    const events = verdicts.map(({ event }) => event);

    return {
      outputTokens: outputTokensOf(stream),
      errors: events.filter(({ type }) => type === 'error').map(({ text }) => text),
      refusals: events
        .filter(({ type }) => type === 'round-refused' || type === 'round-render-failed')
        .map(({ variant, lines, text }) => ({ variant, text: lines?.join('\n') ?? text })),
      repairs: sent
        .filter(({ quiet, event, variant, parent }) => (quiet && !event) || (variant && !parent))
        .map(({ variant, message }) => ({ ...(variant && { variant }), text: message })),
    };
  };
};

/** The five kinds of steps in the Studio window `page`; `read` gives the state of the run and `folder` the product folder. */
export const stepActionsOf = ({ page, read, folder }) => {
  const chat = page.locator('et-chat-panel');
  const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
  const button = (name) => page.getByRole('button', { name, exact: true });
  const wayTo = async (name) => {
    for (const role of ['button', 'radio']) {
      const way = chat.getByRole(role, { name, exact: true }).last();
      if ((await way.count()) && (await way.isEnabled())) return { role, way };
    }

    return null;
  };

  const wishes = async () => {
    const offered = [];
    for (const wish of (await read()).start?.openWishes ?? []) if (await wayTo(wish)) offered.push(wish);
    const path = join(await folder(), 'start', 'brief.json');
    const all = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')).wishes ?? []) : [];

    return { offered, met: all.filter(({ met }) => met).map(({ text }) => text) };
  };

  const fit = async () => {
    await button('Einpassen').click({ timeout: 8000 });
    await page.waitForTimeout(800);
  };

  const select = async (row) => {
    const name = row.locator('[title]').first();
    const label = squeezed(await name.getAttribute('title'));
    const isMarked = await row.evaluate((one) => !!one.closest('[aria-selected="true"]'));
    // A click on the marked row of a section opens the section alone.
    if (!isMarked) await name.click({ timeout: 8000 });
    const context = chat.getByText(/^Im Kontext:/u);
    const end = Date.now() + 8000;
    while (!(await context.innerText({ timeout: 8000 })).includes(label)) {
      if (Date.now() > end) throw new NotPossible(`"${label}" is not in the context of the chat`);
      await page.waitForTimeout(200);
    }
  };

  const isComponentOpen = async () =>
    /^Im Kontext: (?:SDK-)?Komponente /u.test((await chat.getByText(/^Im Kontext:/u).allInnerTexts()).join()) ||
    (await canvas().locator('et-design-component-site[data-frame-id^="drawing-"]').count()) > 0;

  const backToPage = async () => {
    for (let press = 0; await isComponentOpen(); press++) {
      if (press === 6) throw new NotPossible('the open component does not close');
      // Escape in a text field does not reach the canvas.
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press('Escape');
      await page.waitForTimeout(800);
    }
  };

  const sectionRow = async (at) => {
    const rows = page.locator(`et-tree[aria-label="Aufbau"] .et-tree-node[aria-level="1"] ${LABEL}`);
    if ((await rows.count()) < at) throw new NotPossible(`no section ${at}, there are ${await rows.count()}`);

    return rows.nth(at - 1);
  };

  const stateRow = async (at) => {
    const nodes = page.locator('et-tree[aria-label="Seiten"] .et-tree-node');
    // A chosen section takes the mark from the row of its page, so the page is read from the context of the chat.
    const context = squeezed(await chat.getByText(/^Im Kontext:/u).innerText({ timeout: 8000 })).slice(
      'Im Kontext: '.length,
    );
    const shown = () =>
      nodes.evaluateAll((all, told) => {
        const levels = all.map((node) => Number(node.getAttribute('aria-level')));
        const names = all.map((node) => node.querySelector('.et-tree-node-label [title]')?.getAttribute('title') ?? '');
        const [from = -1] = levels
          .flatMap((level, index) => (level === 1 && names[index] && told.startsWith(names[index]) ? [index] : []))
          .sort((one, other) => names[other].length - names[one].length);
        const next = levels.findIndex((level, index) => level === 1 && index > from);

        return { from, states: from < 0 ? 0 : (next < 0 ? levels.length : next) - from - 1 };
      }, context);
    const { from, states } = await shown();
    if (from < 0) throw new NotPossible(`no page row for "${context}"`);
    if (!states && (await nodes.nth(from).getAttribute('aria-expanded')) === 'false') {
      await nodes.nth(from).locator('.et-tree-node-chevron').first().click({ timeout: 8000 });
      await page.waitForTimeout(500);
    }
    const open = await shown();
    if (open.states < at) throw new NotPossible(`no state ${at}, the page has ${open.states}`);

    return nodes
      .nth(open.from + at)
      .locator(LABEL)
      .first();
  };

  const wish = async ({ at }) => {
    const { offered } = await wishes();
    const name = offered[at - 1];
    if (!name) throw new NotPossible(`no offered wish ${at}, there are ${offered.length}`);
    const { role, way } = await wayTo(name);
    await way.click({ timeout: 8000 });
    if (role === 'radio') await button('Antworten').last().click({ timeout: 8000 });

    return name;
  };

  const message = async ({ text, section, state }) => {
    if (section || state) await backToPage();
    if (section) await select(await sectionRow(section));
    if (state) await select(await stateRow(state));
    const input = chat.locator('textarea').last();
    const context = await chat.getByText(/^Im Kontext:/u).allInnerTexts();
    await input.fill(text);
    await input.press('Enter');

    return [text, ...context].join(' | ');
  };

  const pick = async ({ at, round = 1 }) => {
    const chips = await page
      .locator('[data-chip]:not(:has([aria-disabled]))')
      .evaluateAll((all) => all.map((chip) => chip.dataset.chip));
    const rounds = new Map();
    for (const chip of chips) {
      const [, id, variant] = /^((?:.*:)?r\d+):([^:]+)/u.exec(chip) ?? [];
      if (!id) continue;
      if (!rounds.has(id)) rounds.set(id, new Map());
      if (!rounds.get(id).has(variant)) rounds.get(id).set(variant, chip);
    }
    const variants = [...([...rounds.values()][round - 1]?.values() ?? [])];
    const chip = variants[at - 1];
    if (!chip) throw new NotPossible(`no variant ${at} in round ${round}, open are ${rounds.size} rounds`);
    await fit();
    await page.locator(`[data-chip=${JSON.stringify(chip)}] [role="button"]`).click({ timeout: 8000 });
    await page.getByRole('button', { name: /^(?:Übernehmen|Einfügen)$/u }).click({ timeout: 8000 });

    return chip;
  };

  const history = (name, other) => async () => {
    const [step, back] = [name, other].map((one) =>
      page.locator('[data-canvas-header]').getByRole('button', { name: one, exact: true }),
    );
    if (!(await step.isEnabled())) throw new NotPossible(`"${name}" is disabled`);
    await step.click({ timeout: 8000 });
    // The other button may be free from the step before: both are disabled only from the next paint on.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const end = Date.now() + 60_000;
    while (!(await back.isEnabled())) {
      if (Date.now() > end) throw new NotPossible(`"${name}" did not end`);
      await page.waitForTimeout(200);
    }

    return name;
  };

  /** What stands on the canvas: its drawings, the notes on them, and one picture per device with them side by side. */
  const drawings = async (prefix) => {
    const size = page.viewportSize() ?? { width: 1440, height: 900 };
    await page.setViewportSize({ width: 3000, height: 3600 });
    try {
      await page.waitForTimeout(800);
      await fit();
      const boxes = canvas().locator('[data-frame-box]');
      const end = Date.now() + 20_000;
      const waiting = () =>
        boxes.evaluateAll((all) => all.filter((box) => !box.querySelector('[data-ready], [data-design-error]')).length);
      while ((await waiting()) && Date.now() < end) await page.waitForTimeout(300);
      const frames = await boxes.evaluateAll((all) =>
        all.map((box) => ({ id: box.dataset.frameBox, box: box.getBoundingClientRect().toJSON() })),
      );
      const notes = await canvas()
        .locator('[data-design-error]')
        .evaluateAll((all) =>
          all.map((note) => ({
            drawing: note.dataset.designError || note.closest('[data-frame-box]')?.dataset.frameBox,
            text: note.textContent,
          })),
        );
      const offset = await page.locator('iframe').first().boundingBox();
      const window = PNG.sync.read(await page.screenshot());
      const shots = {};
      for (const device of DEVICES) {
        const parts = frames
          .filter(({ id }) => id.endsWith(`:${device}`))
          .map(({ box }) => {
            const x = Math.max(0, Math.floor(box.x + offset.x));
            const y = Math.max(0, Math.floor(box.y + offset.y));

            return {
              x,
              y,
              width: Math.min(Math.ceil(box.width), window.width - x),
              height: Math.min(Math.ceil(box.height), window.height - y),
            };
          })
          .filter(({ width, height }) => width > 0 && height > 0);
        if (!parts.length) continue;
        const sheet = new PNG({
          width: parts.reduce((sum, { width }) => sum + width + 16, 0),
          height: Math.max(...parts.map(({ height }) => height)),
        });
        let left = 0;
        for (const { x, y, width, height } of parts) {
          PNG.bitblt(window, sheet, x, y, width, height, left, 0);
          left += width + 16;
        }
        shots[device] = `${prefix}-${device}.png`;
        await writeFile(shots[device], PNG.sync.write(sheet));
      }

      return { drawings: frames.map(({ id }) => id), notes, shots };
    } finally {
      await page.setViewportSize(size);
    }
  };

  return {
    wishes,
    drawings,
    act: {
      wish,
      message,
      pick,
      undo: history('Rückgängig', 'Wiederholen'),
      redo: history('Wiederholen', 'Rückgängig'),
    },
  };
};

const listOf = (title, lines) => (lines.length ? [`- ${title}:`, ...lines.map((line) => `  - ${squeezed(line)}`)] : []);

/** The recorded further steps as part of the summary. */
export const stepsSummaryOf = (records) =>
  records.flatMap((one, index) => [
    `## Step ${index + 1}: ${one.step.do}${one.notPossible ? ' (not possible)' : ''}`,
    '',
    `- ${one.notPossible ?? one.done ?? 'failed'}`,
    `- ${one.seconds} s, output tokens: ${one.outputTokens ?? 'not reported'}`,
    `- offered wishes: ${one.wishesBefore.offered.join('; ') || 'none'} -> ${one.wishesAfter.offered.join('; ') || 'none'}`,
    `- met wishes: ${one.wishesBefore.met.join('; ') || 'none'} -> ${one.wishesAfter.met.join('; ') || 'none'}`,
    ...listOf(
      'questions',
      one.questions.map(({ text, answer }) => `${text} -> ${answer ?? 'not answered'}`),
    ),
    ...listOf('errors', one.errors),
    ...listOf(
      'refusals',
      one.refusals.map(({ variant, text }) => `${variant}: ${text}`),
    ),
    ...listOf(
      'repair turns',
      one.repairs.map(({ variant, text }) => `${variant ? `${variant}: ` : ''}${text}`),
    ),
    ...listOf(
      `notes on ${one.drawings.length} drawings`,
      one.notes.map(({ drawing, text }) => `${drawing}: ${text}`),
    ),
    ...listOf('shots', Object.values(one.shots)),
    '',
  ]);
