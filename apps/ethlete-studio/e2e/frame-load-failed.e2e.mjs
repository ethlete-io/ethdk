#!/usr/bin/env node
import {
  appendFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { connect } from 'node:net';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { withStudio } from '../../../tools/scripts/verify-studio-headless.mjs';
import { copyPart } from './copy-part.mjs';

const root = resolve(import.meta.dirname, '../../..');
const args = process.argv.slice(2);
const built = args.includes('--built') ? resolve(args[args.indexOf('--built') + 1]) : undefined;
const valueOf = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const onlyCase = valueOf('--case');
const skipCase = valueOf('--skip-case');

process.env['DE_PORT'] ??= '4478';

const requestLogFile = join(tmpdir(), `studio-frame-load-failed-requests-${process.pid}.jsonl`);

process.env['DE_REQUEST_LOG'] = requestLogFile;

const traceLogFile = join(tmpdir(), `studio-frame-load-failed-trace-${process.pid}.jsonl`);

process.env['DE_TRACE_LOG'] = traceLogFile;

const TRACE_WINDOW_MS = 20000;
const SHOWN_TRACE_LINES = 150;
const SHOWN_DESIGN_REQUESTS = 40;
const SHOWN_LINE_CHARS = 260;

const jsonLinesOf = (file) => {
  try {
    return readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .flatMap((line) => {
        try {
          return [JSON.parse(line)];
        } catch {
          return [];
        }
      });
  } catch {
    return [];
  }
};

const boundedOf = (lines, shown) =>
  lines.length <= shown
    ? lines
    : [
        ...lines.slice(0, shown / 2),
        `  ... ${lines.length - shown} line(s) left out ...`,
        ...lines.slice(lines.length - shown / 2),
      ];

const SYSTEM_VIEW = { systemProduct: 'studio', systemEntry: 'components/zoom-chip' };
const SKETCH_TARGET = 'components/zoom-chip';
const SKETCH_VIEW = { systemProduct: 'studio', systemEntry: `sketch:${SKETCH_TARGET}` };
const SKETCH_MODULE = `/sketches/components-zoom-chip/a/${SKETCH_TARGET}/zoom-chip.ts`;
const UNRELATED_PART = '.ethlete/design/studio/components/error-toast/error-toast.ts';
const FAILED_TIMEOUT_MS = 60000;
const PAGE_TARGET = 'pages/sketches';
const PAGE_SKETCH_VIEW = { systemProduct: 'studio', systemEntry: `sketch:${PAGE_TARGET}` };
const PAGE_VARIANTS = { a: 'red', b: 'green', c: 'blue' };
const DRAWN_TIMEOUT_MS = 180000;
const CHANGE_SETTLE_MS = 1000;
const QUEUED_TIMEOUT_MS = 30000;
const QUEUED_BEFORE_ABANDON = 50;
const SILENT_PAGE = '<!doctype html><html><body></body></html>';

const checkout = mkdtempSync(join(tmpdir(), 'studio-frame-load-failed-e2e-'));

for (const entry of readdirSync(root)) {
  if (entry !== '.ethlete' && entry !== '.git') symlinkSync(join(root, entry), join(checkout, entry));
}

cpSync(join(root, '.ethlete/design'), join(checkout, '.ethlete/design'), { recursive: true });
rmSync(join(checkout, '.ethlete/design/studio/sketches'), { recursive: true, force: true });

const sketchFolder = join(checkout, '.ethlete/design/studio/sketches', SKETCH_TARGET.replace('/', '-'));

mkdirSync(join(sketchFolder, 'a', dirname(SKETCH_TARGET)), { recursive: true });
copyPart(join(checkout, '.ethlete/design/studio', SKETCH_TARGET), join(sketchFolder, 'a', SKETCH_TARGET));
const variantFile = join(sketchFolder, 'a', SKETCH_TARGET, 'zoom-chip.ts');

writeFileSync(variantFile, readFileSync(variantFile, 'utf8').replace('${props.percent} %', '${props.percent} pct'));
writeFileSync(
  join(sketchFolder, 'sketch.json'),
  JSON.stringify({
    target: SKETCH_TARGET,
    targets: [SKETCH_TARGET],
    status: 'ready',
    createdAt: '2026-01-01T00:00:00.000Z',
    rounds: [{ key: 'r1', title: '', note: 'frame-load-failed e2e' }],
    variantInfo: { a: { authors: ['frame-load-failed-e2e'], round: 'r1' } },
  }),
);

const pageSketchFolder = join(checkout, '.ethlete/design/studio/sketches', PAGE_TARGET.replace('/', '-'));

for (const [variant, colour] of Object.entries(PAGE_VARIANTS)) {
  copyPart(join(checkout, '.ethlete/design/studio', PAGE_TARGET), join(pageSketchFolder, variant, PAGE_TARGET));

  const pageFile = join(pageSketchFolder, variant, PAGE_TARGET, 'sketches.ts');

  const source = readFileSync(pageFile, 'utf8');
  const marked = source.replace(/kit \+\s+styles,/, `kit + styles + 'body * { outline: 1px solid ${colour}; }',`);

  if (marked === source) throw new Error(`${pageFile}: no \`kit + styles\` to mark variant ${variant} with`);

  writeFileSync(pageFile, marked);
}
writeFileSync(
  join(pageSketchFolder, 'sketch.json'),
  JSON.stringify({
    target: PAGE_TARGET,
    targets: [PAGE_TARGET],
    status: 'ready',
    createdAt: '2026-01-01T00:00:00.000Z',
    rounds: [{ key: 'r1', title: '', note: 'frame-load-failed e2e' }],
    variantInfo: Object.fromEntries(
      Object.keys(PAGE_VARIANTS).map((variant) => [variant, { authors: ['frame-load-failed-e2e'], round: 'r1' }]),
    ),
  }),
);

const openView = async ({ page, studioUrl }, view) => {
  await page.goto(studioUrl);
  await page.evaluate(
    ({ view, checkout }) => {
      localStorage.clear();
      localStorage.setItem('ethlete-studio.call-view', JSON.stringify({ checkout, ...view }));
    },
    { view, checkout },
  );
  await page.goto(studioUrl);
};

const serverTimelineSince = (staticRequestLog, startedAt) => {
  const staticLines = staticRequestLog
    .filter((entry) => entry.received >= startedAt - 1000 && /\.(js|mjs)$/.test(entry.url))
    .map(
      (entry) =>
        `  +${String(entry.received - startedAt).padStart(6)} ms ${entry.url} received, headers ${entry.headers === null ? '-' : `+${entry.headers - entry.received}`} ms, done ${entry.done === null ? '-' : `+${entry.done - entry.received}`} ms`,
    );

  const designLines = designRequestLines(startedAt);
  const traceLines = designTraceLines(startedAt);

  return [
    ' static server (serves the chunks, runs in this process):',
    ...(staticLines.length ? staticLines : ['  (none)']),
    ' design server, every finished request (a request still open is missing):',
    ...(designLines.length ? boundedOf(designLines, SHOWN_DESIGN_REQUESTS) : ['  (none)']),
    ` design server trace (DE_TRACE_LOG, t<n> is the thread, from ${TRACE_WINDOW_MS} ms before the case):`,
    ...(traceLines.length ? boundedOf(traceLines, SHOWN_TRACE_LINES) : ['  (none)']),
  ];
};
const designRequestLines = (startedAt) =>
  jsonLinesOf(requestLogFile)
    .filter((entry) => Date.parse(entry.start) >= startedAt - 1000)
    .map(
      (entry) =>
        `  +${String(Date.parse(entry.start) - startedAt).padStart(6)} ms ${entry.url.split('?')[0].slice(0, 120)} status ${entry.status} headers after ${entry.head ?? '-'} ms, done after ${entry.ms} ms, ${entry.bytes} bytes, ${entry.open} open at start`,
    );
const designTraceLines = (startedAt) =>
  jsonLinesOf(traceLogFile)
    .filter((entry) => entry.at >= startedAt - TRACE_WINDOW_MS)
    .sort((a, b) => a.at - b.at)
    .map((entry) =>
      `  +${String(entry.at - startedAt).padStart(6)} ms t${entry.thread} ${entry.line}`.slice(0, SHOWN_LINE_CHARS),
    );

const silentFrame = async (context) => {
  const { page, staticRequestLog } = context;
  const isPartFrame = (url) => url.searchParams.has('product') && url.searchParams.has('part');
  const silence = (route) =>
    route.request().resourceType() === 'document'
      ? route.fulfill({ status: 200, contentType: 'text/html', body: SILENT_PAGE })
      : route.continue();

  const startedAt = Date.now();
  const timeline = [];
  const stamp = (text) => timeline.push(`  +${String(Date.now() - startedAt).padStart(6)} ms ${text}`);
  const isTracked = (url) => /\.(js|mjs)$/.test(url.pathname) || url.pathname === '/__design/system';
  const trackedUrl = (request) => {
    const url = new URL(request.url());

    return isTracked(url) ? url.pathname : undefined;
  };
  const onTrackedRequest = (request) => {
    const path = trackedUrl(request);

    if (path) stamp(`request   ${path}`);
  };
  const onTrackedResponse = (response) => {
    const path = trackedUrl(response.request());

    if (path) stamp(`headers   ${path} ${response.status()}`);
  };
  const onTrackedFinished = (request) => {
    const path = trackedUrl(request);

    if (path) stamp(`finished  ${path}`);
  };
  const onTrackedFailed = (request) => {
    const path = trackedUrl(request);

    if (path) stamp(`failed    ${path} ${request.failure()?.errorText ?? ''}`);
  };
  const onConsole = (message) => stamp(`console.${message.type()} ${message.text().slice(0, 300)}`);
  const onPageError = (error) => stamp(`pageerror ${String(error.message ?? error).slice(0, 300)}`);
  const serverTimeline = () => serverTimelineSince(staticRequestLog, startedAt);
  const diagnostics = () =>
    [
      '\n page timeline (ms since case start):',
      ...(timeline.length ? timeline : ['  (nothing)']),
      ...serverTimeline(),
    ].join('\n');
  const seen = { system: null, document: null, documents: 0, server: null };
  const onResponse = (response) => {
    if (seen.system === null && new URL(response.url()).pathname === '/__design/system')
      seen.system = `${response.status()} at ${Date.now() - startedAt} ms`;
  };
  const inFlight = new Map();
  const reasons = { asked: 0, answered: 0 };
  const onRequest = (request) => {
    const url = new URL(request.url());

    inFlight.set(request, { url, at: Date.now() });

    if (!isPartFrame(url)) return;
    if (request.resourceType() !== 'document') {
      reasons.asked++;
      return;
    }
    seen.documents++;
    seen.document ??= Date.now() - startedAt;
    seen.server ??= url.origin;
  };
  const onDone = (request) => {
    const entry = inFlight.get(request);

    inFlight.delete(request);
    if (entry && isPartFrame(entry.url) && request.resourceType() !== 'document') reasons.answered++;
  };
  const pending = () => {
    const now = Date.now();
    const byPath = new Map();

    for (const { url, at } of inFlight.values()) {
      if (seen.server !== null && url.origin !== seen.server) continue;
      const path = isPartFrame(url) ? `${url.pathname}?part` : url.pathname;
      const [count = 0, oldest = 0] = byPath.get(path) ?? [];

      byPath.set(path, [count + 1, Math.max(oldest, now - at)]);
    }

    return [...byPath].map(([path, [count, oldest]]) => `${path} ${count}x oldest ${oldest} ms`).join(', ') || 'none';
  };

  await page.route(isPartFrame, silence);
  page.on('response', onResponse);
  page.on('request', onRequest);
  page.on('requestfinished', onDone);
  page.on('requestfailed', onDone);
  page.on('request', onTrackedRequest);
  page.on('response', onTrackedResponse);
  page.on('requestfinished', onTrackedFinished);
  page.on('requestfailed', onTrackedFailed);
  page.on('console', onConsole);
  page.on('pageerror', onPageError);

  try {
    await openView(context, SYSTEM_VIEW);

    const banner = page.locator('[data-frame-failed]').first();

    try {
      await banner.waitFor({ timeout: FAILED_TIMEOUT_MS });
    } catch {
      const frames = await page.locator('ethlete-canvas-frame').count();

      return {
        ok: false,
        detail: `no failed-load banner for a frame page that sends no frame message: /__design/system ${seen.system ?? 'never answered'}, first part frame page asked at ${seen.document ?? '-'} ms (${seen.documents} asked), ${frames} canvas frames, failed-load reason fetches ${reasons.answered}/${reasons.asked} answered, design server requests in flight: ${pending()}${diagnostics()}`,
      };
    }

    const text = (await banner.textContent())?.replace(/\s+/g, ' ').trim() ?? '';
    const reload = await page.locator('[data-frame-reload]').count();
    const marked = await page.locator('ethlete-canvas-frame[data-load-failed]').count();

    return {
      ok: text.includes('Laden fehlgeschlagen.') && text.includes('keine Frame-Nachricht') && reload > 0 && marked > 0,
      detail: `banner "${text}", reload buttons ${reload}, marked frames ${marked}`,
    };
  } finally {
    page.off('response', onResponse);
    page.off('request', onRequest);
    page.off('requestfinished', onDone);
    page.off('requestfailed', onDone);
    page.off('request', onTrackedRequest);
    page.off('response', onTrackedResponse);
    page.off('requestfinished', onTrackedFinished);
    page.off('requestfailed', onTrackedFailed);
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
    await page.unroute(isPartFrame, silence);
  }
};

const cellsOf = async (page, variant) => {
  const cells = await page.$$(`ethlete-sketch-view [data-shot${variant ? `^="${variant} "` : ''}]`);

  return Promise.all(
    cells.map(async (cell) => {
      const key = (await cell.getAttribute('data-shot')) ?? '';
      const picture = await cell
        .$$eval('img[data-shot-picture]', (images) =>
          images.some((image) => image.complete && image.naturalWidth > 0 && !image.classList.contains('hidden')),
        )
        .catch(() => false);
      const frame = await (await cell.$('iframe[data-painted]'))?.contentFrame();
      const text = (await frame?.evaluate(() => (document.body?.innerText ?? '').trim()).catch(() => '')) ?? '';
      const failed = text.startsWith('design-explore:');

      const state = await cell.evaluate((element) => {
        const image = element.querySelector('img[data-shot-picture]');
        const frames = element.querySelectorAll('iframe').length;

        return `${image ? (image.classList.contains('hidden') ? 'picture failed' : image.complete ? 'picture empty' : 'picture loading') : 'no picture'}, ${frames} frame(s)`;
      });

      return {
        key,
        failed,
        error: failed ? text.split('\n').at(-1) : '',
        drawn: !failed && (picture || !!text),
        state,
      };
    }),
  );
};

const drawnCells = async (page, { variant, timeout, rows = [], failedSettles = true }) => {
  const deadline = Date.now() + timeout;
  const settled = (cells) =>
    cells.length > 0 &&
    cells.every((cell) => cell.drawn || (failedSettles && cell.failed)) &&
    rows.every((row) => cells.some((cell) => cell.key.startsWith(`${row} `)));
  let cells = await cellsOf(page, variant);

  while (Date.now() < deadline && !settled(cells)) {
    await page.waitForTimeout(1000);
    cells = await cellsOf(page, variant);
  }

  return cells;
};

const sketchFrameLabel = (href) => {
  const params = URL.parse(href)?.searchParams ?? new URLSearchParams();

  return `variant ${params.get('variant') ?? 'a'} state ${params.get('state') ?? '?'} retry ${params.get('retry') ?? '0'}`;
};

const sketchServerEvidence = (startedAt) => {
  const trace = jsonLinesOf(traceLogFile).sort((a, b) => a.at - b.at);
  const listings = trace.filter(({ at, line }) => at >= startedAt && line.startsWith('http /__design/sketches '));
  const warmups = trace.filter(({ line }) => /^(warm-ups start|phase warm-part-modules|warm open points)\b/.test(line));

  return [
    ...(listings.length ? listings : [{ line: '/__design/sketches has no server trace in this case' }]),
    ...(warmups.length ? warmups : [{ line: 'warm-ups have no server trace' }]),
  ];
};

const failedSketchModule = async (context) => {
  const { page } = context;
  const isSketchModule = (url) => url.pathname.endsWith(SKETCH_MODULE);
  const variantFrames = 'iframe[data-variant="a"]';
  const startedAt = Date.now();
  const routeHits = [];
  const framesByRequest = new Map();
  const listingResponses = [];
  const onResponse = (response) => {
    if (new URL(response.url()).pathname === '/__design/sketches') {
      listingResponses.push({ at: Date.now(), line: `/__design/sketches browser response ${response.status()}` });
    }
  };
  const fail = (route) => {
    const at = Date.now();
    const request = route.request();
    const frame = request.serviceWorker() ? null : request.frame();
    const attempts = framesByRequest.get(frame) ?? { id: framesByRequest.size + 1, hits: 0 };

    framesByRequest.set(frame, attempts);
    routeHits.push({
      at,
      line: `zoom-chip.ts abort: ${frame ? `${sketchFrameLabel(frame.url())}, Playwright frame ${attempts.id}` : 'service worker'}, handler hit #${++attempts.hits}`,
    });

    return route.abort('failed');
  };

  await page.addInitScript((selector) => {
    if (window !== window.top) return;

    const heights = new Map();

    window.__frameLoadHeightReports = heights;
    window.addEventListener('message', (event) => {
      if (event.data?.type !== 'design-explore:height') return;

      const frame = [...document.querySelectorAll(selector)].find((iframe) => iframe.contentWindow === event.source);

      if (!frame) return;

      const reports = heights.get(frame) ?? {};
      const key = String(event.data.errored === true);
      const report = (reports[key] ??= { at: Date.now(), count: 0 });

      report.count++;
      heights.set(frame, reports);
    });
  }, variantFrames);

  await page.route(isSketchModule, fail);
  page.on('response', onResponse);
  await openView(context, SKETCH_VIEW);

  try {
    await page.locator('[data-sk-render-error]').waitFor({ timeout: FAILED_TIMEOUT_MS });
  } catch {
    await page.unroute(isSketchModule, fail);

    const { mounted, reports } = await page.evaluate((selector) => {
      const frames = [...document.querySelectorAll(selector)];
      const heights = window.__frameLoadHeightReports;
      const all = new Set([...frames, ...heights.keys()]);

      return {
        mounted: frames.length,
        reports: [...all].map((frame) => ({ href: frame.src, heights: heights.get(frame) ?? {} })),
      };
    }, variantFrames);
    const timing = (at) => `${at >= startedAt ? '+' : ''}${at - startedAt} ms`;
    const heightLines = reports.map(({ href, heights }, index) => {
      const messages = Object.entries(heights).map(
        ([errored, { at, count }]) => `errored=${errored} first at ${timing(at)} (${count} message(s))`,
      );

      return `iframe ${index + 1}, ${sketchFrameLabel(href)}: design-explore:height ${messages.join(', ') || 'not seen'}`;
    });
    const diagnostics = [
      `ms relative to the sub-case start; zoom-chip.ts abort handler hits: ${routeHits.length}`,
      ...routeHits.map(({ at, line }) => `${timing(at)} ${line}`),
      ...(heightLines.length ? heightLines : ['no variant iframe observed']),
      ...(listingResponses.length
        ? listingResponses.map(({ at, line }) => `${timing(at)} ${line}`)
        : ['/__design/sketches browser response not seen']),
      ...sketchServerEvidence(startedAt).map(({ at, line }) => (at === undefined ? line : `${timing(at)} ${line}`)),
    ].map((line) => `DIAG ${line}`);

    return {
      ok: false,
      detail: `no render-error badge for a variant whose module fails to import, ${mounted} variant iframe(s) mounted\n${diagnostics.join('\n')}\n${serverTimelineSince(context.staticRequestLog, startedAt).join('\n')}`,
    };
  } finally {
    page.off('response', onResponse);
  }

  const badge = (await page.locator('[data-sk-render-error] [data-sk-status-button]').getAttribute('aria-label')) ?? '';
  const mergeWhileFailed = await page.locator('[data-sk-row="a"] [data-sk-merge]').count();
  const failedFrames = async () => {
    const frames = await Promise.all((await page.$$(variantFrames)).map((frame) => frame.contentFrame()));
    const texts = await Promise.all(
      frames.map((frame) => frame?.evaluate(() => document.body?.innerText ?? '').catch(() => '') ?? ''),
    );

    return { all: texts.length, failed: texts.filter((text) => text.trim().startsWith('design-explore:')).length };
  };
  const failDeadline = Date.now() + FAILED_TIMEOUT_MS;
  let failedBefore = await failedFrames();

  while (failedBefore.failed < failedBefore.all && Date.now() < failDeadline) {
    await page.waitForTimeout(250);
    failedBefore = await failedFrames();
  }

  await page.unroute(isSketchModule, fail);
  appendFileSync(join(checkout, UNRELATED_PART), '\n');

  let recovered = true;

  try {
    await page.locator('[data-sk-row="a"] [data-sk-merge]').waitFor({ timeout: FAILED_TIMEOUT_MS });
    await page.locator('[data-sk-render-error]').waitFor({ state: 'detached', timeout: FAILED_TIMEOUT_MS });
  } catch {
    recovered = false;
  }

  const after = await drawnCells(page, { variant: 'a', timeout: FAILED_TIMEOUT_MS, failedSettles: false });
  const drawnAfter = after.filter((cell) => cell.drawn).length;

  return {
    ok:
      badge === 'Fehler prüfen' &&
      mergeWhileFailed === 0 &&
      failedBefore.all > 0 &&
      failedBefore.failed === failedBefore.all &&
      recovered &&
      after.length > 0 &&
      drawnAfter === after.length,
    detail: `badge "${badge}", Übernehmen while failed ${mergeWhileFailed}, frames failed ${failedBefore.failed}/${failedBefore.all}, recovered after a change ${recovered}, variant cells drawn after it ${drawnAfter}/${after.length}${
      drawnAfter < after.length
        ? ` (not drawn: ${after
            .filter((cell) => !cell.drawn)
            .map((cell) => `${cell.key} ${cell.failed ? `failed "${cell.error}"` : 'empty'}, ${cell.state}`)
            .join('; ')})`
        : ''
    }`,
  };
};

const everyPageFrameDraws = async (context) => {
  const { page, designPort } = context;
  const listed = await (
    await fetch(`http://[::1]:${designPort}/__design/sketches?product=studio&comparisons=wait`)
  ).json();
  const sketch = listed.sketches.find((candidate) => candidate.target === PAGE_TARGET);
  const unloaded = sketch.targets
    .filter((target) => target.error)
    .map((target) => `${target.variant}: ${target.error}`);

  const drawnTotal = async () => (await (await fetch(`http://[::1]:${designPort}/__design/queue`)).json()).drawnTotal;
  const drawnByListing = await drawnTotal();
  await openView(context, PAGE_SKETCH_VIEW);

  const cells = await drawnCells(page, { timeout: DRAWN_TIMEOUT_MS, rows: Object.keys(PAGE_VARIANTS) });
  const redrawn = (await drawnTotal()) - drawnByListing;
  const drawn = cells.filter((cell) => cell.drawn).length;
  const failed = cells.filter((cell) => cell.failed).map((cell) => `${cell.key}: ${cell.error}`);
  const missing = Object.keys(PAGE_VARIANTS).filter(
    (variant) => !cells.some((cell) => cell.key.startsWith(`${variant} `)),
  );
  const badges = await page.locator('[data-sk-render-error]').count();
  const undrawn = cells.filter((cell) => !cell.drawn && !cell.failed).map((cell) => `${cell.key} (${cell.state})`);

  return {
    ok:
      !redrawn &&
      !unloaded.length &&
      cells.length > 0 &&
      drawn === cells.length &&
      !failed.length &&
      !missing.length &&
      !badges,
    detail: `${drawn}/${cells.length} cells drawn, variants without a cell ${missing.length}${missing.length ? ': ' + missing.join(', ') : ''}, render-error badges ${badges}, failed ${failed.length}${failed.length ? ': ' + failed.slice(0, 4).join('; ') : ''}, unloaded variants ${unloaded.length}${unloaded.length ? ': ' + unloaded.join('; ').slice(0, 300) : ''}, pictures drawn again after the listing compared them ${redrawn}${undrawn.length ? `, undrawn: ${undrawn.slice(0, 8).join('; ')}` : ''}`,
  };
};

let lastQueueAnswerAt;

const designServerPids = () =>
  readdirSync('/proc')
    .filter((entry) => /^\d+$/.test(entry))
    .filter((pid) => {
      try {
        const commandLine = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0');

        return commandLine.includes('design') && commandLine.includes(checkout);
      } catch {
        return false;
      }
    });

const probeListening = (designPort) =>
  new Promise((done) => {
    const socket = connect({ port: designPort, host: '::1' });

    socket.once('connect', () => (socket.destroy(), done('accepts a new connection')));
    socket.once('error', (error) => done(`refuses a new connection (${error.code})`));
  });

const RESET_TAIL_LINES = 8;
const RESET_LINE_CHARS = 200;
const QUEUE_PROBE_TIMEOUT_MS = 10_000;

const descriptorsOf = (pid) => {
  try {
    const limit = /Max open files\s+(\S+)/.exec(readFileSync(`/proc/${pid}/limits`, 'utf8'))?.[1];

    return `${readdirSync(`/proc/${pid}/fd`).length} of ${limit} fds`;
  } catch (error) {
    return `fds unreadable (${error.code})`;
  }
};

const probeQueue = async (designPort) => {
  const startedAt = performance.now();

  try {
    const answer = await (
      await fetch(`http://[::1]:${designPort}/__design/queue`, {
        signal: AbortSignal.timeout(QUEUE_PROBE_TIMEOUT_MS),
      })
    ).json();

    return `a fresh queue poll answers in ${Math.round(performance.now() - startedAt)} ms (${JSON.stringify(answer).slice(0, 200)})`;
  } catch (error) {
    return `a fresh queue poll fails after ${Math.round(performance.now() - startedAt)} ms (${error.cause?.code ?? error.name})`;
  }
};

const describeReset = async (designPort, error, childState) => {
  const pids = designServerPids();
  const status = pids.map((pid) => {
    try {
      const fields = readFileSync(`/proc/${pid}/status`, 'utf8');

      return `pid ${pid} ${/State:\s*(.+)/.exec(fields)?.[1]}, ${/VmRSS:\s*(.+)/.exec(fields)?.[1]}, threads ${
        /Threads:\s*(.+)/.exec(fields)?.[1]
      }, ${descriptorsOf(pid)}`;
    } catch {
      return `pid ${pid} gone`;
    }
  });
  const idle = lastQueueAnswerAt === undefined ? 'no earlier answer' : `${Date.now() - lastQueueAnswerAt} ms`;

  return `${error.cause?.code ?? error.code ?? error.message} on the queue poll: design server process ${
    status.length ? status.join('; ') : 'not found (exited)'
  }, port ${await probeListening(designPort)}, ${await probeQueue(designPort)}, since the last queue answer ${idle}, load ${loadavg()
    .map((value) => value.toFixed(1))
    .join(' ')}\n${await childState(RESET_TAIL_LINES, RESET_LINE_CHARS)}`;
};

const queueOf = async (designPort, childState) => {
  try {
    const answer = await (await fetch(`http://[::1]:${designPort}/__design/queue`)).json();

    lastQueueAnswerAt = Date.now();

    return answer;
  } catch (error) {
    throw new Error(await describeReset(designPort, error, childState), { cause: error });
  }
};

const abandonedListingLeavesQueue = async (context) => {
  const { page, designPort, designChildState } = context;
  const queueOfChild = (port) => queueOf(port, designChildState);

  await page.goto('about:blank');
  appendFileSync(join(checkout, UNRELATED_PART), '\n');
  await page.waitForTimeout(CHANGE_SETTLE_MS);

  const asker = new AbortController();
  const listing = fetch(`http://[::1]:${designPort}/__design/sketches?product=studio&comparisons=wait`, {
    signal: asker.signal,
  }).catch(() => undefined);
  const deadline = Date.now() + QUEUED_TIMEOUT_MS;
  let queued = (await queueOfChild(designPort)).queued;

  while (queued < QUEUED_BEFORE_ABANDON && Date.now() < deadline) {
    await page.waitForTimeout(100);
    queued = (await queueOfChild(designPort)).queued;
  }

  asker.abort();
  await listing;
  await page.waitForTimeout(CHANGE_SETTLE_MS);

  const left = (await queueOfChild(designPort)).queued;

  return {
    ok: queued >= QUEUED_BEFORE_ABANDON && left === 0,
    detail: `drawings queued when the listing was abandoned ${queued}, still queued ${CHANGE_SETTLE_MS} ms later ${left}`,
  };
};

const CASES = [
  { name: 'a frame that sends no frame message shows the failed load', run: silentFrame },
  {
    name: 'a sketch view of a page with many states draws every frame without a render error',
    run: everyPageFrameDraws,
  },
  {
    name: 'a sketch variant whose module fails shows a render error, no Übernehmen, and recovers on the next change',
    run: failedSketchModule,
  },
  {
    name: 'a sketch listing abandoned after a change to a part the sketch imports leaves no drawing queued',
    run: abandonedListingLeavesQueue,
  },
];

const results = await withStudio(
  async (context) => {
    const rows = [];

    for (const testCase of CASES.filter(
      ({ name }) => (!onlyCase || name.includes(onlyCase)) && (!skipCase || !name.includes(skipCase)),
    )) {
      const startedAt = performance.now();

      rows.push({ name: testCase.name, ...(await testCase.run(context)), ms: performance.now() - startedAt });
    }

    return rows;
  },
  { checkout, built },
).finally(() => {
  rmSync(checkout, { recursive: true, force: true });
  rmSync(requestLogFile, { force: true });
  rmSync(traceLogFile, { force: true });
});

for (const result of results)
  console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${(result.ms / 1000).toFixed(1)}s  ${result.name}: ${result.detail}`);
process.exitCode = results.every((result) => result.ok) ? 0 : 1;
