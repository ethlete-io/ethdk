import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { CASES, pageTurnOf, studioOf } from './fixtures/further-studio.mjs';
import { leftoverRoundCase, PRODUCTS } from './fixtures/leftover-round.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const shotDir = process.env['STUDIO_V3_ASK_SHOTS'];
const HINT = 'Für den nächsten Schritt, freiwillig';
const NAMES = 'Give names to the building blocks of one web page';
const WISH = 'Zeichne die Startseite.';
const HELD = 'Mach die Schrift größer.';
const SIZE = { width: 1440, height: 900 };

const [club, warehouse] = PRODUCTS;
const [floor, joinery] = CASES;

const ASKED = {
  [club.id]: [
    ['Wer trägt die Ergebnisse ein?', 'Die Trainer nach jedem Spiel', 'Eine Person für den ganzen Verein'],
    ['Woher kommen die Termine?', 'Aus dem Kalender der Halle', 'Sie werden von Hand gepflegt'],
  ],
  [warehouse.id]: [
    ['Wie wird eine Lieferung bestätigt?', 'Mit einem Scan an der Rampe', 'Mit einer Unterschrift'],
    ['Wer sieht den Bestand?', 'Nur die Leitung', 'Alle in der Schicht'],
  ],
  [floor.id]: [
    ['Wer ändert den Dienstplan?', 'Die Schichtleitung', 'Jede Person für sich'],
    ['Wie weit reicht der Plan voraus?', 'Eine Woche', 'Einen Monat'],
  ],
  [joinery.id]: [
    ['Wie fragt man ein Möbel an?', 'Mit einem kurzen Formular', 'Am Telefon'],
    ['Zeigt ihr Preise?', 'Ja, ab einem Betrag', 'Nein, nur auf Anfrage'],
  ],
};

const questionsOf = (id) => ({
  'start/questions.json': JSON.stringify({
    step: 'startseite',
    whileDrawing: true,
    questions: ASKED[id].map(([text, ...labels], at) => ({
      id: `danach-${at}`,
      text,
      choice: 'single',
      options: labels.map((label, index) => ({ id: `o${index}`, label })),
      recommended: [],
    })),
  }),
});

const pageOf = ({ links, section, text }, name) => ({
  html: `<header data-section="kopf" data-shared><nav>${links.map((link) => `<a href="#${section}">${link}</a>`).join('')}</nav></header>
<main data-section="${section}"><h1>${name}</h1><p>${text}</p></main>
`,
  css: `header, main { padding: 32px; } nav { display: flex; flex-wrap: wrap; gap: 24px; } main { min-height: 500px; }\n`,
});

const logOf = (t, dir) => {
  const path = join(dir, 'told.jsonl');
  process.env.FAKE_AGENT_TURN_LOG = path;
  t.after(() => delete process.env.FAKE_AGENT_TURN_LOG);

  return async () =>
    (await readFile(path, 'utf8').catch(() => '')).split('\n').filter((line) => line && !line.includes(NAMES));
};

/** The first round of the start page: one agent plans it and asks, one more per variant draws. */
const firstRoundOf = async (t, product) => {
  const one = await leftoverRoundCase({ product });
  const script = join(one.dir, 'script.json');
  await writeFile(join(one.bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(one.bin, 'claude'), 0o755);
  const drawn = ({ id, name }) => {
    const { html, css } = pageOf(product, name);
    const file = `pages/start/layouts-round-1/${id}`;

    return {
      when: ['Studio runs one session per variant', `id \`${id}\``],
      gate: join(one.dir, 'drawn'),
      files: { [`${file}.html`]: html, [`${file}.css`]: css },
      say: 'Die Seite steht.',
    };
  };
  await writeFile(
    script,
    JSON.stringify([
      {
        when: 'answer with only this JSON',
        steps: [{ starts: ['start/questions.json'], files: questionsOf(product.id) }],
        say: JSON.stringify({ variants: product.variants }),
      },
      ...product.variants.map(drawn),
      { when: HELD, gate: join(one.dir, 'never'), say: 'Gut.' },
      { say: 'Gut.' },
    ]),
  );
  const previous = { ...process.env };
  t.after(() => (process.env = previous));
  Object.assign(process.env, {
    PATH: [one.bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: one.project,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });
  const turns = logOf(t, one.dir);
  // `t.after` runs in the order of its calls and a hook that throws skips the later ones: Studio has to stop first.
  const { page } = await launchCanvasApp(t, { dir: one.dir, project: one.project }).finally(() =>
    t.after(() => one.remove()),
  );
  await page.setViewportSize(SIZE);
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page.locator('et-select-option').filter({ hasText: product.name }).first().click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  const studio = {
    ...viewOf(page, product.id),
    turns,
    variants: product.variants.map(({ id }) => id),
    draw: () => one.openGate('drawn'),
  };
  await studio.say(WISH);
  await waitFor(async () => (await studio.frames()).some(({ inWork }) => inWork), 'the frames are being drawn');
  await waitFor(
    async () => (await turns()).filter((turn) => turn.includes('Studio runs one session per variant')).length === 2,
    'both variants are being drawn',
  );

  return studio;
};

/** The first round of a further page: the agent that asks also draws it. */
const furtherRoundOf = async (t, one) => {
  const [wanted] = one.pages;
  let turns;
  const further = await studioOf(t, one, {
    prepare: async (product) => {
      turns = logOf(t, join(product, '..'));
      await adoptOption(product, { change: { id: 'x', text: 'x' }, step: 'startseite', round: 1, id: 'seite' });
    },
  });
  const { page, product } = further;
  await page.setViewportSize(SIZE);
  const gate = join(product, '..', 'drawn');
  const steps = [{ starts: ['start/questions.json'], files: questionsOf(one.id) }];
  await further.script([{ ...pageTurnOf(wanted), steps, gate }, { say: 'Gut.' }]);
  await further.shows('page:desktop', '');
  const studio = { ...viewOf(page, one.id), turns, variants: ['a', 'b'], draw: () => writeFile(gate, '') };
  await studio.say(wanted.wish);

  return studio;
};

const viewOf = (page, id) => {
  const chat = page.locator('et-chat-panel');
  const button = (name) => page.getByRole('button', { name, exact: true });
  const [[question, choice]] = ASKED[id];
  const isBusy = () => button('Stoppen').isVisible();
  const idle = () => waitFor(async () => !(await isBusy()), 'the work ends', 90_000);
  const say = async (text) => {
    await page.locator('textarea').last().fill(text);
    await button('Senden').click();
    await chat.getByText(text, { exact: true }).first().waitFor({ timeout: 10_000 });
  };

  return {
    page,
    chat,
    question,
    isBusy,
    idle,
    say,
    card: chat.getByText(HINT, { exact: true }),
    submit: chat.getByRole('button', { name: 'Antworten', exact: true }),
    frames: () =>
      page.evaluate(() =>
        window.ng
          .getComponent(document.querySelector('et-canvas'))
          .layout()
          .frames.map(({ id, inWork }) => ({ id, inWork })),
      ),
    choose: async () => {
      await chat.getByRole('radio', { name: choice }).click({ timeout: 10_000 });

      return `${question} ${choice}`;
    },
    write: async () => {
      const own = 'Das entscheidet jede Gruppe selbst';
      await chat.getByRole('radio', { name: 'Eigene Antwort' }).first().click({ timeout: 10_000 });
      await chat.getByRole('textbox', { name: 'Eigene Antwort' }).fill(own);

      return `${question} ${own}`;
    },
    pick: async (variant) => {
      await button('Einpassen').click();
      await page.waitForTimeout(1_000);
      await page
        .locator(`[data-chip="r1:${variant}:desktop"] [role="button"]:not([aria-disabled])`)
        .click({ timeout: 60_000 });
      await button('Übernehmen').click();
    },
    shot: async (name) => {
      if (!shotDir) return;
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({ path: join(shotDir, `${id}-${name}.png`) });
    },
  };
};

/** Nothing cuts `target` off or lies over it, and no one had to scroll to it. */
const standsFree = async (target, what) => {
  const fault = await target.evaluate((element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    for (let around = element; around; around = around.parentElement) {
      if (around !== element && getComputedStyle(around).overflow === 'visible') continue;
      if (element.contains(around) && around.scrollWidth > around.clientWidth + 1) return 'its text is cut';
      const room = around.getBoundingClientRect();
      if (left < room.left - 1 || top < room.top - 1 || right > room.right + 1 || bottom > room.bottom + 1)
        return `it leaves ${around.tagName} ${around.className}`;
    }
    const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);

    return element.contains(hit) || hit?.contains(element) ? null : `${hit?.tagName} lies over it`;
  });
  assert.equal(fault, null, what);
};

const cardStandsFree = async ({ card, submit, chat, question }) => {
  await standsFree(card, 'the head of the card');
  await standsFree(chat.getByText(question, { exact: true }), 'the question');
  await standsFree(submit, 'the button of the card');
};

/** The round stands: every variant whole in the view, beside the chat. */
const roundStands = async ({ page, chat, variants, frames, idle }) => {
  await waitFor(async () => {
    const all = (await frames()).filter(({ id }) => id.startsWith('r1:'));

    return variants.every((id) => all.some((frame) => frame.id === `r1:${id}:desktop`)) && all.every((f) => !f.inWork);
  }, 'the round is there');
  await idle();
  await page.waitForTimeout(1_500);
  const room = await page.locator('et-canvas').boundingBox();
  const panel = await chat.boundingBox();
  const canvas = page.frames().find((frame) => frame.url().includes('canvas.html'));
  for (const id of variants) {
    const box = await canvas.locator(`[data-frame-box="r1:${id}:desktop"]`).boundingBox();
    const isWhole =
      box.x >= room.x && box.y >= room.y && box.x + box.width <= room.x + room.width && box.y < room.y + room.height;
    assert.ok(isWhole, `${id} stands whole in the width of the view: ${JSON.stringify({ box, room })}`);
    assert.ok(box.x + box.width <= panel.x || box.x >= panel.x + panel.width, `the chat does not cover ${id}`);
  }
};

const timesTold = async ({ turns }, text) => (await turns()).join('\n').split(text).length - 1;

/** The message and the pick reach the agent in the order `first` names; `told` goes along with the first of them only. */
const goesAlong = async (studio, first, told) => {
  const { turns, say, pick, idle, variants, frames } = studio;
  const steps = {
    message: async () => {
      await say('Mach weiter.');
      await waitFor(async () => (await turns()).some((turn) => turn.includes('Mach weiter.')), 'the message arrives');
    },
    pick: async () => {
      const before = (await turns()).length;
      await pick(variants[0]);
      await waitFor(async () => (await turns()).length > before, 'the pick arrives');
      await waitFor(
        async () => (await frames()).every(({ id }) => !id.startsWith('r1:')),
        'the picked page stands alone',
      );
    },
  };
  for (const name of [first, first === 'pick' ? 'message' : 'pick']) {
    await steps[name]();
    await idle();
    await studio.page.waitForTimeout(1_000);
    if (told) assert.equal(await timesTold(studio, told), 1, `told once, after the ${name}`);
  }
};

for (const { product, way, first } of [
  { product: club, way: 'choose', first: 'message' },
  { product: warehouse, way: 'write', first: 'pick' },
])
  test(
    `${product.id}: an answer given while the frames are drawn waits for the ${first}`,
    { timeout: 420_000 },
    async (t) => {
      const studio = await firstRoundOf(t, product);
      const { page, chat, card, submit, turns, isBusy } = studio;
      await card.waitFor({ timeout: 30_000 });
      await cardStandsFree(studio);
      assert.ok(await submit.isDisabled(), 'nothing is answered yet');
      await studio.shot('1-while-drawing');
      const before = (await turns()).length;
      const told = await studio[way]();
      await submit.click({ timeout: 10_000 });
      await chat.getByText(told, { exact: true }).waitFor({ timeout: 10_000 });
      await page.waitForTimeout(1_500);
      assert.equal((await turns()).length, before, 'the answer starts no turn');
      assert.ok(await isBusy(), 'and stops nothing');
      assert.ok((await studio.frames()).some(({ inWork }) => inWork));

      await studio.draw();
      await roundStands(studio);
      await studio.shot('2-round-answered');
      assert.equal(await chat.getByText(told, { exact: true }).count(), 1, 'the answer stands once');
      assert.equal(await card.count(), 0);
      assert.equal(await timesTold(studio, told), 0);
      await goesAlong(studio, first, told);
    },
  );

for (const { one, way, first } of [
  { one: floor, way: 'write', first: 'message' },
  { one: joinery, way: 'choose', first: 'pick' },
])
  test(`${one.id}: a card still open when the round is there can be answered`, { timeout: 420_000 }, async (t) => {
    const studio = await furtherRoundOf(t, one);
    const { page, chat, card, submit, turns, isBusy } = studio;
    await card.waitFor({ timeout: 30_000 });
    assert.ok(await isBusy(), 'the round is still being drawn');
    await cardStandsFree(studio);
    await studio.shot('1-while-drawing');
    await studio.draw();
    await roundStands(studio);
    assert.equal(await card.count(), 1, 'the card stands once');
    await cardStandsFree(studio);
    await studio.shot('2-round-open-card');
    const before = (await turns()).length;
    const told = await studio[way]();
    await submit.click({ timeout: 10_000 });
    await chat.getByText(told, { exact: true }).waitFor({ timeout: 10_000 });
    await page.waitForTimeout(1_500);
    assert.equal((await turns()).length, before, 'the answer starts no turn');
    assert.equal(await card.count(), 0);
    await goesAlong(studio, first, told);
  });

for (const { product, first } of [
  { product: club, first: 'pick' },
  { product: warehouse, first: 'message' },
])
  test(`${product.id}: without an answer the ${first} works as ever`, { timeout: 420_000 }, async (t) => {
    const studio = await firstRoundOf(t, product);
    const { chat, card, question } = studio;
    await card.waitFor({ timeout: 30_000 });
    await studio.draw();
    await roundStands(studio);
    assert.equal(await card.count(), 1);
    await cardStandsFree(studio);
    await studio.shot('3-round-open-card');
    await goesAlong(studio, first);
    assert.equal(await card.count(), 0, 'the pick takes the open card away');
    assert.equal(await chat.locator('.text-et-tone-danger-text').count(), 0, 'no error in the chat');
    assert.equal(await timesTold(studio, question), 0, 'the agent hears nothing of it');
  });

test(`${warehouse.id}: „Stoppen“ ends a message that took the answer along`, { timeout: 420_000 }, async (t) => {
  const studio = await firstRoundOf(t, warehouse);
  const { page, chat, card, submit, turns, idle, say } = studio;
  await card.waitFor({ timeout: 30_000 });
  const told = await studio.choose();
  await submit.click({ timeout: 10_000 });
  await studio.draw();
  await roundStands(studio);
  await say(HELD);
  await waitFor(async () => (await timesTold(studio, told)) === 1, 'the message takes the answer along');
  await page.getByRole('button', { name: 'Stoppen', exact: true }).click({ timeout: 10_000 });
  await idle();
  assert.equal(await chat.getByText(HELD, { exact: true }).count(), 0, 'the message is out of the chat');
  assert.equal(await chat.getByText(told, { exact: true }).count(), 1, 'the answer stays');
  const field = page.locator('textarea').last();
  await waitFor(async () => (await field.inputValue()) === HELD, 'the text is back in the field', 30_000);
  await studio.shot('4-stopped');
  const before = (await turns()).length;
  await say('Mach weiter.');
  await waitFor(async () => (await turns()).length > before, 'the next message arrives');
  await idle();
  assert.equal(await timesTold(studio, told), 2, 'the next message takes the answer along');
});
