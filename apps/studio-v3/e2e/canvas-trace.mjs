#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const { values: args } = parseArgs({
  options: {
    project: { type: 'string' },
    out: { type: 'string' },
    port: { type: 'string', default: '4797' },
    cycles: { type: 'string', default: '3' },
    frames: { type: 'string', default: '6' },
    invalidations: { type: 'boolean', default: false },
  },
});

if (!args.project || !args.out) {
  console.error(
    'Usage: canvas-trace.mjs --project <dir> --out <dir> [--port 4797] [--cycles 3] [--frames 6] [--invalidations]',
  );
  process.exit(2);
}

await import('../electron/fixtures/agent-free-path.mjs');
const { chromium } = await import('playwright');
const { stopApp } = await import('../electron/fixtures/stop-app.mjs');

const headless = fileURLToPath(new URL('../electron/headless.mjs', import.meta.url));
const out = resolve(args.out);
const port = Number(args.port);
const cycles = Number(args.cycles);
const LONG_TASK_MS = 50;
const CATEGORIES = [
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-devtools.timeline.frame',
  'toplevel',
  'blink',
  'latencyInfo',
];

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const waitFor = async (check, what, ms = 120_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await sleep(300);
  }
};

const replay = async (page, box) => {
  const at = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
  const sweep = async (from, to, steps) => {
    for (let step = 0; step <= steps; step++) {
      const t = step / steps;
      await page.mouse.move(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t);
      await sleep(16);
    }
  };
  for (let cycle = 0; cycle < cycles; cycle++) {
    await sweep(at(0.2, 0.3), at(0.8, 0.7), 30);
    for (const [from, to] of [
      [at(0.5, 0.5), at(0.35, 0.4)],
      [at(0.35, 0.4), at(0.55, 0.55)],
    ]) {
      await page.mouse.move(...from);
      await page.mouse.down();
      await sweep(from, to, 20);
      await page.mouse.up();
      await sleep(120);
    }
    await page.mouse.move(...at(0.5, 0.5));
    for (let step = 0; step < 12; step++) {
      await page.mouse.wheel(step < 6 ? 60 : -60, 0);
      await sleep(16);
    }
    await page.keyboard.down('Control');
    for (let step = 0; step < 8; step++) {
      await page.mouse.wheel(0, step < 4 ? -40 : 40);
      await sleep(16);
    }
    await page.keyboard.up('Control');
    await page.getByRole('button', { name: /Kommentar/ }).click();
    await sweep(at(0.3, 0.3), at(0.7, 0.6), 20);
    await page.getByRole('button', { name: /Bewegen/ }).click();
    await sleep(300);
  }
};

const nearestRank = (values, p) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);

  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
};

const round = (ms) => Math.round(ms * 10) / 10;

const summaryOf = (events) => {
  const mainThreads = new Set(
    events
      .filter((event) => event.ph === 'M' && event.name === 'thread_name' && event.args?.name === 'CrRendererMain')
      .map((event) => `${event.pid}:${event.tid}`),
  );
  const onMain = (event) => mainThreads.has(`${event.pid}:${event.tid}`);
  const styles = events.filter((event) => event.name === 'UpdateLayoutTree' && event.ph === 'X' && onMain(event));
  const styleMs = styles.map((event) => event.dur / 1000);
  const fullPasses = styles.filter((event) => (event.args?.elementCount ?? 0) >= 1000);
  const tasks = events
    .filter((event) => event.name === 'RunTask' && event.ph === 'X' && onMain(event))
    .map((event) => event.dur / 1000)
    .filter((ms) => ms >= LONG_TASK_MS);

  return {
    styleRecalcs: styles.length,
    styleTotalMs: round(styleMs.reduce((sum, ms) => sum + ms, 0)),
    styleMaxMs: round(styleMs.reduce((max, ms) => Math.max(max, ms), 0)),
    fullPasses: fullPasses.length,
    fullPassMs: round(fullPasses.reduce((sum, event) => sum + event.dur / 1000, 0)),
    longTasks: tasks.length,
    longTaskTotalMs: round(tasks.reduce((sum, ms) => sum + ms, 0)),
    longTaskMaxMs: round(tasks.reduce((max, ms) => Math.max(max, ms), 0)),
    longTaskP95Ms: round(nearestRank(tasks, 0.95)),
  };
};

const dir = await mkdtemp(join(tmpdir(), 'studio-canvas-trace-'));
const project = join(dir, 'project');
await cp(resolve(args.project), project, { recursive: true });
await mkdir(out, { recursive: true });
const app = spawn('node', [headless, `--remote-debugging-port=${port + 1000}`], {
  env: {
    ...process.env,
    XDG_CONFIG_HOME: join(dir, 'config'),
    CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
    CODEX_HOME: join(dir, 'codex-config'),
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_PORT: String(port),
    STUDIO_V3_RECORD: '',
  },
  stdio: 'ignore',
  detached: true,
});
let browser = null;
try {
  browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${port + 1000}`), 'CDP');
  const page = await waitFor(
    async () =>
      browser
        .contexts()
        .flatMap((context) => context.pages())
        .find((candidate) => candidate.url().startsWith('http') && !candidate.url().includes('canvas.html')),
    'Studio window',
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  const canvas = () => page.frames().find((candidate) => candidate.url().includes('canvas.html'));
  const frames = Number(args.frames);
  await waitFor(
    async () =>
      (await canvas()?.locator('[data-frame-box] [data-section]').count()) > 0 &&
      (await canvas().locator('[data-frame-box]').count()) >= frames,
    `${frames} frames on the canvas`,
  );
  await sleep(4000);
  const box = await page.locator('iframe[title="Canvas"]').boundingBox();
  await page.screenshot({ path: join(out, 'before-replay.png') });

  const categories = args.invalidations
    ? [
        ...CATEGORIES,
        'disabled-by-default-devtools.timeline.invalidationTracking',
        'disabled-by-default-devtools.timeline.stack',
      ]
    : CATEGORIES;
  await browser.startTracing(page, { categories });
  await replay(page, box);
  await sleep(500);
  const buffer = await browser.stopTracing();
  const trace = JSON.parse(buffer.toString('utf8'));
  const events = Array.isArray(trace) ? trace : trace.traceEvents;
  const summary = { frames: await canvas().locator('[data-frame-box]').count(), cycles, ...summaryOf(events) };
  await writeFile(join(out, 'trace.json'), buffer);
  await writeFile(join(out, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  await page.screenshot({ path: join(out, 'after-replay.png') });
  console.log(JSON.stringify(summary));
} finally {
  await browser?.close().catch(() => undefined);
  await stopApp(app);
  await rm(dir, { recursive: true, force: true });
}
