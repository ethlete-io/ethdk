import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { launchCanvasApp, studioDirOf, waitFor } from './fixtures/canvas-app.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';

const FAKE_AGENT = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const splitPages = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_SHOT_DIR'];
const ROUND = 'pages/start/layouts-round-1';
const FRAME = 'r1:a:desktop';
const STEPS = 8;
const GAP = 2300;
const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 24"><path d="M0 0h90v24H0z" fill="#8a5a2b"/></svg>';

const useAgent = async (t, dir, one) => {
  const [bin, script] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGENT}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(script, JSON.stringify(one.script));
  const previous = { ...process.env };
  t.after(() => (process.env = previous));
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: join(dir, 'project'),
    FAKE_AGENT_SCRIPT: script,
    FAKE_AGENT_TURN_LOG: join(dir, 'turns.log'),
    STUDIO_V3_RECORD: '',
  });
};

const studioOf = async (t, one) => {
  const dir = await studioDirOf(t, 'studio-page-grows-');
  const project = join(dir, 'project');
  const design = join(project, '.ethlete/design');
  const folder = join(design, one.id);
  await mkdir(design, { recursive: true });
  await writeFile(
    join(design, 'config.json'),
    JSON.stringify({ products: { [one.id]: one.base ? { base: one.base } : {} } }),
  );
  await cp(join(splitPages, one.id, 'assets'), join(folder, 'assets'), { recursive: true });
  await writeFiles(folder, {
    'product.json': JSON.stringify({ name: one.id }),
    'start/logo-round-1.json': JSON.stringify({
      replies: ['Ruhiger'],
      logos: ['a', 'b', 'c'].map((id) => ({
        id,
        name: `Zeichen ${id}`,
        why: 'Passt.',
        colors: { primary: '#8a5a2b', background: '#ffffff', text: '#1a1a1a' },
        recommended: id === 'a',
      })),
    }),
    ...Object.fromEntries(
      ['a', 'b', 'c'].flatMap((id) => ['', '-small'].map((size) => [`start/logo-round-1-${id}${size}.svg`, LOGO])),
    ),
  });
  assert.equal((await adoptOption(folder, { step: 'logo', round: 1, id: 'a' })).refusal, undefined);
  assert.deepEqual((await startStateOf(folder)).errors, []);
  await useAgent(t, dir, one);
  const { page } = await launchCanvasApp(t, { dir, project });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page.locator('et-select-option').filter({ hasText: one.id }).click();

  return { page };
};

for (const id of ['kaffee-shop', 'lagerleitstand'])
  test(`${id}: the first page grows in its frame and ends in one step`, { timeout: 240_000 }, async (t) => {
    const read = (ending) => readFile(join(splitPages, id, ROUND, `seite.${ending}`), 'utf8');
    const [html, css, body] = await Promise.all(['html', 'css', 'component.ts'].map(read));
    const gates = await mkdtemp(join(tmpdir(), 'studio-page-grows-gates-'));
    t.after(() => rm(gates, { recursive: true, force: true }));
    const ends = join(gates, 'ends');
    const open = (name) => writeFile(name, '');
    const [head, pieceGates] = [
      html.length / STEPS,
      Array.from({ length: STEPS }, (_, at) => join(gates, `piece-${at}`)),
    ];
    const pieces = pieceGates.map((_, at) => html.slice(Math.ceil(head * at), Math.ceil(head * (at + 1))));
    const script = [...'abc'].map((variant) => ({
      when: ['Studio runs one session per variant', `id \`${variant}\``],
      steps: [
        {
          starts: [`${ROUND}/${variant}.css`, `${ROUND}/${variant}.component.ts`],
          files: { [`${ROUND}/${variant}.css`]: css, [`${ROUND}/${variant}.component.ts`]: body },
        },
        ...pieces.map((text, at) => ({
          gate: pieceGates[at],
          stream: { file: `${ROUND}/${variant}.html`, text, isFirst: !at, isLast: at === STEPS - 1 },
        })),
      ],
      gate: ends,
      files: {
        [`${ROUND}/${variant}.html`]: `${html}<p data-finished>.</p>`,
      },
      say: 'Fertig.',
    }));
    const { page } = await studioOf(t, { id, base: '@ethlete/components', script });
    await page.evaluate(
      (key) => window.studioV3.send({ key, productId: key, step: 'startseite', text: 'Zeichne die Startseite.' }),
      id,
    );
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const chip = page.locator(`[data-chip="${FRAME}"]`);
    await waitFor(() => chip.locator('[data-in-work]').count(), 'the empty frame in work', 60_000);
    const shot = async (label) => {
      if (!shotDir) return;
      await mkdir(shotDir, { recursive: true });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.screenshot({ path: join(shotDir, `${id}-${label}.png`) });
    };
    await open(pieceGates[0]);
    const canvas = await waitFor(async () => {
      const frame = page.frames().find((one) => one.url().includes('canvas.html'));

      return frame && (await frame.locator(`[data-design-host="${FRAME}"] *`).count()) ? frame : null;
    }, 'the first state');
    await canvas.evaluate((frame) => {
      const seen = (window.grown = { blank: 0, errors: 0, unmarked: 0, twice: [], pictures: {}, counts: [] });
      const site = document.querySelector(`[data-design-host="${frame}"]`).closest('et-design-component-site');
      const isBare = (page) => !page.closest('[data-design-host]') && page.checkVisibility({ opacityProperty: true });
      const look = () => {
        for (const error of document.querySelectorAll('[data-section-error]'))
          seen.twice.push(`${error.dataset.sectionError}: ${error.textContent.slice(0, 60)}`);
      };
      // Every state between two pictures counts too, so none that is painted is missed.
      new MutationObserver(look).observe(document.body, { subtree: true, childList: true });
      const record = () => {
        look();
        for (const one of document.querySelectorAll('et-design-component-site:has([data-section])'))
          seen.pictures[one.dataset.frameId] = (seen.pictures[one.dataset.frameId] ?? 0) + 1;
        if ([...site.querySelectorAll('[data-section]')].some(isBare)) seen.unmarked += 1;
        const count = document.querySelectorAll(`[data-design-host="${frame}"] *`).length;
        if (!count) seen.blank += 1;
        if (document.querySelector(`[data-design-error="${frame}"]`)?.previousElementSibling.checkVisibility())
          seen.errors += 1;
        if (seen.counts.at(-1) !== count) seen.counts.push(count);
        requestAnimationFrame(record);
      };
      record();
    }, FRAME);
    for (const [at, gate] of pieceGates.entries()) {
      await open(gate);
      await page.waitForTimeout(GAP);
      if (at === 2) await shot('early');
    }
    await shot('late');
    const late = await canvas.evaluate(() => window.grown);
    assert.ok(late.counts.length >= 5, `grows: ${late.counts}`);
    assert.equal(late.blank, 0, 'no blank picture while it grows');
    assert.equal(late.errors, 0, `${late.counts}`);
    assert.equal(late.unmarked, 0, 'the page that is seen keeps its styles while the next state comes');
    assert.deepEqual(late.twice, [], 'no error over a page while two of its states stand in the frame');
    for (const device of ['desktop', 'phone'])
      assert.ok(late.pictures[`r1:a:${device}`] > 100, `${device} is looked at`);
    assert.equal(await chip.locator('[data-in-work]').innerText(), 'in Arbeit');
    const box = await page.locator('et-canvas').boundingBox();
    const { x, y } = await canvas.locator(`[data-frame-box="${FRAME}"]`).boundingBox();
    await page.mouse.click(Math.max(x, box.x) + 40, Math.max(y, box.y) + 60);
    assert.equal(
      await page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).held.selection()),
      null,
    );
    await open(ends);
    await waitFor(
      () => canvas.locator(`[data-design-host="${FRAME}"] [data-finished]`).count(),
      'the finished page',
      90_000,
    );
    await waitFor(async () => !(await chip.locator('[data-in-work]').count()), 'the mark goes', 90_000);
    const done = await canvas.evaluate(() => window.grown);
    assert.deepEqual([done.blank, done.errors, done.unmarked], [late.blank, 0, 0], `${done.counts}`);
    assert.deepEqual(done.twice, [], 'no error over the page as it ends');
    assert.ok(done.counts.length - late.counts.length <= 1, `ends in one step: ${done.counts}`);
    await shot('finished');
    await canvas.evaluate((frame) => {
      const section = document.querySelector(`[data-design-host="${frame}"] [data-section]`);
      section.after(section.cloneNode(true));
    }, FRAME);
    const said = await waitFor(() => canvas.locator(`[data-section-error="${FRAME}"]`).count(), 'a real twin is named');
    assert.equal(said, 1);
  });

for (const id of ['kaffee-shop', 'lagerleitstand'])
  test(
    `${id}: a state that throws shows no error and the next one heals the frame`,
    { timeout: 240_000 },
    async (t) => {
      const read = (ending) => readFile(join(splitPages, id, ROUND, `seite.${ending}`), 'utf8');
      const [html, css, drawn] = await Promise.all(['html', 'css', 'component.ts'].map(read));
      const body = drawn.replace(/export class \w+ \{/u, '$&\n  late?: { id: string };');
      assert.notEqual(body, drawn);
      const gates = await mkdtemp(join(tmpdir(), 'studio-page-heals-gates-'));
      t.after(() => rm(gates, { recursive: true, force: true }));
      const cut = html.indexOf('</section>') + '</section>'.length;
      // `late` is the empty member of the class until the element after it has come.
      const pieces = [html.slice(0, cut), '<p>{{ late.id }}</p>', '<i #late id="late"></i>', html.slice(cut)];
      const gateOf = (at) => join(gates, `piece-${at}`);
      const [style, source] = [`${ROUND}/a.css`, `${ROUND}/a.component.ts`];
      const script = [
        {
          when: ['Studio runs one session per variant', 'id `a`'],
          steps: [
            { starts: [style, source], files: { [style]: css, [source]: body } },
            ...pieces.map((text, at) => ({
              gate: gateOf(at),
              stream: { file: `${ROUND}/a.html`, text, isFirst: !at, isLast: at === pieces.length - 1 },
            })),
          ],
          gate: join(gates, 'ends'),
          files: { [`${ROUND}/a.html`]: html },
          say: 'Fertig.',
        },
      ];
      const { page } = await studioOf(t, { id, base: '@ethlete/components', script });
      await page.evaluate(
        (key) => window.studioV3.send({ key, productId: key, step: 'startseite', text: 'Zeichne die Startseite.' }),
        id,
      );
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      await writeFile(gateOf(0), '');
      const canvas = await waitFor(async () => {
        const frame = page.frames().find((one) => one.url().includes('canvas.html'));

        return frame && (await frame.locator(`[data-design-host="${FRAME}"] section`).count()) ? frame : null;
      }, 'the first state');
      const error = canvas.locator(`[data-design-error="${FRAME}"]`);
      assert.equal(await error.count(), 0);
      await canvas.evaluate((frame) => {
        window.errorsSeen = 0;
        const record = () => {
          if (document.querySelector(`[data-design-error="${frame}"]`)?.previousElementSibling.checkVisibility())
            window.errorsSeen += 1;
          requestAnimationFrame(record);
        };
        record();
      }, FRAME);
      await page.waitForTimeout(GAP);
      await writeFile(gateOf(1), '');
      await waitFor(() => error.count(), 'the state that throws');
      await page.waitForTimeout(GAP);
      assert.equal(await canvas.evaluate(() => window.errorsSeen), 0);
      await writeFile(gateOf(2), '');
      await waitFor(() => canvas.locator(`[data-design-host="${FRAME}"] #late`).count(), 'the healed frame');
      await waitFor(async () => !(await error.count()), 'the error goes');
      assert.equal(await canvas.locator(`[data-design-host="${FRAME}"] section`).first().isVisible(), true);
      assert.equal(await canvas.evaluate(() => window.errorsSeen), 0);
    },
  );

const SETS = {
  sets: {
    stuecke: { name: 'Stücke', source: 'Test', fields: { name: 'Name' }, rows: [{ name: 'Eins' }, { name: 'Zwei' }] },
  },
};
const LOOP = '<p>@for (one of stuecke(); track $index) {<b data-row>{{ one.name }}</b>}</p>';

for (const id of ['kaffee-shop', 'lagerleitstand'])
  for (const last of ['data', 'class'])
    test(`${id}: the page stays while the html is written before its ${last}`, { timeout: 240_000 }, async (t) => {
      const read = (ending) => readFile(join(splitPages, id, ROUND, `seite.${ending}`), 'utf8');
      const [drawn, css, body] = await Promise.all(['html', 'css', 'component.ts'].map(read));
      const gates = await mkdtemp(join(tmpdir(), 'studio-page-order-gates-'));
      t.after(() => rm(gates, { recursive: true, force: true }));
      const gateOf = (name) => join(gates, name);
      const reads = drawn.lastIndexOf('>', drawn.search(/@for|\{\{|\s[[(]/u)) + 1;
      const html = last === 'data' ? drawn.slice(0, reads) + LOOP + drawn.slice(reads) : drawn;
      const [style, source, data] = [`${ROUND}/a.css`, `${ROUND}/a.component.ts`, `${ROUND}/data/a.json`];
      const late = last === 'data' ? { [data]: JSON.stringify(SETS) } : { [source]: body };
      const early = last === 'data' ? { [style]: css, [source]: body } : { [style]: css };
      const rest = Math.ceil((html.length - reads) / 4);
      const pieces = [
        html.slice(0, reads),
        ...[0, 1, 2, 3].map((at) => html.slice(reads + rest * at, reads + rest * (at + 1))),
      ];
      const script = [
        {
          when: ['Studio runs one session per variant', 'id `a`'],
          steps: [
            { starts: Object.keys(early), files: early },
            ...pieces.map((text, at) => ({
              gate: gateOf(`piece-${at}`),
              stream: { file: `${ROUND}/a.html`, text, isFirst: !at, isLast: at === pieces.length - 1 },
            })),
            { gate: gateOf('html'), starts: [`${ROUND}/a.html`], files: { [`${ROUND}/a.html`]: html } },
            { gate: gateOf('late'), starts: Object.keys(late), files: late },
          ],
          gate: gateOf('ends'),
          files: { [`${ROUND}/a.html`]: `${html}<p data-finished>.</p>` },
          say: 'Fertig.',
        },
      ];
      const { page } = await studioOf(t, { id, base: '@ethlete/components', script });
      await page.evaluate(
        (key) => window.studioV3.send({ key, productId: key, step: 'startseite', text: 'Zeichne die Startseite.' }),
        id,
      );
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      await writeFile(gateOf('piece-0'), '');
      const canvas = await waitFor(async () => {
        const frame = page.frames().find((one) => one.url().includes('canvas.html'));

        return frame && (await frame.locator(`[data-design-host="${FRAME}"] *`).count()) ? frame : null;
      }, 'the first state');
      await canvas.evaluate((frame) => {
        const seen = (window.kept = { blank: 0, errors: 0, texts: [] });
        const record = () => {
          if (!document.querySelector(`[data-design-host="${frame}"] *`)) seen.blank += 1;
          const error = document.querySelector(`[data-design-error="${frame}"]`)?.textContent;
          if (error) seen.errors += 1;
          if (error && seen.texts.at(-1) !== error) seen.texts.push(error);
          requestAnimationFrame(record);
        };
        record();
      }, FRAME);
      for (const gate of [...pieces.keys()].map((at) => `piece-${at}`).concat('html', 'late')) {
        await writeFile(gateOf(gate), '');
        await page.waitForTimeout(GAP);
        if (gate !== 'html' || !shotDir) continue;
        await mkdir(shotDir, { recursive: true });
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.screenshot({ path: join(shotDir, `${id}-${last}-last.png`) });
      }
      const kept = await canvas.evaluate(() => window.kept);
      t.diagnostic(JSON.stringify(kept));
      await writeFile(gateOf('ends'), '');
      const host = canvas.locator(`[data-design-host="${FRAME}"]`);
      await waitFor(() => host.locator('[data-finished]').count(), 'the finished page', 90_000);
      if (last === 'data') assert.equal(await host.locator('[data-row]').count(), 2);
      assert.deepEqual(await canvas.evaluate(() => window.kept), { blank: 0, errors: 0, texts: [] });
    });

const REFUSED = {
  'kaffee-shop': '<et-badge [fantasie]="1">neu</et-badge>',
  lagerleitstand: '<button et-button type="button" [lautstaerke]="3">Melden</button>',
};

for (const [id, refused] of Object.entries(REFUSED))
  test(
    `${id}: a page that breaks a part rule grows on in its frame, in work, and the repaired page replaces it`,
    { timeout: 240_000 },
    async (t) => {
      const read = (ending) => readFile(join(splitPages, id, ROUND, `seite.${ending}`), 'utf8');
      const [html, css, body] = await Promise.all(['html', 'css', 'component.ts'].map(read));
      const gates = await mkdtemp(join(tmpdir(), 'studio-page-refused-gates-'));
      t.after(() => rm(gates, { recursive: true, force: true }));
      const gateOf = (name) => join(gates, `${name}`);
      const cuts = [...html.matchAll(/<\/section>/gu)].map(({ index }) => index + '</section>'.length);
      const [first, second] = cuts;
      const pieces = [html.slice(0, first), html.slice(first, second), refused, html.slice(second), '<p>Ende</p>'];
      const [style, source, template] = ['css', 'component.ts', 'html'].map((ending) => `${ROUND}/a.${ending}`);
      const script = [
        {
          when: ['Studio runs one session per variant', 'id `a`'],
          steps: [
            { starts: [style, source], files: { [style]: css, [source]: body } },
            ...pieces.map((text, at) => ({
              gate: gateOf(at),
              stream: { file: template, text, isFirst: !at, isLast: at === pieces.length - 1 },
            })),
            { gate: gateOf('written'), starts: [template], files: { [template]: pieces.join('') } },
          ],
          gate: gateOf('ends'),
          files: { [template]: `${html}<p data-finished>.</p>` },
          say: 'Fertig.',
        },
      ];
      const { page } = await studioOf(t, { id, base: '@ethlete/components', script });
      await page.evaluate(
        (key) => window.studioV3.send({ key, productId: key, step: 'startseite', text: 'Zeichne die Startseite.' }),
        id,
      );
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      await writeFile(gateOf(0), '');
      const canvas = await waitFor(async () => {
        const frame = page.frames().find((one) => one.url().includes('canvas.html'));

        return frame && (await frame.locator(`[data-design-host="${FRAME}"] section`).count()) ? frame : null;
      }, 'the first state');
      await canvas.evaluate((frame) => {
        const seen = (window.kept = { blank: 0, errors: [], counts: [] });
        const record = () => {
          const count = document.querySelectorAll(`[data-design-host="${frame}"] *`).length;
          if (!count) seen.blank += 1;
          if (seen.counts.at(-1) !== count) seen.counts.push(count);
          const error = document.querySelector(`[data-design-error="${frame}"]`)?.textContent;
          if (error && seen.errors.at(-1) !== error) seen.errors.push(error);
          requestAnimationFrame(record);
        };
        record();
      }, FRAME);
      await page.waitForTimeout(GAP);
      const shown = () => canvas.evaluate(() => window.kept.counts.at(-1));
      const small = await shown();
      await writeFile(gateOf(1), '');
      await waitFor(async () => (await shown()) > small, 'the page grows');
      await page.waitForTimeout(GAP);
      const good = await shown();
      for (const gate of [2, 3, 4, 'written']) {
        await writeFile(gateOf(gate), '');
        await page.waitForTimeout(GAP);
      }
      if (shotDir) {
        await mkdir(shotDir, { recursive: true });
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(shotDir, `${id}-refused.png`) });
      }
      const kept = await canvas.evaluate(() => window.kept);
      t.diagnostic(JSON.stringify(kept));
      assert.deepEqual([kept.blank, kept.errors], [0, []]);
      assert.ok(kept.counts.at(-1) > good, `grows on: ${kept.counts}`);
      const chip = page.locator(`[data-chip="${FRAME}"]`);
      assert.equal(await chip.locator('[data-in-work]').innerText(), 'in Arbeit');
      await writeFile(gateOf('ends'), '');
      const host = canvas.locator(`[data-design-host="${FRAME}"]`);
      await waitFor(() => host.locator('[data-finished]').count(), 'the finished page', 90_000);
      await waitFor(async () => !(await chip.locator('[data-in-work]').count()), 'the mark goes', 90_000);
      const done = await canvas.evaluate(() => window.kept);
      assert.deepEqual([done.blank, done.errors], [0, []], `${done.counts}`);
    },
  );

for (const id of ['kaffee-shop', 'lagerleitstand'])
  test(
    `${id}: the last page that ran stands over a throw, a refusal and the repair`,
    { timeout: 240_000 },
    async (t) => {
      const read = (ending) => readFile(join(splitPages, id, ROUND, `seite.${ending}`), 'utf8');
      const [html, css, drawn] = await Promise.all(['html', 'css', 'component.ts'].map(read));
      const withMember = (member) => drawn.replace(/export class \w+ \{/u, `$&\n  ${member}`);
      const gates = await mkdtemp(join(tmpdir(), 'studio-page-stays-gates-'));
      t.after(() => rm(gates, { recursive: true, force: true }));
      const gateOf = (name) => join(gates, name);
      const [style, source, template] = ['css', 'component.ts', 'html'].map((ending) => `${ROUND}/a.${ending}`);
      const cut = html.indexOf('</section>') + '</section>'.length;
      const thrown = `${html}<p>{{ late.id }}</p>`;
      const refusal = 'ist im Design-Code nicht erlaubt';
      const script = [
        {
          when: ['Studio runs one session per variant', 'id `a`'],
          steps: [
            {
              starts: [style, source],
              files: { [style]: css, [source]: withMember('late?: { id: string };') },
            },
            { gate: gateOf('good'), stream: { file: template, text: html.slice(0, cut), isFirst: true } },
            { gate: gateOf('throws'), stream: { file: template, text: thrown.slice(cut), isLast: true } },
            { gate: gateOf('written'), starts: [template], files: { [template]: thrown } },
          ],
          gate: gateOf('refused'),
          files: { [template]: html, [source]: withMember('place = document.title;') },
          say: 'Fertig.',
        },
        {
          when: [refusal],
          gate: gateOf('repaired'),
          files: { [template]: `${html}<p data-finished>.</p>`, [source]: drawn },
          say: 'Fertig.',
        },
      ];
      const { page } = await studioOf(t, { id, base: '@ethlete/components', script });
      await page.evaluate(
        (key) => window.studioV3.send({ key, productId: key, step: 'startseite', text: 'Zeichne die Startseite.' }),
        id,
      );
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      await writeFile(gateOf('good'), '');
      const canvas = await waitFor(async () => {
        const frame = page.frames().find((one) => one.url().includes('canvas.html'));

        return frame && (await frame.locator(`[data-frame-box="${FRAME}"] section`).count()) ? frame : null;
      }, 'the first state');
      await page.waitForTimeout(GAP);
      await canvas.evaluate((frame) => {
        const seen = (window.stays = { phase: 'good', blank: [], notes: 0, states: [] });
        const record = () => {
          const box = document.querySelector(`[data-frame-box="${frame}"]`);
          const site = box?.querySelector('et-design-component-site');
          const isSeen = (section) => section.checkVisibility({ opacityProperty: true }) && section.offsetHeight > 0;
          const error = site?.querySelector(':scope > [data-design-error]');
          const hasPage = [...(site?.querySelectorAll('section') ?? [])].some(isSeen);
          const state = [
            seen.phase,
            hasPage ? 'page' : 'BLANK',
            site ? 'site' : `no site: ${box?.querySelector('[data-drawing]')?.textContent.trim()}`,
            error?.textContent ?? '',
          ].join(' | ');
          if (!hasPage && !seen.blank.includes(state)) seen.blank.push(state);
          if (error?.previousElementSibling.checkVisibility()) seen.notes += 1;
          if (seen.states.at(-1) !== state) seen.states.push(state);
          requestAnimationFrame(record);
        };
        record();
      }, FRAME);
      const stays = () => canvas.evaluate(() => window.stays);
      const step = async (gate) => {
        await canvas.evaluate((phase) => (window.stays.phase = phase), gate);
        await writeFile(gateOf(gate), '');
      };
      const shot = async (label) => {
        if (!shotDir) return;
        await mkdir(shotDir, { recursive: true });
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(shotDir, `${id}-${label}.png`) });
      };
      const arrived = {
        throws: async () =>
          (await stays()).states.some((state) => state.startsWith('throws') && /undefined/u.test(state)),
        written: () => true,
        refused: async () => (await readFile(process.env['FAKE_AGENT_TURN_LOG'], 'utf8')).includes(refusal),
      };
      for (const [gate, hasArrived] of Object.entries(arrived)) {
        await step(gate);
        await waitFor(hasArrived, `what follows ${gate}`, 90_000);
        await page.waitForTimeout(2 * GAP);
        await shot(gate);
      }
      const chip = page.locator(`[data-chip="${FRAME}"]`);
      const mark = await chip.locator('[data-in-work]').allInnerTexts();
      await step('repaired');
      await waitFor(
        () => canvas.locator(`[data-design-host="${FRAME}"] [data-finished]`).count(),
        'the repaired page',
        60_000,
      );
      await waitFor(async () => !(await chip.locator('[data-in-work]').count()), 'the mark goes', 90_000);
      const { blank, notes, states } = await stays();
      t.diagnostic(JSON.stringify(states, null, 1));
      assert.deepEqual([blank, notes, mark], [[], 0, ['in Arbeit']]);
    },
  );

const FAULTS = {
  a: { added: '<et-buton>Los</et-buton>', member: '', shown: /<et-buton> ist kein SDK-Element/u },
  b: { added: '<p>{{ late.id }}</p>', member: '\n  late?: { id: string };', shown: null },
};

for (const id of ['kaffee-shop', 'lagerleitstand'])
  test(
    `${id}: a finished page that stays wrong after its repair goes, and only the good page is offered`,
    { timeout: 240_000 },
    async (t) => {
      const read = (ending) => readFile(join(splitPages, id, ROUND, `seite.${ending}`), 'utf8');
      const [html, css, drawn] = await Promise.all(['html', 'css', 'component.ts'].map(read));
      const gates = await mkdtemp(join(tmpdir(), 'studio-page-wrong-gates-'));
      t.after(() => rm(gates, { recursive: true, force: true }));
      const [good, ends] = ['good', 'ends'].map((name) => join(gates, name));
      const cut = html.indexOf('</section>') + '</section>'.length;
      const script = Object.entries(FAULTS).flatMap(([variant, { added, member }]) => {
        const [style, source, template] = ['css', 'component.ts', 'html'].map((end) => `${ROUND}/${variant}.${end}`);
        const body = drawn.replace(/export class \w+ \{/u, `$&${member}`);

        return [
          {
            when: ['Studio runs one session per variant', `id \`${variant}\``],
            steps: [
              { starts: [style, source], files: { [style]: css, [source]: body } },
              { gate: good, stream: { file: template, text: html.slice(0, cut), isFirst: true } },
              { gate: ends, stream: { file: template, text: html.slice(cut) + added, isLast: true } },
              { starts: [template], files: { [template]: html + added } },
            ],
            say: 'Fertig.',
          },
          { when: [`${variant}.html`], say: 'Fertig.' },
        ];
      });
      const { page } = await studioOf(t, { id, base: '@ethlete/components', script });
      await page.evaluate(
        (key) => window.studioV3.send({ key, productId: key, step: 'startseite', text: 'Zeichne die Startseite.' }),
        id,
      );
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      await writeFile(good, '');
      const frames = Object.keys(FAULTS).map((variant) => `r1:${variant}:desktop`);
      const canvas = await waitFor(async () => {
        const frame = page.frames().find((one) => one.url().includes('canvas.html'));
        const counts = frame && frames.map((one) => frame.locator(`[data-frame-box="${one}"] section`).count());

        return counts && (await Promise.all(counts)).every(Boolean) ? frame : null;
      }, 'the first states');
      await page.waitForTimeout(GAP);
      await writeFile(ends, '');
      for (const frame of frames)
        await waitFor(
          async () => !(await page.locator(`[data-chip="${frame}"] [data-in-work]`).count()),
          `the mark of ${frame} goes`,
          120_000,
        );
      const stateOf = (frame) =>
        canvas.evaluate((one) => {
          const box = document.querySelector(`[data-frame-box="${one}"]`);
          const isSeen = (section) => section.checkVisibility({ opacityProperty: true }) && section.offsetHeight > 0;

          return {
            error: box?.querySelector('[data-design-error]')?.textContent.trim() ?? null,
            sections: [...(box?.querySelectorAll('section') ?? [])].filter(isSeen).length,
          };
        }, frame);
      await page.waitForTimeout(2 * GAP);
      const states = await Promise.all(frames.map(stateOf));
      t.diagnostic(JSON.stringify(states));
      if (shotDir) {
        await mkdir(shotDir, { recursive: true });
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(shotDir, `${id}-wrong.png`) });
      }
      for (const at of Object.keys(FAULTS).keys()) {
        assert.equal(states[at].sections, 0, frames[at]);
      }
      const markIn = (variant) => page.locator(`[data-chip="r1:${variant}:desktop"]`).getByText('Empfehlung').count();
      assert.deepEqual(await Promise.all(['a', 'c'].map(markIn)), [0, 0], 'a single page needs no mark');
      const lines = await page.locator('body').innerText();
      assert.match(lines, /Eine Seite ist fertig: „Entwurf 3“\./u);
      assert.match(lines, /„Entwurf 1“ und „Entwurf 2“ sind nicht dabei, weil die Entwürfe nicht gelungen sind\./u);
      assert.equal(await page.locator('[data-chip="r1:a:desktop"]').count(), 0, 'the failed page is gone');
      const seen = [page.locator('et-chat-panel'), page.locator('et-canvas'), canvas.locator('body')];
      const announced = (await Promise.all(seen.map((part) => part.innerText()))).join('\n');
      assert.doesNotMatch(announced, /Fehler|trotzdem|Nimm eine andere/u);
      const turns = await readFile(process.env['FAKE_AGENT_TURN_LOG'], 'utf8');
      assert.match(turns, FAULTS.a.shown, 'the agent gets the finding for its repair');
    },
  );
