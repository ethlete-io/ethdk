import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { stopApp } from './fixtures/stop-app.mjs';

const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const reply = fileURLToPath(new URL('./fixtures/agent-reply.jsonl', import.meta.url));

const GOOD = '<main data-section="kopf">Willkommen</main>';

const FAILS_ON_LOAD = `import { Component } from '@angular/core';
throw new Error('beim Laden gescheitert');
@Component({
  selector: 'studio-design-variante-a',
  templateUrl: './variante-a.html',
  styleUrl: './variante-a.css',
})
export class Variante {}
`;

const PRODUCTS = [
  {
    id: 'blumenladen',
    name: 'Blumenladen',
    html: `<main data-section="preise">
<b>{{ preise()[1].betrag }}</b>
</main>`,
    fields: { id: 'preise', set: { name: 'Preise', fields: { betrag: 'Betrag' }, rows: [{ betrag: '4' }] } },
    sent: /variante-a\.component\.ts: .*Cannot read properties of undefined.*HTML-Zeile 2: `preise\(\)\[1\]\.betrag`/u,
  },
  {
    id: 'schreinerei',
    name: 'Schreinerei',
    html: GOOD,
    source: FAILS_ON_LOAD,
    sent: /variante-a\.component\.ts: .*beim Laden gescheitert/u,
  },
  { id: 'turnverein', name: 'Turnverein', html: GOOD, sent: null },
];

const productOf = async (design, template, product) => {
  const dir = join(design, product.id);
  await cp(template, dir, { recursive: true });
  await writeFile(join(dir, 'product.json'), JSON.stringify({ name: product.name }));
  if (product.fields) {
    await mkdir(join(dir, 'data'), { recursive: true });
    await writeFile(join(dir, 'data', `${product.fields.id}.json`), JSON.stringify(product.fields.set));
  }
  const start = join(dir, 'pages', 'start');
  await rm(start, { recursive: true, force: true });
  const round = join(start, 'layouts-round-1');
  await mkdir(round, { recursive: true });
  if (product.source) await writeFile(join(round, 'variante-a.component.ts'), product.source);
  for (const variant of ['variante-a', 'variante-b']) {
    await writeFile(join(round, `${variant}.html`), variant === 'variante-a' ? product.html : GOOD);
    await writeFile(join(round, `${variant}.css`), '');
    await writeFile(
      join(round, `${variant}.json`),
      JSON.stringify({ name: variant, why: variant, recommended: false }),
    );
  }
};

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
};

test(
  'a chat message sent while a frame shows an error carries its text to the agent, and the chat does not show it',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-chat-error-'));
    const project = join(dir, 'project');
    await cp(checkedInCase, project, { recursive: true });
    const design = join(project, '.ethlete', 'design');
    const [[name, entry]] = Object.entries(JSON.parse(await readFile(join(design, 'config.json'), 'utf8')).products);
    for (const product of PRODUCTS) await productOf(design, join(design, name), product);
    await rm(join(design, name), { recursive: true, force: true });
    await writeFile(
      join(design, 'config.json'),
      JSON.stringify({ products: Object.fromEntries(PRODUCTS.map(({ id }) => [id, entry])) }),
    );
    const bin = join(dir, 'bin');
    const stdinLog = join(dir, 'stdin.log');
    await mkdir(bin);
    await writeFile(stdinLog, '');
    await writeFile(
      join(bin, 'claude'),
      `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs');
process.stdin.on('data', (chunk) => {
  appendFileSync(${JSON.stringify(stdinLog)}, chunk);
  process.stdout.write(readFileSync(${JSON.stringify(reply)}, 'utf8'));
});
setInterval(() => undefined, 1000);
`,
    );
    await chmod(join(bin, 'claude'), 0o755);
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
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
      await stopApp(app);
      await rm(dir, { recursive: true, force: true });
    });
    const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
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

    for (const product of PRODUCTS) {
      await page.locator('et-select').first().click({ timeout: 90_000 });
      await page
        .locator('et-select-option')
        .filter({ hasText: new RegExp(product.name, 'u') })
        .first()
        .click();
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      await waitFor(async () => {
        const canvas = page.frames().find((candidate) => candidate.url().includes('canvas.html'));
        const site = canvas?.locator('[data-frame-id="r1:variante-a:desktop"]');
        if (!product.sent) return (await site?.innerText({ timeout: 500 }))?.includes('Willkommen');
        const error = await canvas
          ?.locator('[data-design-error="r1:variante-a:desktop"]')
          .textContent({ timeout: 500 });

        // The line of a runtime error arrives after the message.
        return !!error && (!product.fields || error.includes('HTML-Zeile'));
      }, `${product.id} frame`);
      await page.waitForTimeout(500);
      const message = `Bitte mach das fertig (${product.name})`;
      const input = page.locator('et-chat-panel textarea').last();
      await input.fill(message);
      await input.press('Enter');
      const sent = await waitFor(async () => {
        const lines = (await readFile(stdinLog, 'utf8')).split('\n').filter((line) => line.includes(message));

        return lines.length ? JSON.stringify(JSON.parse(lines.at(-1)).message.content) : null;
      }, `${product.id} sent`);
      console.log(sent.slice(-700));
      await page.locator('et-chat-panel').getByText(message, { exact: true }).waitFor({ timeout: 10_000 });
      const chat = await page.locator('et-chat-panel').innerText();
      assert.doesNotMatch(
        chat,
        /Fehler in der gezeigten Ansicht|variante-a\.component|HTML-Zeile|beim Laden gescheitert/u,
      );
      if (product.sent) assert.match(sent.replaceAll('\\n', ' '), product.sent);
      else assert.doesNotMatch(sent, /Fehler in der gezeigten Ansicht/u);
    }
  },
);
