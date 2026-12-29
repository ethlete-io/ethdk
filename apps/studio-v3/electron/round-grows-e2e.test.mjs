import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { markSectionIn } from './fixtures/explorer-rows.mjs';
import { alternativeOf } from './fixtures/further-studio.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const FAKE_AGENT = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const shotDir = process.env['STUDIO_SHOT_DIR'];
const GAP = 2300;
const ROWS = 6;
const BROKEN = '<p>{{ 1 + }}</p>';
const DONE = 'Ganz gezeichnet';
const AGAIN = 'Noch einmal';
const LATE = 'Zu spät';
const CALMER = 'Bitte ruhiger.';
const LOUDER = 'Und jetzt lauter.';
const FURTHER = 'Zweite Seite';
const PRODUCTS = [
  {
    id: 'kaffeeladen',
    files: SHOP,
    section: 'regal',
    component: 'sorte',
    use: `<li studio-component-sorte [name]="'Huila'" [preis]="14"></li>`,
  },
  {
    id: 'sportverein',
    files: CLUB,
    section: 'spieltag',
    component: 'spiel',
    use: `<article studio-component-spiel [gast]="'Nord'" [heim]="true"></article>`,
  },
];
const CASES = PRODUCTS.flatMap((one) => [
  { ...one, kind: 'section', name: one.section },
  { ...one, kind: 'component', name: one.component },
]);

const fakeAgentOf = async (t, dir) => {
  const [bin, script] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGENT}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { ...process.env };
  t.after(() => (process.env = previous));
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });

  return script;
};

const studioOf = async (t, { id, files, kind, name }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-round-grows-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const script = await fakeAgentOf(t, dir);
  const studio = await openProduct(t, files);
  const { page, canvas, pick } = studio;
  await waitFor(
    async () => (await canvas().locator('[data-frame-box="page:desktop"] [data-ready]').count()) > 0,
    'the page paints',
  );
  const home = `${kind === 'component' ? 'components' : 'elements'}/${name}/${name}`;
  const title = name[0].toUpperCase() + name.slice(1);
  const host = (number, key) => canvas().locator(`[data-design-host="${kind}:${name}:r${number}:${key}:desktop"]`);

  return {
    ...studio,
    home,
    drawn: { html: files[`${home}.html`], css: files[`${home}.css`], source: files[`${home}.component.ts`] },
    script: (turns) => writeFile(script, JSON.stringify(turns.map((turn) => ({ say: 'Gezeichnet.', ...turn })))),
    gate: (one) => join(dir, one),
    open: (one) => writeFile(join(dir, one), ''),
    roundDir: (number) => `${kind === 'component' ? `components/${name}` : 'pages/start'}/${name}-round-${number}`,
    mark: () => (kind === 'section' ? markSectionIn(page, title) : pick(title)),
    say: async (text) => {
      const input = page.getByLabel('Nachricht an den Agent');
      await input.fill(text);
      await input.press('Enter');
    },
    shown: async (number, key) => ((await host(number, key).count()) ? host(number, key).innerText() : ''),
    inWork: (number) => page.locator(`[data-chip="${kind}:${name}:r${number}:a:desktop"] [data-in-work]`).count(),
    free: () =>
      waitFor(
        async () => !(await page.locator('et-chat-panel span.whitespace-pre-line').count()),
        'the agent is free',
        60_000,
      ),
    shot: async (label) => {
      if (!shotDir) return;
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({ path: join(shotDir, `round-grows-${id}-${kind}-${label}.png`) });
    },
  };
};

const record = (canvas, frame) =>
  canvas.evaluate((id) => {
    const seen = (window.grown = { blank: 0, errors: 0, counts: [] });
    const look = () => {
      const count = document.querySelectorAll(`[data-design-host="${id}"] *`).length;
      if (!count && seen.counts.length) seen.blank += 1;
      if (document.querySelector(`[data-design-error="${id}"]`)?.previousElementSibling.checkVisibility())
        seen.errors += 1;
      if (count && seen.counts.at(-1) !== count) seen.counts.push(count);
      requestAnimationFrame(look);
    };
    look();
  }, frame);

/** The step that writes all files of the variant `key` in `dir` but its template. */
const beforeTemplate = (dir, drawn, key = 'a') => {
  const files = alternativeOf(dir, key, drawn);
  delete files[`${dir}/${key}.html`];

  return { starts: Object.keys(files), files };
};

const streamedOf = (dir, texts, gateOf, key = 'a') =>
  texts.map((text, at) => ({
    gate: gateOf(at),
    stream: { file: `${dir}/${key}.html`, text, isFirst: !at, isLast: at === texts.length - 1 },
  }));

for (const one of CASES) {
  const { id, kind, name } = one;

  test(`${id}: what the agent draws in a new ${kind} round grows in its frame`, { timeout: 300_000 }, async (t) => {
    const studio = await studioOf(t, one);
    const { page, canvas, drawn, gate, open, shown, inWork, shot } = studio;
    const [first, second] = [studio.roundDir(1), studio.roundDir(2)];
    const rows = Array.from({ length: ROWS }, (_, at) => `<p>Zeile ${at + 1}</p>`);
    const pieces = [drawn.html, ...rows, BROKEN];
    const landed = { ...drawn, html: `${drawn.html}${rows.join('')}<p>${DONE}</p>` };
    await studio.script([
      {
        when: CALMER,
        steps: [
          beforeTemplate(first, drawn),
          ...streamedOf(first, pieces, (at) => gate(`piece-${at}`)),
          ...streamedOf(first, [`<p>${AGAIN}</p>`], () => gate('again')),
          beforeTemplate(first, drawn, 'b'),
          ...streamedOf(first, [`${drawn.html}<p>${LATE}</p>`], () => gate('landed'), 'b'),
        ],
        gate: gate('landed'),
        files: { ...alternativeOf(first, 'a', landed), ...alternativeOf(first, 'b', drawn) },
      },
      {
        when: LOUDER,
        steps: [beforeTemplate(second, drawn), ...streamedOf(second, [BROKEN], () => gate('broken'))],
        gate: gate('landed-2'),
        files: { ...alternativeOf(second, 'a', landed), ...alternativeOf(second, 'b', drawn) },
      },
    ]);
    await studio.mark();
    await studio.say(CALMER);
    await waitFor(() => inWork(1), 'the empty frame in work', 60_000);
    await page.waitForTimeout(1500);
    await shot('1-empty');
    await record(canvas(), `${kind}:${name}:r1:a:desktop`);
    for (const at of pieces.keys()) {
      await open(`piece-${at}`);
      await page.waitForTimeout(GAP);
      if (at === 3) await shot('2-growing');
    }
    const late = await canvas().evaluate(() => window.grown);
    t.diagnostic(JSON.stringify(late));
    assert.ok(late.counts.length >= 4, `grows: ${late.counts}`);
    assert.deepEqual([late.blank, late.errors], [0, 0], 'no blank picture and no error while it grows');
    assert.ok((await shown(1, 'a')).includes(`Zeile ${ROWS}`), 'the last picture stays');
    assert.equal(await inWork(1), 1);
    assert.equal(await page.locator('[data-chip*=":r1:"]').getByText('Empfehlung').count(), 0);
    await shot('3-broken');

    await open('again');
    await page.waitForTimeout(GAP);
    assert.ok(!(await shown(1, 'a')).includes(AGAIN), 'a second write of the file leaves the drawn picture');

    await open('landed');
    await waitFor(async () => !(await inWork(1)) && (await shown(1, 'b')), 'the round lands', 60_000);
    await page.waitForTimeout(GAP);
    assert.ok((await shown(1, 'a')).includes(DONE), 'the finished file stands in the frame');
    assert.ok(!(await shown(1, 'b')).includes(LATE), 'a draft that comes with the landing never stays');
    const end = await canvas().evaluate(() => window.grown);
    assert.deepEqual([end.blank, end.errors], [0, 0], `${end.counts}`);
    await shot('4-landed');
    await studio.free();

    await studio.mark();
    await studio.say(LOUDER);
    await waitFor(() => inWork(2), 'the empty frame of round 2', 60_000);
    await open('broken');
    await page.waitForTimeout(GAP);
    assert.equal(await inWork(2), 1, 'the empty frame stays');
    assert.equal(await canvas().locator(`[data-design-error="${kind}:${name}:r2:a:desktop"]`).count(), 0);
    await shot('5-empty-after-broken');
    await open('landed-2');
    await waitFor(async () => (await shown(2, 'a')).includes(DONE), 'round 2 lands', 60_000);
  });

  test(`${id}: an older ${kind} option is picked while the newer one grows`, { timeout: 300_000 }, async (t) => {
    const studio = await studioOf(t, one);
    const { page, product, drawn, gate, open, shown } = studio;
    const [first, second] = [studio.roundDir(1), studio.roundDir(2)];
    const [picked, draft, later] = ['Aus Runde eins', 'Aus Runde zwei', 'Nach der Wahl'];
    const older = { ...drawn, html: `${drawn.html}<p>${picked}</p>` };
    const newer = { ...drawn, html: `${drawn.html}<p>${draft}</p><p>${DONE}</p>` };
    await studio.script([
      { when: CALMER, files: { ...alternativeOf(first, 'a', drawn), ...alternativeOf(first, 'b', older) } },
      {
        when: LOUDER,
        steps: [
          beforeTemplate(second, drawn),
          ...streamedOf(second, [`${drawn.html}<p>${draft}</p>`, `<p>${later}</p>`], (at) => gate(`piece-${at}`)),
        ],
        gate: gate('landed'),
        files: { ...alternativeOf(second, 'a', newer), ...alternativeOf(second, 'b', drawn) },
      },
      { when: 'bernommen', files: {} },
    ]);
    await studio.mark();
    await studio.say(CALMER);
    await waitFor(() => shown(1, 'b'), 'the older round stands', 60_000);
    await studio.free();
    await studio.say(LOUDER);
    await waitFor(() => studio.inWork(2), 'the newer round is in work', 60_000);
    await open('piece-0');
    const showsNewer = (text) => waitFor(async () => (await shown(2, 'a')).includes(text), `${text} shows`, 30_000);
    await showsNewer(draft);

    await page.locator('[data-row="round-1"]').getByRole('button').click();
    const chip = page.locator(`[data-chip="${kind}:${name}:r1:b:desktop"] [role="button"]`);
    await chip.waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1500);
    await chip.click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click({ timeout: 20_000 });
    const home = () => readFile(join(product, `${studio.home}.html`), 'utf8');
    await waitFor(async () => (await home()).includes(picked), 'the older option is taken', 30_000);
    await showsNewer(draft);
    await open('piece-1');
    await showsNewer(later);
    await studio.shot('6-older-picked');
    assert.ok(!(await readdir(join(product, second))).includes('a.html'), 'the product holds no draft');
    assert.ok(!(await home()).includes(draft));
    const pages = (await studio.framesOf()).filter((frame) => frame.id.startsWith('page:'));
    assert.ok(pages.every(({ text }) => !text.includes(draft)));
    await open('landed');
    await showsNewer(DONE);
    await waitFor(async () => !(await studio.inWork(2)), 'round 2 lands', 60_000);
    assert.ok((await home()).includes(picked), 'the pick stands');
  });
}

for (const { use, ...one } of PRODUCTS)
  test(`${one.id}: a component round grows seen from a further page`, { timeout: 300_000 }, async (t) => {
    const files = {
      ...one.files,
      'pages/zweite/page.json': JSON.stringify({ free: true, name: FURTHER, split: true }),
      'pages/zweite/content.html': `<main data-section="alles" data-name="Alles"><h1>Alles</h1>${use}</main>`,
      'pages/zweite/content.css': 'main { padding: 40px; }',
    };
    const studio = await studioOf(t, { ...one, files, kind: 'component', name: one.component });
    const { drawn, gate, open, shown } = studio;
    const dir = studio.roundDir(1);
    const rows = ['Zeile 1', 'Zeile 2'];
    const pieces = rows.map((row, at) => `${at ? '' : drawn.html}<p>${row}</p>`);
    await studio.script([
      {
        when: CALMER,
        steps: [beforeTemplate(dir, drawn), ...streamedOf(dir, pieces, (at) => gate(`piece-${at}`))],
        gate: gate('landed'),
        files: { ...alternativeOf(dir, 'a', drawn), ...alternativeOf(dir, 'b', drawn) },
      },
    ]);
    await studio.pick(FURTHER);
    await waitFor(
      async () => (await studio.framesOf()).some(({ text, ready }) => ready && text.includes('Alles')),
      'the further page paints',
      60_000,
    );
    await studio.mark();
    await studio.say(CALMER);
    await waitFor(() => studio.inWork(1), 'the empty frame in work', 60_000);
    for (const [at, row] of rows.entries()) {
      await open(`piece-${at}`);
      await waitFor(async () => (await shown(1, 'a')).includes(row), `${row} shows`, 30_000);
    }
    await studio.shot('7-from-further-page');
    await open('landed');
    await waitFor(async () => !(await studio.inWork(1)) && (await shown(1, 'b')), 'the round lands', 60_000);
    assert.ok(!(await shown(1, 'a')).includes(rows[0]));
  });
