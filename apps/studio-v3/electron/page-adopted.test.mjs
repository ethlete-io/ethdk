import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { completeJsonlLines } from './jsonl-lines.mjs';

const source = process.env['STUDIO_V3_ADOPTED_CASE'];
const shots = process.env['STUDIO_V3_ADOPTED_SHOTS'];
const port = Number(process.env['STUDIO_V3_PORT'] ?? 4641);
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const fakeAgentOf = ({ start, turnsLog, sammlung }) => `#!/usr/bin/env node
const { appendFileSync, copyFileSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const fixture = (name) => join(${JSON.stringify(fixtures)}, name);
let turnCount = 0;
process.stdin.on('data', (chunk) => {
  for (const line of chunk.toString().split('\\n').filter(Boolean)) {
    const text = JSON.parse(line).message.content;
    appendFileSync(${JSON.stringify(turnsLog)}, JSON.stringify({ text }) + '\\n');
    if (text.includes('Zeichne die Startseite')) {
      copyFileSync(fixture('tomflix-layouts-round.json'), join(${JSON.stringify(start)}, 'layouts-round-1.json'));
    }
    if (text.includes('Zeichne die Sammlung mit Kopf')) {
      require('node:fs').mkdirSync(${JSON.stringify(sammlung)}, { recursive: true });
      copyFileSync(fixture('tomflix-sammlung-frame-round.json'), join(${JSON.stringify(sammlung)}, 'layouts-round-2.json'));
    } else if (text.includes('Zeichne die Sammlung') || text.includes('Bau die Seite Sammlung.')) {
      require('node:fs').mkdirSync(${JSON.stringify(sammlung)}, { recursive: true });
      copyFileSync(fixture('tomflix-sammlung-round.json'), join(${JSON.stringify(sammlung)}, 'layouts-round-1.json'));
    }
    if (text.includes('(Abschnitt serien)')) {
      copyFileSync(fixture('tomflix-serien-round.json'), join(${JSON.stringify(start)}, 'serien-round-1.json'));
    }
    if (text.includes('(Abschnitt kopf)')) {
      copyFileSync(fixture('tomflix-kopf-round.json'), join(${JSON.stringify(start)}, 'kopf-round-1.json'));
    }
    if (text.includes('Schreibe unaufgefordert')) {
      copyFileSync(fixture('tomflix-serien-round.json'), join(${JSON.stringify(start)}, 'serien-round-1.json'));
    }
    if (text.includes('Schreibe Bereichswechsel')) {
      const round = JSON.parse(readFileSync(fixture('tomflix-serien-round.json'), 'utf8'));
      for (const alternative of round.alternatives) alternative.section.area = 'top';
      writeFileSync(join(${JSON.stringify(start)}, 'serien-round-2.json'), JSON.stringify(round));
    }
    if (text.includes('Abschnitt mit Top 10')) {
      copyFileSync(fixture('tomflix-top10-round.json'), join(${JSON.stringify(start)}, 'new-after-serien-round-1.json'));
    }
    if (text.includes('Beide Runden')) {
      copyFileSync(fixture('tomflix-serien-round.json'), join(${JSON.stringify(start)}, 'serien-round-2.json'));
      const added = JSON.parse(readFileSync(fixture('tomflix-top10-round.json'), 'utf8'));
      added.alternatives.forEach((alternative, index) => {
        alternative.section.id = 'extra-' + index;
        alternative.section.name = 'Extra ' + index;
      });
      writeFileSync(join(${JSON.stringify(start)}, 'new-after-serien-round-2.json'), JSON.stringify(added));
    }
    const messageId = 'msg_turn_' + (turnCount += 1);
    const emit = (value) => process.stdout.write(JSON.stringify(value) + '\\n');
    emit({ type: 'stream_event', event: { type: 'message_start', message: { id: messageId } } });
    emit({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } } });
    emit({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Erledigt, Zug ' + turnCount + '.' } } });
    emit({ type: 'assistant', message: { id: messageId, content: [{ type: 'text', text: 'Erledigt, Zug ' + turnCount + '.' }] } });
    emit({ type: 'result', subtype: 'success', is_error: false, result: 'Erledigt' });
  }
});
setInterval(() => undefined, 1000);
`;

const clearOfFloating = async (root, frameId) =>
  root.locator(`[data-frame-id="${frameId}"]`).evaluate((site) => {
    const floating = [...site.querySelectorAll('[data-page-area="floating"]')].map((box) =>
      box.getBoundingClientRect(),
    );
    const firstText = (area) => {
      const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const rect = range.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) return { text: node.textContent.trim().slice(0, 30), rect };
      }
      return null;
    };
    const texts = [...site.querySelectorAll('[data-page-area]:not([data-page-area="floating"])')]
      .map((area) => ({ area: area.dataset.pageArea, ...firstText(area) }))
      .filter((entry) => entry.rect);
    const overlaps = texts.flatMap((entry) =>
      floating.map((box) => ({
        area: entry.area,
        text: entry.text,
        overlap: Math.min(box.bottom, entry.rect.bottom) - Math.max(box.top, entry.rect.top),
        pill: { top: box.top, bottom: box.bottom },
        textTop: entry.rect.top,
      })),
    );

    return { floating: floating.length, overlaps };
  });

const assertClearOfFloating = async (root, label) => {
  for (const frameId of ['page:desktop', 'page:phone']) {
    const result = await clearOfFloating(root, frameId);
    console.log(`B1887 ${label} ${frameId}: ${JSON.stringify(result)}`);
    assert.ok(result.floating > 0, `${label} ${frameId} shows the floating part`);
    for (const entry of result.overlaps) {
      assert.ok(
        entry.overlap <= 0,
        `${label} ${frameId}: the floating part covers the first text of ${entry.area} ("${entry.text}") by ${entry.overlap}px`,
      );
    }
  }
};

const say = async (page, text) => {
  const input = page.locator('et-chat-panel textarea').last();
  await input.fill(text);
  await input.press('Enter');
};

test(
  'the picked start page is done without a section walk; a section the person names gets its own round',
  { skip: !source, timeout: 420_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-adopted-'));
    const project = join(dir, 'project');
    const bin = join(dir, 'bin');
    const turnsLog = join(dir, 'turns.jsonl');
    await cp(source, project, { recursive: true });
    const start = join(project, '.ethlete', 'design', 'tomflix', 'pages', 'start');
    const briefFile = join(project, '.ethlete', 'design', 'tomflix', 'start', 'brief.json');
    const brief = JSON.parse(await readFile(briefFile, 'utf8'));
    await writeFile(briefFile, JSON.stringify({ ...brief, pages: ['Sammlung'] }));
    await rm(start, { recursive: true, force: true });
    await mkdir(start, { recursive: true });
    await mkdir(bin);
    await writeFile(join(bin, 'claude'), fakeAgentOf({ start, turnsLog, sammlung: join(start, '..', 'sammlung') }));
    await chmod(join(bin, 'claude'), 0o755);
    const app = spawn('node', [headless, `--remote-debugging-port=${port + 1000}`], {
      env: {
        ...process.env,
        PATH: `${bin}:${dirname(process.execPath)}:${process.env.PATH}`,
        XDG_CONFIG_HOME: join(dir, 'config'),
        CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
        CODEX_HOME: join(dir, 'codex-config'),
        STUDIO_V3_PROJECT: project,
        STUDIO_V3_PORT: String(port),
      },
      stdio: 'ignore',
      detached: true,
    });
    t.after(async () => {
      await Promise.resolve()
        .then(() => process.kill(-app.pid, 'SIGTERM'))
        .catch(() => undefined);
      await rm(dir, { recursive: true, force: true });
    });
    const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${port + 1000}`), 'CDP');
    t.after(() => browser.close().catch(() => undefined));
    const page = await waitFor(
      async () =>
        browser
          .contexts()
          .flatMap((context) => context.pages())
          .find((candidate) => candidate.url().startsWith('http')),
      'Studio window',
    );
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /tomflix/i })
      .first()
      .click();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const turns = async () =>
      completeJsonlLines(await readFile(turnsLog, 'utf8').catch(() => '')).map((line) => line.text);
    const canvas = () => page.frames().find((candidate) => candidate.url().includes('canvas.html'));

    await say(page, 'Zeichne die Startseite.');
    const root = await waitFor(async () => {
      const frame = canvas();

      return frame && (await frame.locator('[data-frame-box="r1:pille:desktop"]').count()) ? frame : null;
    }, 'layout variants');
    assert.equal(await page.getByText('Nothing to show').count(), 0, 'no empty-tree filler text before the pick');
    assert.equal(
      await page.getByRole('button', { name: 'Teile', exact: true }).count(),
      0,
      'no Teile group while there are no parts',
    );
    assert.equal(
      await page.getByText('Frischling', { exact: false }).count(),
      0,
      'no stale greeting after the first turn',
    );
    assert.equal(await page.getByText('Erledigt, Zug 1.').count(), 1, 'the first turn shows its own reply once');
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1884-chat.png') });
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1883-explorer.png') });
    const pill = root.locator('[data-frame-box="r1:pille:desktop"]');
    const pillBox = await pill.boundingBox();
    await page.mouse.click(pillBox.x + pillBox.width / 2, pillBox.y + pillBox.height / 2);
    await page.getByRole('button', { name: 'Übernehmen' }).click({ timeout: 15_000 });
    await waitFor(
      () => root.locator('[data-frame-id="page:desktop"] [data-section-id="serien"]').count(),
      'picked page',
    );
    await waitFor(
      async () => (await turns()).some((text) => text.includes('Startseite „Schwebende Pille“ übernommen.')),
      'adopt event sent to the agent',
    );
    const startNode = page.locator('[role="treeitem"]').filter({ hasText: 'Startseite' }).first();
    await waitFor(async () => /Fertig/u.test(await startNode.innerText()), 'Startseite shows Fertig');
    const files = await readdir(start);
    assert.deepEqual(
      files.filter((file) => /-round-\d+\.json$/u.test(file) && !file.startsWith('layouts-')),
      [],
      'no section round',
    );
    assert.ok(!files.includes('walk.json'), 'no walk file');
    const sections = page.locator('[role="treeitem"][aria-level="2"]');
    assert.ok((await sections.count()) >= 7, 'every section is listed');
    assert.equal(await sections.and(page.locator('[aria-disabled="true"]')).count(), 0, 'no section is greyed');
    await page.waitForTimeout(1500);
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1879-3a-adopted.png') });

    const before = JSON.parse(await readFile(join(start, 'page.json'), 'utf8'));
    await say(page, 'Schreibe unaufgefordert eine Runde für Serien.');
    await waitFor(
      async () =>
        (await turns()).some(
          (text) => text.includes('serien-round-1.json ist ungültig') && text.includes('keinen Abschnitt genannt'),
        ),
      'the agent hears the refusal of the unasked round',
    );
    await page.waitForTimeout(1500);
    assert.equal(
      await root.locator('[data-frame-box^="section:serien:r1:"]').count(),
      0,
      'no frames for an unasked round',
    );
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1879-3b1-refused.png') });
    await sections.filter({ hasText: 'Serien' }).first().click();
    await say(page, 'Mach die Serien größer.');
    await waitFor(
      async () => (await turns()).some((text) => text.includes('(Abschnitt serien)')),
      'message names the section',
    );
    await waitFor(() => root.locator('[data-frame-box^="section:serien:r1:"]').count(), 'Serien variants');
    for (const id of ['breit', 'raster']) {
      assert.equal(await root.locator(`[data-frame-box="section:serien:r1:${id}:desktop"]`).count(), 1, id);
    }
    await page.waitForTimeout(1500);
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1879-3a-round.png') });

    await say(page, 'Schreibe Bereichswechsel für Serien.');
    await waitFor(
      async () =>
        (await turns()).some(
          (text) => text.includes('serien-round-2.json ist ungültig') && text.includes('ändert "area"'),
        ),
      'the agent hears the refusal of the area change',
    );
    await page.waitForTimeout(1000);
    assert.equal(
      await root.locator('[data-frame-box^="section:serien:r2:"]').count(),
      0,
      'no frames for the area change',
    );

    const wide = root.locator('[data-frame-box="section:serien:r1:breit:desktop"]');
    await wide.scrollIntoViewIfNeeded();
    const wideBox = await wide.boundingBox();
    await page.mouse.click(wideBox.x + wideBox.width / 2, wideBox.y + Math.min(wideBox.height / 2, 40));
    await page.getByRole('button', { name: 'Übernehmen' }).click({ timeout: 15_000 });
    const after = await waitFor(async () => {
      const written = JSON.parse(await readFile(join(start, 'page.json'), 'utf8'));

      return JSON.stringify(written) !== JSON.stringify(before) ? written : null;
    }, 'page.json with the picked Serien');
    const index = before.sections.findIndex((section) => section.id === 'serien');
    assert.notDeepEqual(after.sections[index], before.sections[index], 'Serien changed');
    assert.equal(after.sections[index].area ?? null, before.sections[index].area ?? null);
    assert.equal(after.sections[index].anchor ?? null, before.sections[index].anchor ?? null);
    assert.deepEqual(
      after.sections.filter((_, other) => other !== index),
      before.sections.filter((_, other) => other !== index),
      'the other sections stay',
    );
    assert.deepEqual(
      { ...after, sections: null },
      { ...before, sections: null },
      'the page outside its sections stays',
    );

    await sections.filter({ hasText: 'Serien' }).first().click();
    await say(page, 'Darunter ein Abschnitt mit Top 10');
    await waitFor(() => root.locator('[data-frame-box^="new:serien:r1:"]').count(), 'Top 10 alternatives');
    for (const id of ['liste', 'raster']) {
      assert.equal(await root.locator(`[data-frame-box="new:serien:r1:${id}:desktop"]`).count(), 1, id);
    }
    const heading = await page.locator('[data-row="round-new-1"]').textContent();
    assert.match(heading ?? '', /Neuer Abschnitt nach Serien/, 'the round is titled as a new section after Serien');
    assert.doesNotMatch(heading ?? '', /^\s*Runde 1 · Serien\s*$/, 'not titled like a change of Serien');
    await page.waitForTimeout(1500);
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1879-3b3-round.png') });
    const listed = root.locator('[data-frame-box="new:serien:r1:liste:desktop"]');
    await listed.scrollIntoViewIfNeeded();
    const listedBox = await listed.boundingBox();
    await page.mouse.click(listedBox.x + listedBox.width / 2, listedBox.y + Math.min(listedBox.height / 2, 40));
    await page.getByRole('button', { name: 'Übernehmen' }).click({ timeout: 15_000 });
    const inserted = await waitFor(async () => {
      const written = JSON.parse(await readFile(join(start, 'page.json'), 'utf8'));

      return written.sections.some((section) => section.id === 'top-10') ? written : null;
    }, 'page.json with the new section');
    assert.deepEqual(
      inserted.sections.map((section) => section.id),
      [
        ...after.sections.slice(0, index + 1).map((section) => section.id),
        'top-10',
        ...after.sections.slice(index + 1).map((section) => section.id),
      ],
      'the new section sits right after Serien',
    );
    assert.deepEqual(
      inserted.sections.filter((section) => section.id !== 'top-10'),
      after.sections,
      'every other section is unchanged',
    );
    await waitFor(() => sections.filter({ hasText: 'Top 10' }).count(), 'the explorer lists the new section');
    assert.equal(await root.locator('[data-frame-box^="new:serien:r1:"]').count(), 0, 'the round is gone');
    await waitFor(
      () => page.locator('et-chat-panel').getByText('„Top 10“ nach Serien eingefügt.').count(),
      'the event line names the inserted section',
    );
    assert.equal(
      await page.locator('et-chat-panel').getByText('Serien „Nummerierte Liste“ übernommen.').count(),
      0,
      'no line of a changed Serien',
    );
    const changes = JSON.parse(await readFile(join(start, 'changes.json'), 'utf8'));
    assert.ok(!(changes.asked ?? []).includes('serien'), 'serien is no longer asked');
    await page.waitForTimeout(1500);
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1879-3b3-added.png') });

    await sections.filter({ hasText: 'Serien' }).first().click();
    await say(page, 'Beide Runden für Serien');
    await waitFor(
      () =>
        page
          .locator('[data-row="round-2"]')
          .count()
          .then((own) => own && page.locator('[data-row="round-new-2"]').count()),
      'a Serien round and a new-section round of the same number',
    );
    assert.match((await page.locator('[data-row="round-new-2"]').textContent()) ?? '', /Neuer Abschnitt nach Serien/);
    assert.doesNotMatch((await page.locator('[data-row="round-2"]').textContent()) ?? '', /Neuer Abschnitt/);
    await page.locator('[data-row="round-2"] button').click();
    await waitFor(() => root.locator('[data-frame-box="section:serien:r2:breit:desktop"]').count(), 'the Serien round');
    assert.equal(
      await root.locator('[data-frame-box="new:serien:r2:liste:desktop"]').count(),
      1,
      'the new-section round',
    );
    await page.waitForTimeout(1000);
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1879-3b3-both.png') });

    const own = root.locator('[data-frame-box="section:serien:r2:breit:desktop"]');
    await own.scrollIntoViewIfNeeded();
    const ownBox = await own.boundingBox();
    await page.mouse.click(ownBox.x + ownBox.width / 2, ownBox.y + Math.min(ownBox.height / 2, 40));
    await page.getByRole('button', { name: 'Übernehmen' }).click({ timeout: 15_000 });
    await waitFor(
      async () => (await root.locator('[data-frame-box^="section:serien:r2:"]').count()) === 0,
      'the Serien round is settled',
    );
    const changed = JSON.parse(await readFile(join(start, 'page.json'), 'utf8'));
    assert.ok(!changed.sections.some((section) => section.id.startsWith('extra-')), 'the Serien pick adds no section');
    assert.equal(
      await root.locator('[data-frame-box="new:serien:r2:liste:desktop"]').count(),
      1,
      'the new-section round stays',
    );
    const stillAsked = JSON.parse(await readFile(join(start, 'changes.json'), 'utf8'));
    assert.ok((stillAsked.asked ?? []).includes('serien'), 'serien stays asked while its new-section round is open');

    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1500);
    const added = root.locator('[data-frame-box="new:serien:r2:liste:desktop"]');
    await added.scrollIntoViewIfNeeded();
    const addedBox = await added.boundingBox();
    await page.mouse.click(addedBox.x + addedBox.width / 2, addedBox.y + Math.min(addedBox.height / 2, 40));
    await page.getByRole('button', { name: 'Übernehmen' }).click({ timeout: 15_000 });
    const final = await waitFor(async () => {
      const written = JSON.parse(await readFile(join(start, 'page.json'), 'utf8'));

      return written.sections.some((section) => section.id === 'extra-0') ? written : null;
    }, 'page.json with the second new section');
    const at = final.sections.findIndex((section) => section.id === 'serien');
    assert.equal(final.sections[at + 1].id, 'extra-0', 'the new section sits right after Serien');
    assert.deepEqual(final.sections[at], changed.sections[at], 'Serien keeps what its own pick wrote');

    const chip = page.getByRole('button', { name: 'Sammlung bauen' });
    await waitFor(() => chip.count(), 'the chip for the further page of the brief');
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1879-4b-chips.png') });
    await chip.click();
    await waitFor(
      async () => (await turns()).some((text) => text.includes('Bau die Seite Sammlung.')),
      'the chip sends the request for the page',
    );
    for (const id of ['raster', 'liste']) {
      await waitFor(() => root.locator(`[data-frame-box="r1:${id}:desktop"]`).count(), `Sammlung variant ${id}`);
      assert.equal(
        await root.locator(`[data-frame-box="r1:${id}:desktop"] [data-section-id="kopf"]`).count(),
        1,
        `${id} shows the start page's pill header`,
      );
    }
    await say(page, 'Zeichne die Sammlung mit Kopf.');
    await waitFor(
      async () =>
        (await turns()).some(
          (text) =>
            text.includes('pages/sammlung/layouts-round-2.json ist ungültig') && text.includes('liegt im Bereich'),
        ),
      'the agent hears the refusal of a frame-area section',
    );
    assert.equal(await root.locator('[data-frame-box="r1:raster:desktop"] [data-section-id="raster"]').count(), 1);
    assert.equal(await root.locator('[data-frame-box="r1:liste:desktop"] [data-section-id="liste"]').count(), 1);
    assert.equal(await root.locator('[data-frame-box="r2:kopf:desktop"]').count(), 0, 'the refused round is not drawn');
    assert.match((await page.locator('[data-row="round-1"]').textContent()) ?? '', /Runde 1 · Sammlung/u);
    assert.match((await page.locator('[data-canvas-header]').innerText()) ?? '', /Tomflix \/\s*Sammlung/u);
    const sammlungNode = page.locator('[role="treeitem"]').filter({ hasText: 'Sammlung' }).first();
    assert.ok(!/Fertig/u.test(await sammlungNode.innerText()), 'Sammlung is not done before the pick');
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1500);
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1879-4a2-variants.png') });
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1879-4b-round.png') });

    const liste = root.locator('[data-frame-box="r1:liste:desktop"]');
    await liste.scrollIntoViewIfNeeded();
    const listeBox = await liste.boundingBox();
    await page.mouse.click(listeBox.x + listeBox.width / 2, listeBox.y + Math.min(listeBox.height / 2, 40));
    await page.getByRole('button', { name: 'Übernehmen' }).click({ timeout: 15_000 });
    await waitFor(async () => /Fertig/u.test(await sammlungNode.innerText()), 'Sammlung shows Fertig');
    await waitFor(
      async () => (await turns()).some((text) => text.includes('Sammlung „Liste mit Filter“ übernommen.')),
      'the agent hears which page was picked',
    );
    await waitFor(
      () => root.locator('[data-frame-id="page:desktop"] [data-section-id="liste"]').count(),
      'picked Sammlung page',
    );
    assert.equal(
      await root.locator('[data-frame-id="page:desktop"] [data-section-id="kopf"]').count(),
      1,
      'the Sammlung page shows the start page header',
    );
    await assertClearOfFloating(root, 'Sammlung');
    if (shots) {
      await root.locator('[data-frame-box="page:desktop"]').screenshot({ path: join(shots, 'v3-b1887-desktop.png') });
      await root.locator('[data-frame-box="page:phone"]').screenshot({ path: join(shots, 'v3-b1887-phone.png') });
    }
    assert.equal(
      await page.getByRole('button', { name: 'Sammlung bauen' }).count(),
      0,
      'no chip is left after the pick',
    );
    const stored = JSON.parse(await readFile(join(start, '..', 'sammlung', 'page.json'), 'utf8'));
    assert.deepEqual(
      stored.sections.map((section) => section.id),
      ['filter', 'liste'],
      'the Sammlung page stores only its main sections',
    );

    await startNode.click();
    await waitFor(
      () => root.locator('[data-frame-id="page:desktop"] [data-section-id="serien"]').count(),
      'the start page is shown again',
    );
    await assertClearOfFloating(root, 'Startseite');
    await sections.filter({ hasText: 'Kopfzeile' }).first().click();
    await say(page, 'Mach die Kopfzeile breiter.');
    const balken = await waitFor(async () => {
      const box = root.locator('[data-frame-box="section:kopf:r1:balken:desktop"]');

      return (await box.count()) ? box : null;
    }, 'Kopfzeile variants');
    await balken.scrollIntoViewIfNeeded();
    const balkenBox = await balken.boundingBox();
    await page.mouse.click(balkenBox.x + balkenBox.width / 2, balkenBox.y + Math.min(balkenBox.height / 2, 40));
    await page.getByRole('button', { name: 'Übernehmen' }).click({ timeout: 15_000 });
    await waitFor(async () => {
      const written = JSON.parse(await readFile(join(start, 'page.json'), 'utf8'));

      return written.sections.find((section) => section.id === 'kopf')?.html.includes('kopf-balken');
    }, 'the start page stores the new header');
    await sammlungNode.click();
    await waitFor(
      () => root.locator('[data-frame-id="page:desktop"] [data-section-id="liste"]').count(),
      'the Sammlung page is shown again',
    );
    await waitFor(
      async () =>
        /Suche/u.test(
          await root.locator('[data-frame-id="page:desktop"] [data-section-id="kopf"]').first().innerText(),
        ),
      'the Sammlung frame shows the new header of the start page',
    );
    assert.equal(
      await sections.filter({ hasText: 'Kopfzeile' }).count(),
      1,
      'the explorer lists the header only under Startseite',
    );
    await page.waitForTimeout(1500);
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1879-4a2-shared.png') });
  },
);
