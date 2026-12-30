import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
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
const EARLIER = 'Früherer Weg';
const THIRD = 'Dritter Weg';
const NEXT = { id: 'naechste', name: 'Nächste Seite' };
const PRODUCTS = [
  {
    id: 'kaffeeladen',
    files: SHOP,
    section: 'regal',
    component: 'sorte',
    use: `<li studio-component-sorte [name]="'Huila'" [preis]="14"></li>`,
    page: {
      html: `<header data-section="gruss" data-name="Gruß"><h1>Aus dem Hafen</h1></header>
<main data-section="auswahl" data-name="Auswahl"><ul>@for (sorte of sorten; track sorte) {<li>{{ sorte }}</li>}</ul></main>`,
      css: 'body { font-family: Georgia, serif; background: rgb(250, 244, 232); color: rgb(38, 30, 24); } header { padding: 48px; background: rgb(226, 206, 170); } main, p { padding: 16px 48px; margin: 0; font-size: 22px; }',
      source: "export class Seite { protected readonly sorten = ['Huila', 'Nyeri']; }",
    },
  },
  {
    id: 'sportverein',
    files: CLUB,
    section: 'spieltag',
    component: 'spiel',
    use: `<article studio-component-spiel [gast]="'Nord'" [heim]="true"></article>`,
    page: {
      html: '<section data-section="tafel" data-name="Tafel"><h1>Sonntag, 15 Uhr</h1><table><tr><th>Heim</th><td>3</td></tr><tr><th>Gast</th><td>1</td></tr></table></section>',
      css: 'body { font-family: Arial, sans-serif; background: rgb(20, 40, 90); color: white; } section { padding: 32px; } h1 { font-size: 56px; } th, td { padding: 12px 32px 12px 0; font-size: 32px; } p { margin: 0; padding: 12px 32px; border-top: 1px solid white; font-size: 24px; }',
    },
  },
];
const CASES = PRODUCTS.flatMap((one) => [
  { ...one, kind: 'section', name: one.section },
  { ...one, kind: 'component', name: one.component },
]);

const PAGE_CASES = PRODUCTS.flatMap((one) => [
  { ...one, kind: 'page', label: 'the start page' },
  { ...one, kind: 'next-page', label: 'a further page' },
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

const studioOf = async (t, { id, files, kind, name = '' }) => {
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
  const title = name.charAt(0).toUpperCase() + name.slice(1);
  const frameOf = (number, key) => `${name ? `${kind}:${name}:` : ''}r${number}:${key}:desktop`;
  const host = (number, key) => canvas().locator(`[data-design-host="${frameOf(number, key)}"]`);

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
    inWork: (number) => page.locator(`[data-chip="${frameOf(number, 'a')}"] [data-in-work]`).count(),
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

const placeOf = (page, id) =>
  page.evaluate((wanted) => {
    const view = window.ng.getComponent(document.querySelector('et-canvas'));
    const { x, y } = view.layout().frames.find((frame) => frame.id === wanted);

    return { scale: view.scale(), tx: view.tx(), ty: view.ty(), x, y };
  }, id);

const frameIn = (page, id) =>
  page.evaluate((wanted) => {
    const view = window.ng.getComponent(document.querySelector('et-canvas'));

    return view.layout().frames.find((frame) => frame.id === wanted)?.inWork ?? null;
  }, id);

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
      if (rows[at - 1])
        await waitFor(async () => (await shown(1, 'a')).includes(`Zeile ${at}`), `row ${at} shows`, 30_000);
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
    await waitFor(async () => (await shown(1, 'a')).includes(DONE), 'the finished file shows', 30_000);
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

    await page
      .locator('[data-row="round-1"]')
      .getByRole('button', { name: /Runde 1/u })
      .click();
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
    await waitFor(async () => !(await shown(1, 'a')).includes(rows[0]), 'the first option lands', 30_000);
  });

const furtherRowOf = (page, name = NEXT.name) =>
  page.locator('nav[aria-label="Explorer"]').locator(`[title="${name}"]`);

const pageDirOf = (kind, number) => `pages/${kind === 'page' ? 'start' : NEXT.id}/layouts-round-${number}`;
const pageStudioOf = async (t, one) => {
  const earlier = { ...one.page, html: `${one.page.html}<p>${EARLIER}</p>` };
  const more = one.kind === 'page' ? {} : { page: { name: NEXT.name } };
  const dir = pageDirOf(one.kind, 1);
  const files = {
    ...one.files,
    ...(one.kind === 'next-page' && {
      [`pages/${NEXT.id}/page.json`]: JSON.stringify({ free: true, name: NEXT.name, split: true }),
      [`pages/${NEXT.id}/content.html`]: one.page.html,
      [`pages/${NEXT.id}/content.css`]: one.page.css,
      ...(one.page.source && { [`pages/${NEXT.id}/content.component.ts`]: one.page.source }),
    }),
    ...(one.kind !== 'first-page' && {
      ...alternativeOf(dir, 'a', { ...one.page, more }),
      ...alternativeOf(dir, 'b', { ...earlier, more }),
    }),
  };
  const studio = await studioOf(t, { ...one, files });

  return { ...studio, drawn: { ...one.page, more } };
};

for (const one of PAGE_CASES)
  test(
    `${one.id}: what the agent draws in a new round of ${one.label} grows in its frame`,
    { timeout: 300_000 },
    async (t) => {
      const { kind } = one;
      const number = 2;
      const studio = await pageStudioOf(t, one);
      const { page, canvas, drawn, gate, open, shown, inWork, shot } = studio;
      const dir = pageDirOf(kind, number);
      const rows = Array.from({ length: ROWS }, (_, at) => `<p>Zeile ${at + 1}</p>`);
      const pieces = [drawn.html, ...rows, BROKEN];
      const landed = { ...drawn, html: `${drawn.html}${rows.join('')}<p>${DONE}</p>` };
      const third = { ...drawn, html: `${drawn.html}<p>${THIRD}</p>` };
      const refused = beforeTemplate(dir, drawn, 'c');
      refused.files[`${dir}/c.json`] = JSON.stringify({ name: 'Weg c', ...drawn.more });
      await studio.script([
        {
          when: CALMER,
          steps: [
            beforeTemplate(dir, drawn),
            ...streamedOf(dir, pieces, (at) => gate(`piece-${at}`)),
            ...streamedOf(dir, [`<p>${AGAIN}</p>`], () => gate('again')),
            beforeTemplate(dir, drawn, 'b'),
            ...streamedOf(dir, [BROKEN], () => gate('again'), 'b'),
            refused,
            ...streamedOf(dir, [drawn.html, `<p>${LATE}</p>`], (at) => gate(at ? 'landed' : 'again'), 'c'),
          ],
          gate: gate('landed'),
          files: Object.assign(
            {},
            ...[landed, drawn, third].map((files, at) => alternativeOf(dir, ['a', 'b', 'c'][at], files)),
          ),
        },
      ]);
      if (kind === 'next-page') {
        await studio.pick(NEXT.name);
        await waitFor(
          async () => (await studio.framesOf()).some(({ text, ready }) => ready && text.trim()),
          'the further page paints',
          60_000,
        );
      }
      await studio.say(CALMER);
      await waitFor(() => inWork(number), 'the empty frame in work', 60_000);
      await page.waitForTimeout(1500);
      await shot('1-empty');
      const frame = `r${number}:a:desktop`;
      const place = await placeOf(page, frame);
      await record(canvas(), frame);
      for (const at of pieces.keys()) {
        await open(`piece-${at}`);
        if (rows[at - 1])
          await waitFor(async () => (await shown(number, 'a')).includes(`Zeile ${at}`), `row ${at} shows`, 30_000);
        await page.waitForTimeout(GAP);
        if (at === 3) await shot('2-growing');
      }
      const grown = await canvas().evaluate(() => window.grown);
      t.diagnostic(JSON.stringify(grown));
      assert.ok(grown.counts.length >= 4, `grows: ${grown.counts}`);
      assert.deepEqual([grown.blank, grown.errors], [0, 0], 'no blank picture and no error while it grows');
      assert.ok((await shown(number, 'a')).includes(`Zeile ${ROWS}`), 'the last picture stays');
      assert.equal(await inWork(number), 1);
      assert.equal(await page.locator(`[data-chip^="r${number}:"]`).getByText('Empfehlung').count(), 0);
      assert.deepEqual(await placeOf(page, frame), place, 'the view stands still while the page grows');
      await shot('3-broken');

      await open('again');
      await page.waitForTimeout(2 * GAP);
      assert.ok(!(await shown(number, 'a')).includes(AGAIN), 'a second write of the file leaves the drawn picture');
      for (const key of ['b', 'c']) {
        assert.equal(await shown(number, key), '', `the frame ${key} stays empty`);
        assert.equal(await canvas().locator(`[data-design-error="r${number}:${key}:desktop"]`).count(), 0);
      }
      await shot('5-empty-after-broken');

      await open('landed');
      await waitFor(
        async () => (await frameIn(page, `r${number}:c:desktop`)) === false && !(await inWork(number)),
        'the round lands',
        60_000,
      );
      await waitFor(async () => (await shown(number, 'a')).includes(DONE), 'the finished file shows', 30_000);
      await page.waitForTimeout(GAP);
      assert.ok((await shown(number, 'a')).includes(DONE), 'the finished file stands in the frame');
      const end = await canvas().evaluate(() => window.grown);
      assert.deepEqual([end.blank, end.errors], [0, 0], `${end.counts}`);
      assert.deepEqual(await placeOf(page, frame), place, 'the view stands still when the page lands');
      await shot('4-landed');
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await waitFor(() => shown(number, 'c'), 'the last page paints once the view holds it', 30_000);
      assert.ok(!(await shown(number, 'c')).includes(LATE), 'a draft that comes with the landing never stays');
    },
  );

for (const one of PRODUCTS) {
  test(`${one.id}: an older page option is picked while the newer one grows`, { timeout: 300_000 }, async (t) => {
    const studio = await pageStudioOf(t, { ...one, kind: 'page' });
    const { page, product, drawn, gate, open, shown } = studio;
    const dir = pageDirOf('page', 2);
    const [draft, later] = ['Aus Runde zwei', 'Nach der Wahl'];
    await studio.script([
      {
        when: LOUDER,
        steps: [
          beforeTemplate(dir, drawn),
          ...streamedOf(dir, [`${drawn.html}<p>${draft}</p>`, `<p>${later}</p>`], (at) => gate(`piece-${at}`)),
        ],
        gate: gate('landed'),
        files: {
          ...alternativeOf(dir, 'a', { ...drawn, html: `${drawn.html}<p>${DONE}</p>` }),
          ...alternativeOf(dir, 'b', drawn),
        },
      },
      { when: 'bernommen', files: {} },
    ]);
    const showsNewer = (text) => waitFor(async () => (await shown(2, 'a')).includes(text), `${text} shows`, 30_000);
    await studio.say(LOUDER);
    await waitFor(() => studio.inWork(2), 'the newer round is in work', 60_000);
    await open('piece-0');
    await showsNewer(draft);

    await page
      .locator('[data-row="round-1"]')
      .getByRole('button', { name: /Runde 1/u })
      .click();
    const chip = page.locator('[data-chip="r1:b:desktop"] [role="button"]');
    await chip.waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1500);
    await chip.click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click({ timeout: 20_000 });
    const home = () => readFile(join(product, 'pages/start/page.html'), 'utf8');
    await waitFor(async () => (await home()).includes(EARLIER), 'the older option is taken', 30_000);
    await showsNewer(draft);
    await open('piece-1');
    await showsNewer(later);
    await studio.shot('6-older-picked');
    assert.ok(!(await readdir(join(product, dir))).includes('a.html'), 'the product holds no draft');
    assert.ok(!(await home()).includes(draft));
    await open('landed');
    await showsNewer(DONE);
    await waitFor(async () => !(await studio.inWork(2)), 'round 2 lands', 60_000);
    assert.ok((await home()).includes(EARLIER), 'the pick stands');
  });

  test(`${one.id}: a rewrite of a page option lands whole`, { timeout: 300_000 }, async (t) => {
    const studio = await pageStudioOf(t, { ...one, kind: 'page' });
    const { page, drawn, gate, open, shown } = studio;
    const dir = pageDirOf('page', 2);
    const draft = 'Halb fertig';
    await studio.script([
      { when: CALMER, files: { ...alternativeOf(dir, 'a', drawn), ...alternativeOf(dir, 'b', drawn) } },
      {
        when: LOUDER,
        steps: [
          { starts: [`${dir}/a.html`] },
          ...streamedOf(dir, [drawn.html, `<p>${draft}</p>`, `<p>${draft}</p>`], (at) => gate(`piece-${at}`)),
        ],
        gate: gate('landed'),
        files: alternativeOf(dir, 'a', { ...drawn, html: `${drawn.html}<p>${DONE}</p>` }),
      },
    ]);
    await studio.say(CALMER);
    await waitFor(async () => (await shown(2, 'b')) && !(await studio.inWork(2)), 'the round stands', 60_000);
    await studio.free();
    const before = await shown(2, 'a');
    await studio.say(LOUDER);
    for (const at of [0, 1, 2]) {
      await open(`piece-${at}`);
      await page.waitForTimeout(GAP);
      assert.equal(await shown(2, 'a'), before, 'the standing option stays');
    }
    await open('landed');
    await waitFor(async () => (await shown(2, 'a')).includes(DONE), 'the rewrite lands', 60_000);
  });

  test(`${one.id}: a direct change lands whole`, { timeout: 300_000 }, async (t) => {
    const studio = await studioOf(t, { ...one, kind: 'section', name: one.section });
    const { page, canvas, drawn, gate, open } = studio;
    const dir = studio.roundDir(1);
    const draft = 'Halb fertig';
    const direct = { ...drawn, more: { direct: true, recommended: undefined } };
    const pieces = [drawn.html, `<p>${draft}</p>`, `<p>${draft}</p>`];
    await studio.script([
      {
        when: CALMER,
        steps: [beforeTemplate(dir, direct), ...streamedOf(dir, pieces, (at) => gate(`piece-${at}`))],
        gate: gate('landed'),
        files: alternativeOf(dir, 'a', { ...direct, html: `${drawn.html}<p>${DONE}</p>` }),
      },
    ]);
    const pageText = () => canvas().locator('[data-design-host="page:desktop"]').innerText();
    const before = await pageText();
    await studio.mark();
    await studio.say(CALMER);
    for (const at of pieces.keys()) {
      await open(`piece-${at}`);
      await page.waitForTimeout(GAP);
      assert.ok((await studio.framesOf()).every(({ text }) => !text.includes(draft)));
      assert.equal(await pageText(), before, 'the page stays');
    }
    await open('landed');
    await waitFor(async () => (await pageText()).includes(DONE), 'the direct change lands', 60_000);
  });

  test(`${one.id}: the first round of a further page grows in its frame`, { timeout: 300_000 }, async (t) => {
    const studio = await pageStudioOf(t, { ...one, kind: 'first-page' });
    const { page, canvas, drawn, gate, open, shown, inWork, shot } = studio;
    const dir = pageDirOf('first-page', 1);
    const rows = Array.from({ length: ROWS }, (_, at) => `<p>Zeile ${at + 1}</p>`);
    const pieces = [drawn.html, ...rows];
    await studio.script([
      {
        when: CALMER,
        steps: [beforeTemplate(dir, drawn), ...streamedOf(dir, pieces, (at) => gate(`piece-${at}`))],
        gate: gate('landed'),
        files: {
          ...alternativeOf(dir, 'a', { ...drawn, html: `${drawn.html}${rows.join('')}<p>${DONE}</p>` }),
          ...alternativeOf(dir, 'b', drawn),
        },
      },
    ]);
    const row = furtherRowOf(page);
    assert.equal(await row.count(), 0);
    await studio.say(CALMER);
    await waitFor(() => inWork(1), 'the view goes to the empty frame in work', 60_000);
    await page.waitForTimeout(1500);
    assert.equal(await row.count(), 1, 'the page stands in the Explorer once');
    await shot('1-empty');
    const frame = 'r1:a:desktop';
    const place = await placeOf(page, frame);
    await record(canvas(), frame);
    for (const at of pieces.keys()) {
      await open(`piece-${at}`);
      await page.waitForTimeout(GAP);
      assert.equal(await row.count(), 1);
      if (at === 3) await shot('2-growing');
    }
    const grown = await canvas().evaluate(() => window.grown);
    t.diagnostic(JSON.stringify(grown));
    assert.ok(grown.counts.length >= 4, `grows: ${grown.counts}`);
    assert.deepEqual([grown.blank, grown.errors], [0, 0], 'no blank picture and no error while it grows');
    assert.deepEqual(await placeOf(page, frame), place, 'the view stands still while the page grows');
    await open('landed');
    await waitFor(async () => (await shown(1, 'a')).includes(DONE) && !(await inWork(1)), 'the page lands', 60_000);
    await page.waitForTimeout(GAP);
    assert.deepEqual(await placeOf(page, frame), place, 'the view does not go there again at the landing');
    assert.equal(await row.count(), 1);
    await shot('4-landed');
  });

  for (const [end, isStopped] of [
    ['a stop', true],
    ['a turn that ends without its template', false],
  ])
    test(`${one.id}: ${end} takes a further page without a finished round away`, { timeout: 300_000 }, async (t) => {
      const studio = await pageStudioOf(t, { ...one, kind: 'first-page' });
      const { page, drawn, gate, open, shown, inWork, shot, product } = studio;
      const dir = pageDirOf('first-page', 1);
      await studio.script([
        {
          when: CALMER,
          steps: [
            { starts: [`${dir}/a.html`] },
            ...(isStopped ? [beforeTemplate(dir, drawn)] : []),
            ...streamedOf(dir, [drawn.html, `<p>${LATE}</p>`], (at) => gate(`piece-${at}`)),
          ],
          gate: gate('landed'),
          files: {},
        },
      ]);
      const row = isStopped ? furtherRowOf(page) : furtherRowOf(page, 'Neue Seite');
      await studio.say(CALMER);
      await waitFor(() => inWork(1), 'the empty frame in work', 60_000);
      await open('piece-0');
      if (isStopped) await waitFor(() => shown(1, 'a'), 'the page grows', 30_000);
      assert.equal(await row.count(), 1);
      if (isStopped) await page.locator('et-chat-panel').getByRole('button', { name: 'Stoppen' }).click();
      else for (const one of ['piece-1', 'landed']) await open(one);
      await waitFor(async () => !(await row.count()), 'the row goes', 30_000);
      await waitFor(
        async () => (await studio.framesOf()).some(({ id, text }) => id === 'page:desktop' && text.trim()),
        'the start page stands again',
        30_000,
      );
      await page.waitForTimeout(GAP);
      assert.equal(await row.count(), 0);
      assert.equal(await frameIn(page, 'r1:a:desktop'), null);
      assert.ok(!existsSync(join(product, dir, 'a.html')));
      await shot(isStopped ? '8-stopped' : '9-without-template');
    });
}

const SHARED = [
  { ...PRODUCTS[0], name: 'fuss', from: 'data-section="fuss"' },
  { ...PRODUCTS[1], name: 'verein', from: 'data-section="verein"' },
];

for (const { from, ...one } of SHARED)
  test(
    `${one.id}: a round of a shared section is in work on a further page too, and an older one can be picked there`,
    { timeout: 300_000 },
    async (t) => {
      const plain = one.files['pages/start/page.html'].replaceAll(' data-shared', '');
      const files = {
        ...one.files,
        'pages/start/page.html': plain.replace(from, `${from} data-shared`),
        'pages/zweite/page.json': JSON.stringify({ free: true, name: FURTHER, split: true }),
        'pages/zweite/content.html': '<main data-section="alles" data-name="Alles"><h1>Alles</h1></main>',
        'pages/zweite/content.css': 'main { padding: 40px; }',
      };
      const studio = await studioOf(t, { ...one, files, kind: 'section' });
      const { page, product, drawn, gate, open, shown } = studio;
      const [first, second] = [studio.roundDir(1), studio.roundDir(2)];
      const picked = 'Aus Runde eins';
      const older = { ...drawn, html: `${drawn.html}<p>${picked}</p>` };
      await studio.script([
        { when: CALMER, files: { ...alternativeOf(first, 'a', drawn), ...alternativeOf(first, 'b', older) } },
        {
          when: LOUDER,
          steps: [
            beforeTemplate(second, drawn),
            ...streamedOf(second, [`${drawn.html}<p>${LATE}</p>`], () => gate('piece')),
          ],
          gate: gate('landed'),
          files: { ...alternativeOf(second, 'a', drawn), ...alternativeOf(second, 'b', drawn) },
        },
        { when: 'bernommen', files: {} },
      ]);
      await studio.pick(FURTHER);
      await waitFor(
        async () => (await studio.framesOf()).some(({ text, ready }) => ready && text.includes('Alles')),
        'the further page paints',
        60_000,
      );
      await studio.mark();
      await studio.say(CALMER);
      await waitFor(() => shown(1, 'b'), 'the older round stands', 60_000);
      await studio.free();
      await studio.say(LOUDER);
      await open('piece');
      await waitFor(async () => (await shown(2, 'a')).includes(LATE), 'the unfinished option shows', 60_000);
      await studio.shot('9-shared-from-further-page');
      assert.equal(await studio.inWork(2), 1, 'the unfinished option is marked');
      const take = page.getByRole('button', { name: 'Übernehmen', exact: true });
      const buttonOf = (key) =>
        page.locator(`[data-chip="section:${one.name}:${key}:desktop"] [role="button"]:not([aria-disabled])`);
      assert.equal(await buttonOf('r2:a').count(), 0, 'the unfinished option cannot be chosen');
      await page.locator(`[data-chip="section:${one.name}:r2:a:desktop"] [role="button"]`).click({ force: true });
      await page.waitForTimeout(500);
      assert.equal(await take.count(), 0, 'a click on the unfinished option offers no pick');

      await page
        .locator('[data-row="round-1"]')
        .getByRole('button', { name: /Runde 1/u })
        .click();
      await buttonOf('r1:b').waitFor({ timeout: 30_000 });
      await page.waitForTimeout(1500);
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(1500);
      await buttonOf('r1:b').click();
      await take.click({ timeout: 20_000 });
      const home = () => readFile(join(product, `${studio.home}.html`), 'utf8');
      await waitFor(async () => (await home()).includes(picked), 'the older option is taken', 30_000);
      await open('landed');
      await waitFor(async () => !(await studio.inWork(2)) && (await shown(2, 'b')), 'round 2 lands', 60_000);
    },
  );
