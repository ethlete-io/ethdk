import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { storeBase } from './sdk-base.mjs';

const source = fileURLToPath(new URL('./fixtures/b1958-test-5/', import.meta.url));
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const shotDir = process.env['STUDIO_V3_VARIANTS_PLACE_SHOTS'];

const CASES = [
  {
    id: 'tischlerei',
    name: 'Tischlerei',
    variants: [
      ['werkbank', 'Werkbank'],
      ['massarbeit', 'Maßarbeit'],
      ['anfrage', 'Anfrage'],
    ],
  },
  {
    id: 'lagerleitstand',
    name: 'Leitstand',
    variants: [
      ['schicht', 'Schicht'],
      ['alarme', 'Alarme'],
      ['hallenplan', 'Hallenplan'],
    ],
  },
];

const DIR = 'pages/start/layouts-round-1';

const pageOf = (name) => `<header data-section="kopf" data-shared><a href="#inhalt">${name}</a></header>
<main id="inhalt" data-section="inhalt"><h1>${name}</h1><p>Heute geöffnet von acht bis siebzehn Uhr.</p></main>
`;
const CSS = '[data-section] { padding: 32px; } h1 { font-size: 40px; } main { min-height: 1100px; }\n';

const studioOf = async (t, { id, name, variants }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-variants-place-'));
  const project = join(dir, 'project');
  const design = join(project, '.ethlete/design');
  const product = join(design, id);
  await cp(source, project, { recursive: true });
  await rename(join(design, 'tomflix'), product);
  await storeBase(design, basename(product), 'sdk');
  await writeFile(join(product, 'product.json'), JSON.stringify({ name }));
  await writeFile(join(product, 'start/brief.json'), JSON.stringify({ idea: name, pages: ['Kontakt'] }));
  await rm(join(product, 'data'), { recursive: true, force: true });
  await rm(join(product, 'start/direction.json'));
  const round = JSON.parse(await readFile(new URL('./fixtures/round-1.json', import.meta.url), 'utf8'));
  round.directions[0].foundations.colors.background = '#e9ebe6';
  await writeFile(join(product, 'start/round-1.json'), JSON.stringify(round));
  const gate = (key) => join(dir, `gate-${key}`);
  const brief = variants.map(([key, title], at) => ({
    id: key,
    name: title,
    recommended: at === 0,
    direction: `Aufbau ${title}.`,
    why: `${title} zuerst.`,
  }));
  const script = join(dir, 'script.json');
  await writeFile(
    script,
    JSON.stringify([
      { when: 'answer with only this JSON', gate: gate('brief'), say: JSON.stringify({ variants: brief }) },
      ...variants.map(([key, title]) => ({
        when: `Your variant: id \`${key}\``,
        gate: gate(key),
        files: { [`${DIR}/${key}.html`]: pageOf(title), [`${DIR}/${key}.css`]: CSS },
        say: 'Die Seite steht.',
      })),
    ]),
  );
  const bin = join(dir, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: project,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });
  t.after(() => (process.env = previous));
  const { page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page.locator('et-select-option').filter({ hasText: name }).first().click();

  return { page, open: (key) => writeFile(gate(key), '') };
};

const framesOf = (page) =>
  page.evaluate(() =>
    window.ng
      .getComponent(document.querySelector('et-canvas'))
      .layout()
      .frames.map(({ id, x, y, inWork }) => ({ id, x, y: Math.round(y), inWork })),
  );

const chipTopOf = async (page, key) => (await page.locator(`[data-chip="r1:${key}:desktop"]`).boundingBox()).y;

/** Drags the canvas with the mouse until variant `key` stands above the middle of the view. */
const lookAt = async (page, key) => {
  const view = await page.locator('et-canvas').boundingBox();
  const x = view.x + view.width / 2;
  const middle = view.y + view.height / 2;
  const goal = middle - 120;
  await waitFor(async () => {
    const left = goal - (await chipTopOf(page, key));
    if (Math.abs(left) < 2) return true;
    const by = Math.max(-300, Math.min(300, left));
    await page.mouse.move(x, middle - by / 2);
    await page.mouse.down();
    await page.mouse.move(x, middle + by / 2, { steps: 5 });
    await page.mouse.up();

    return false;
  }, `the view at ${key}`);

  return chipTopOf(page, key);
};

/** Collects every different list of frames the canvas shows from now on. */
const recordFrames = (page) =>
  page.evaluate(() => {
    window.framesSeen = [];
    const look = () => {
      const canvas = document.querySelector('et-canvas');
      const view = canvas && window.ng.getComponent(canvas);
      const frames = view
        ?.layout()
        .frames.map(({ id, x, y, inWork }) => `${id} ${x},${Math.round(y)}${inWork ? ' in Arbeit' : ''}`);
      const seen = JSON.stringify(frames ?? null);
      if (window.framesSeen.at(-1) !== seen) window.framesSeen.push(seen);
      requestAnimationFrame(look);
    };
    look();
  });

for (const one of CASES) {
  test(
    `${one.id}: the start page variants keep the order of the plan while they are drawn and once the round stands`,
    { timeout: 300_000 },
    async (t) => {
      const { page, open } = await studioOf(t, one);
      const shot = async (name) => {
        if (!shotDir) return;
        await mkdir(shotDir, { recursive: true });
        await page.screenshot({ path: join(shotDir, `${one.id}-${name}.png`) });
      };
      const inWork = (count, what) =>
        waitFor(async () => {
          const frames = await framesOf(page);

          return frames.some(({ id }) => id.startsWith(`r1:${one.variants[0][0]}:`)) &&
            frames.filter((frame) => frame.inWork).length === count
            ? frames
            : null;
        }, what);
      const chip = page.locator('[data-chip^="r1:"] [role="button"]').first();
      await chip.waitFor({ timeout: 60_000 });
      await page.waitForTimeout(1_500);
      await recordFrames(page);
      await shot('0-richtung');
      await chip.click();
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await waitFor(async () => (await framesOf(page)).some(({ id }) => id.includes('plant-')), 'the planned round');
      await page.waitForTimeout(1_000);
      await shot('1-planned');
      await open('brief');
      const steps = { drawing: await inWork(6, 'three placeholders') };
      await page.waitForTimeout(1_500);
      await shot('2-drawing');
      const [first, second, third] = one.variants.map(([key]) => key);
      const seenAt = await lookAt(page, third);
      const stays = async (step) => {
        const now = await chipTopOf(page, third);
        t.diagnostic(`${step}: the variant looked at moved by ${Math.round(now - seenAt)} px`);
        assert.ok(Math.abs(now - seenAt) <= 1, `${step}: the variant looked at stays in place`);
      };
      await open(second);
      steps.one = await inWork(4, 'the second variant');
      await page.waitForTimeout(1_500);
      await shot('3-one-finished');
      await stays('the variant above finished');
      await open(third);
      steps.two = await inWork(2, 'the third variant');
      await open(first);
      await page.getByText('Aufbauten für die Startseite:').first().waitFor({ timeout: 120_000 });
      steps.all = await inWork(0, 'the first variant');
      await page.waitForTimeout(2_000);
      steps.all = await framesOf(page);
      await shot('4-all-finished');
      await stays('all finished');
      for (const seen of await page.evaluate(() => window.framesSeen)) t.diagnostic(seen);

      const planned = one.variants.flatMap(([key]) => [`r1:${key}:desktop`, `r1:${key}:phone`]);
      for (const [step, frames] of Object.entries(steps)) {
        assert.deepEqual(
          [...frames].sort((a, b) => a.y - b.y || a.x - b.x).map(({ id }) => id),
          planned,
          `${step}: the order of the plan`,
        );
        assert.deepEqual([...new Set(frames.map(({ x }) => x))].length, 2, `${step}: the variants below each other`);
      }
    },
  );
}
