import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { pagesWithBausteine } from './bausteine.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { startStateOf } from './product-state.mjs';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { caseDir } from './fixtures/case-dir.mjs';

const source = caseDir('STUDIO_V3_ADOPTED_CASE');
const shots = process.env['STUDIO_V3_ADOPTED_SHOTS'];
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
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
const { appendFileSync, cpSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const fixture = (name) => join(${JSON.stringify(fixtures)}, name);
let turnCount = 0;
process.stdin.on('data', (chunk) => {
  for (const line of chunk.toString().split('\\n').filter(Boolean)) {
    const text = JSON.parse(line).message.content;
    appendFileSync(${JSON.stringify(turnsLog)}, JSON.stringify({ text }) + '\\n');
    if (text.includes('Zeichne die Startseite')) {
      cpSync(fixture('tomflix-free-round'), join(${JSON.stringify(start)}, 'layouts-round-1'), { recursive: true });
    }
    if (text.includes('(Abschnitt regale)')) {
      cpSync(fixture('tomflix-serien-round'), join(${JSON.stringify(start)}, 'regale-round-1'), { recursive: true });
    }
    if (text.includes('Bau die Seite Sammlung.')) {
      mkdirSync(${JSON.stringify(sammlung)}, { recursive: true });
      cpSync(fixture('tomflix-sammlung-round'), join(${JSON.stringify(sammlung)}, 'layouts-round-1'), { recursive: true });
    }
    const messageId = 'msg_turn_' + (turnCount += 1);
    const turn = turnCount;
    const emit = (value) => process.stdout.write(JSON.stringify(value) + '\\n');
    emit({ type: 'stream_event', event: { type: 'message_start', message: { id: messageId } } });
    emit({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } } });
    emit({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Erledigt, Zug ' + turn + '.' } } });
    emit({ type: 'assistant', message: { id: messageId, content: [{ type: 'text', text: 'Erledigt, Zug ' + turn + '.' }] } });
    emit({ type: 'result', subtype: 'success', is_error: false, result: 'Erledigt' });
  }
});
setInterval(() => undefined, 1000);
`;

const say = async (page, text) => {
  const chat = page.locator('et-chat-panel');
  await chat.locator('textarea').last().fill(text);
  await chat.getByRole('button', { name: 'Senden', exact: true }).click({ timeout: 60_000 });
};

const SECTION_REFUSAL = 'Die Startseite ist eine freie Seite: Abschnitte einzeln ändern kommt später.';
const PAGES_REFUSAL = 'Weitere Seiten auf einer freien Startseite kommen später.';

const appOf = ({ dir, project, bin }) =>
  spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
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

const studioPageOf = async () => {
  const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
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

  return { browser, page, canvas: () => page.frames().find((candidate) => candidate.url().includes('canvas.html')) };
};

/** The html of the start page with every Baustein in its place, without the attributes that place them. */
const wholeStartHtmlOf = async (folder) => {
  const { page } = await startStateOf(folder);

  return pagesWithBausteine(folder, [{ id: 'start', page }])[0].page.free.html.replace(
    / studio-(?:element|component)-[a-z0-9-]+/gu,
    '',
  );
};

const recordPillHeights = (frame) =>
  frame.evaluate(() => {
    globalThis.pillHeights = [];
    new MutationObserver(() => {
      const height = document.querySelector('[data-frame-box="r1:pille:desktop"]')?.style.height;
      if (height && height !== globalThis.pillHeights.at(-1)) globalThis.pillHeights.push(height);
    }).observe(document, { attributeFilter: ['style'], childList: true, subtree: true });
  });

const adoptedSectionOf = (root, id) =>
  root.locator(
    `et-design-component-site[data-frame-id="page:desktop"][data-ready] [data-free-body] [data-section="${id}"]`,
  );

test(
  'the picked page is split as drawn and shows after a restart; a page picked before the split refuses a section round and a further page',
  { timeout: 420_000 },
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
    let app = appOf({ dir, project, bin });
    t.after(async () => {
      await stopApp(app);
      await rm(dir, { recursive: true, force: true });
    });
    let { browser, page, canvas } = await studioPageOf();
    t.after(() => browser.close().catch(() => undefined));
    const turns = async () =>
      completeJsonlLines(await readFile(turnsLog, 'utf8').catch(() => '')).map((line) => line.text);
    const chatLine = (text) => page.locator('et-chat-panel').getByText(text, { exact: false });

    await recordPillHeights(await waitFor(async () => canvas(), 'the canvas'));
    await say(page, 'Zeichne die Startseite.');
    const root = await waitFor(async () => {
      const frame = canvas();

      return frame && (await frame.locator('[data-frame-box="r1:pille:desktop"]').count()) ? frame : null;
    }, 'layout variants');
    const pillSource = join(start, 'layouts-round-1', 'pille.component.ts');
    await mkdir(join(start, 'shared'), { recursive: true });
    await writeFile(join(start, 'shared', 'headline.ts'), "export const HEADLINE = 'Hallo';\n");
    await writeFile(
      join(start, 'layouts-round-1', 'helper.ts'),
      'export const shout = (text: string) => text.toUpperCase();\n',
    );
    const scaffolded = await waitFor(() => readFile(pillSource, 'utf8'), 'the scaffolded variant source');
    await writeFile(
      pillSource,
      scaffolded
        .replace(
          'import { Component',
          "import { HEADLINE } from '../shared/headline';\nimport { shout } from './helper';\nimport { Component",
        )
        .replace(/\{\s*\}\s*$/u, '{\n  protected readonly marker = shout(HEADLINE);\n}\n'),
    );
    const pill = root.locator('[data-frame-box="r1:pille:desktop"]');
    const pillBox = await pill.boundingBox();
    await page.mouse.click(pillBox.x + pillBox.width / 2, pillBox.y + pillBox.height / 2);
    await page.getByRole('button', { name: 'Übernehmen' }).waitFor({ timeout: 15_000 });
    await waitFor(() => pill.locator('[data-ready]').count(), 'the picked variant is drawn');
    const pillHeights = await root.evaluate(() => globalThis.pillHeights);
    assert.ok(pillHeights.length, 'the frame heights were recorded');
    assert.ok(!pillHeights.includes('0px'), `the frame collapsed before its page was drawn: ${pillHeights.join(', ')}`);
    await page.getByRole('button', { name: 'Übernehmen' }).click({ timeout: 15_000 });
    await waitFor(() => adoptedSectionOf(root, 'regale').count(), 'picked free page in the canvas');
    await waitFor(
      async () => (await turns()).some((text) => text.includes('Startseite „Schwebende Pille“ übernommen.')),
      'adopt event sent to the agent',
    );
    const adoptedSource = await waitFor(() => readFile(join(start, 'page.component.ts'), 'utf8'), 'the adopted source');
    assert.match(adoptedSource, /import \{ HEADLINE \} from '\.\/shared\/headline';/u);
    assert.match(adoptedSource, /import \{ shout \} from '\.\/helper';/u);
    assert.match(await readFile(join(start, 'helper.ts'), 'utf8'), /shout/u, 'the helper is copied next to the page');
    const round = join(fixtures, 'tomflix-free-round');
    assert.deepEqual(JSON.parse(await readFile(join(start, 'page.json'), 'utf8')), { free: true, split: true });
    assert.equal(await wholeStartHtmlOf(join(start, '..', '..')), await readFile(join(round, 'pille.html'), 'utf8'));
    const startNode = page.locator('[role="treeitem"]').filter({ hasText: 'Startseite' }).first();
    await waitFor(async () => /Fertig/u.test(await startNode.innerText()), 'Startseite shows Fertig');
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1968c-adopted.png') });

    await browser.close().catch(() => undefined);
    await stopApp(app);
    app = appOf({ dir, project, bin });
    ({ browser, page, canvas } = await studioPageOf());
    const again = await waitFor(async () => {
      const frame = canvas();

      return frame && (await adoptedSectionOf(frame, 'regale').count()) ? frame : null;
    }, 'the adopted free page after a restart');
    assert.equal(await adoptedSectionOf(again, 'pille').count(), 1);
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1968c-restart.png') });

    await browser.close().catch(() => undefined);
    await stopApp(app);
    await cp(join(round, 'pille.html'), join(start, 'page.html'));
    await cp(join(round, 'pille.css'), join(start, 'page.css'));
    await writeFile(join(start, 'page.json'), JSON.stringify({ free: true }));
    await rm(join(start, 'page.component.ts'));
    await rm(join(start, '..', '..', 'elements'), { recursive: true });
    await rm(join(start, '..', '..', 'components'), { recursive: true, force: true });
    app = appOf({ dir, project, bin });
    ({ browser, page, canvas } = await studioPageOf());
    const before = await waitFor(async () => {
      const frame = canvas();

      return frame && (await adoptedSectionOf(frame, 'regale').count()) ? frame : null;
    }, 'the page picked before the split');
    assert.deepEqual(JSON.parse(await readFile(join(start, 'page.json'), 'utf8')), { free: true });
    assert.equal(await page.getByRole('button', { name: 'Sammlung bauen' }).count(), 0, 'no chip for a further page');
    const sections = page.locator('[role="treeitem"]');
    await sections.filter({ hasText: 'regale' }).first().click();
    await say(page, 'Mach die Regale größer.');
    await waitFor(() => chatLine(SECTION_REFUSAL).count(), 'the chat line refusing the section round');
    assert.equal(await before.locator('[data-frame-box^="section:regale:"]').count(), 0, 'no frames for the round');

    await say(page, 'Bau die Seite Sammlung.');
    await waitFor(() => chatLine(PAGES_REFUSAL).count(), 'the chat line refusing the further page');
    assert.equal(await before.locator('[data-frame-box^="r1:raster:"]').count(), 0, 'no frames for the further page');
    assert.equal(await chatLine(SECTION_REFUSAL).count(), 1, 'a refusal shows once');
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1968c-refused.png') });
  },
);
