#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { withStudio } from '../../../tools/scripts/verify-studio-headless.mjs';
import { noMatchLineOf } from './case-filter.mjs';
import { tempCheckout } from './temp-checkout.mjs';

const root = resolve(import.meta.dirname, '../../..');
const args = process.argv.slice(2);
const valueOf = (flag, fallback) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : fallback);
const built = args.includes('--built') ? resolve(valueOf('--built')) : undefined;
const shots = valueOf('--shots', undefined);
const only = valueOf('--case', undefined);
const given = args.includes('--checkout') ? resolve(valueOf('--checkout')) : undefined;

process.env['DE_PORT'] ??= '4487';

const logs = join(root, 'tmp/studio-e2e-logs');
process.env['DE_TRACE_LOG'] ??= join(logs, `placeholder-sizes-trace-${process.pid}.jsonl`);
process.env['DE_REQUEST_LOG'] ??= join(logs, `placeholder-sizes-requests-${process.pid}.jsonl`);

const PRODUCT = 'tomflix';
const PICTURE_DELAY_MS = 12000;
const CELLS_TIMEOUT_MS = 120000;
const LOAD_SETTLE_MS = 2500;
const SLOW_FRAME_MS = 5000;
const LATE_VARIANT_MS = 20000;
const FINAL_SETTLE_MS = 3000;
const POSITION_TOLERANCE_PX = 2;
const SIZE_TOLERANCE = 0.04;
const UNESTIMATED_STATES = new Set(['phone', 'no-poster-phone', 'no-logo-phone']);

const RELOAD_SETTLE_MS = 6000;
const RELOAD_TIMEOUT_MS = 60000;
const RECT_TOLERANCE_PX = 1;
const HERO_LOGO_DELAY_MS = 2000;

const fixtureCheckout = () => {
  const checkout = tempCheckout(root, 'studio-sketch-placeholder-sizes-e2e-');
  const design = join(checkout, '.ethlete/design');
  cpSync(join(import.meta.dirname, 'fixtures/tomflix'), join(design, PRODUCT), { recursive: true });
  const config = JSON.parse(readFileSync(join(design, 'config.json'), 'utf8'));
  config.products[PRODUCT] = {
    styles: [`.ethlete/design/${PRODUCT}/styles.css`],
    base: '.ethlete/design/sdk',
    schemes: ['dark'],
  };
  writeFileSync(join(design, 'config.json'), JSON.stringify(config, null, 2));

  return checkout;
};

const checkout = given ?? fixtureCheckout();

const withoutShotFrames = (value) => {
  if (Array.isArray(value)) return value.map(withoutShotFrames);
  if (!value || typeof value !== 'object') return value;

  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'shotFrames')
      .map(([key, entry]) => [key, withoutShotFrames(entry)]),
  );
};

let listingsInFlight = 0;

const listingsSettled = async (page) => {
  const deadline = Date.now() + CELLS_TIMEOUT_MS;
  const seen = (name) => listingFetches.some((entry) => entry.includes(`__design/${name}`));

  while (Date.now() < deadline && !(seen('sketches') && seen('system') && listingsInFlight === 0))
    await page.waitForTimeout(250);
};

const coldListings = async (page, { slowFrame, lateVariant }) => {
  if (slowFrame)
    await page.route(
      (url) =>
        url.pathname.endsWith('/frame.html') &&
        slowFrame(url.searchParams.get('state') ?? '', url.searchParams.get('variant') ?? ''),
      (route) => setTimeout(() => route.continue().catch(() => undefined), SLOW_FRAME_MS),
    );
  await page.route(
    (url) => url.pathname.includes('__design/shot'),
    (route) => setTimeout(() => route.continue().catch(() => undefined), PICTURE_DELAY_MS),
  );
  if (lateVariant)
    await page.route(
      (url) => /\/frame\.html$|__design\/shot/.test(url.pathname) && url.searchParams.get('variant') === lateVariant,
      (route) => setTimeout(() => route.continue().catch(() => undefined), LATE_VARIANT_MS),
    );
  await page.route(
    (url) => /__design\/(sketches|system)/.test(url.pathname),
    async (route) => {
      const fetchStart = Date.now();
      listingsInFlight++;
      const response = await route.fetch({ timeout: CELLS_TIMEOUT_MS });
      const text = await response.text();
      listingsInFlight--;
      listingFetches.push(
        `${new URL(route.request().url()).pathname} ${Date.now() - fetchStart} ms #${createHash('sha1').update(text).digest('hex').slice(0, 8)}`,
      );
      const parsed = (() => {
        try {
          return JSON.parse(text);
        } catch {
          return undefined;
        }
      })();

      await route.fulfill({
        response,
        body: parsed === undefined ? text : JSON.stringify(withoutShotFrames(parsed)),
      });
    },
  );
};

const openSketch = async (page, studioUrl, target) => {
  await page.goto(studioUrl);
  await page.evaluate(
    ({ checkout, systemEntry }) => {
      localStorage.clear();
      localStorage.setItem(
        'ethlete-studio.call-view',
        JSON.stringify({ checkout, systemProduct: 'tomflix', systemEntry }),
      );
    },
    { checkout, systemEntry: `sketch:${target}` },
  );
  await page.goto(studioUrl);
  await page.waitForSelector('ethlete-variant-cell[data-sk-state] [data-sk-frame]', { timeout: CELLS_TIMEOUT_MS });
};

const splashUpOf = (page) =>
  page.evaluate(() => {
    const splash = document.getElementById('studio-splash');

    return !!splash && Number(getComputedStyle(splash).opacity) > 0.01;
  });

const splashLifted = (page) => page.locator('#studio-splash').waitFor({ state: 'detached', timeout: CELLS_TIMEOUT_MS });

const layoutOf = (page) =>
  page.evaluate(() => {
    const box = (element) => {
      const rect = element.getBoundingClientRect();

      return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
    };
    const zoom = /(\d+)\s*%/.exec(document.querySelector('ethlete-sketches ethlete-zoom-chip')?.textContent ?? '');

    return {
      zoom: zoom ? Number(zoom[1]) / 100 : null,
      heads: Object.fromEntries(
        [...document.querySelectorAll('[data-sk-matrix] [data-sk-row]')].map((head) => [head.dataset.skRow, box(head)]),
      ),
      frames: [...document.querySelectorAll('ethlete-variant-cell[data-sk-state]')].flatMap((cell) => {
        const frame = cell.querySelector('[data-sk-frame]');

        return frame ? [{ key: `${cell.dataset.skVariant} ${cell.dataset.skState}`, ...box(frame) }] : [];
      }),
    };
  });

const RELOAD_SAMPLER = 'ethlete-studio.e2e-reload-sampler';

const installReloadSampler = (page) =>
  page.addInitScript((flag) => {
    if (window !== window.top || localStorage.getItem(flag) !== 'on') return;

    localStorage.removeItem(flag);
    const seen = (element) =>
      element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      element.getBoundingClientRect().width > 0;
    const shown = (selector) => [...document.querySelectorAll(selector)].some(seen);
    const splashUp = () => {
      const splash = document.getElementById('studio-splash');

      return !!splash && seen(splash) && Number(getComputedStyle(splash).opacity) > 0.99;
    };
    const framesOf = () =>
      [...document.querySelectorAll('ethlete-variant-cell[data-sk-state]')].flatMap((cell) => {
        const frame = cell.querySelector('[data-sk-frame]');

        if (!frame || !seen(frame)) return [];

        const { left, top, width, height } = frame.getBoundingClientRect();

        return [{ key: `${cell.dataset.skVariant} ${cell.dataset.skState}`, x: left, y: top, width, height }];
      });
    const screenOf = (frames) => {
      if (splashUp()) return 'splash';
      if (frames.length > 0) return `frames ${frames.length}`;
      if (shown('ethlete-studio-view > ethlete-shell-page')) return 'server page';
      if (shown('ethlete-start')) return 'start page';
      if (shown('[data-canvas-note]')) return 'canvas note';
      if (shown('ethlete-system-view *')) return 'shell';

      return 'blank';
    };
    const samples = { screens: [], frames: [], stop: false };

    window.__reloadSamples = samples;
    const tick = () => {
      const at = Math.round(performance.now());
      const frames = splashUp() ? [] : framesOf();
      const screen = screenOf(frames);

      if (samples.screens.at(-1)?.screen !== screen) samples.screens.push({ at, screen });
      if (frames.length > 0) samples.frames.push({ at, frames });
      if (!samples.stop) requestAnimationFrame(tick);
    };

    requestAnimationFrame(tick);
  }, RELOAD_SAMPLER);

const reloadSamplesOf = async (page) => {
  const deadline = Date.now() + RELOAD_TIMEOUT_MS;
  let framesSince = null;

  while (Date.now() < deadline && (framesSince === null || Date.now() - framesSince < RELOAD_SETTLE_MS)) {
    await page.waitForTimeout(250);
    const any = await page.evaluate(() => (window.__reloadSamples?.frames.length ?? 0) > 0).catch(() => false);

    if (any && framesSince === null) framesSince = Date.now();
  }

  return page.evaluate(() => {
    window.__reloadSamples.stop = true;
    const requests = performance
      .getEntriesByType('resource')
      .filter(({ name }) => /__design\/|frame\.html/.test(name))
      .map(({ name, startTime, responseEnd }) => {
        const url = new URL(name);

        return {
          path: url.pathname.endsWith('frame.html') ? 'frame.html' : url.pathname,
          start: Math.round(startTime),
          end: Math.round(responseEnd),
        };
      });

    return { ...window.__reloadSamples, requests };
  });
};

const requestLineOf = (requests) => {
  const byPath = new Map();

  for (const { path, start, end } of requests) {
    const seen = byPath.get(path) ?? { count: 0, first: start, lastEnd: end, max: 0 };

    byPath.set(path, {
      count: seen.count + 1,
      first: Math.min(seen.first, start),
      lastEnd: Math.max(seen.lastEnd, end),
      max: Math.max(seen.max, end - start),
    });
  }

  return [...byPath]
    .map(([path, { count, first, lastEnd, max }]) => `${path} ${count}x @${first}-${lastEnd} max ${max} ms`)
    .join(', ');
};

/** The first sample of each frame whose box differs from the box it first showed with, by more than the tolerance. */
const movedFramesOf = (samples) => {
  const first = new Map();
  const moved = new Map();

  for (const { at, frames } of samples) {
    for (const frame of frames) {
      const shown = first.get(frame.key);

      if (!shown) first.set(frame.key, { at, ...frame });
      else if (
        !moved.has(frame.key) &&
        ['x', 'y', 'width', 'height'].some((side) => Math.abs(frame[side] - shown[side]) > RECT_TOLERANCE_PX)
      )
        moved.set(frame.key, { from: shown, to: { at, ...frame } });
    }
  }

  return [...moved.values()];
};

const boxLineOf = ({ at, x, y, width, height }) =>
  `${Math.round(x)},${Math.round(y)} ${Math.round(width)}x${Math.round(height)} at ${at} ms`;

const panThrough = async (page) => {
  const area = await page.locator('[data-sk-rows]').boundingBox();

  await page.mouse.move(area.x + area.width / 2, area.y + Math.min(area.height, 600) / 2);

  for (let step = 0; step < 30; step++) {
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(120);
  }

  for (let step = 0; step < 30; step++) await page.mouse.wheel(0, -300);
};

const titleCardCase = ({ name, slowFrame, lateVariant }) => ({
  name,
  target: 'components/title-card',
  viewport: { width: 1344, height: 1120 },
  slowFrame,
  lateVariant,
  run: async (page) => {
    await listingsSettled(page);
    await page.waitForTimeout(LOAD_SETTLE_MS);
    const coveredAtSettle = await splashUpOf(page);
    await splashLifted(page);
    const load = await layoutOf(page);

    if (shots) await page.screenshot({ path: join(shots, 'placeholder-sizes-card-load.png') });

    await page.waitForTimeout(PICTURE_DELAY_MS);
    await panThrough(page);
    await page.waitForTimeout(FINAL_SETTLE_MS);
    const final = await layoutOf(page);
    const settled = new Map(final.frames.map((frame) => [frame.key, frame]));
    const differs = (shown, real) =>
      Math.abs(shown / load.zoom - real / final.zoom) > (real / final.zoom) * SIZE_TOLERANCE;
    const changed = load.frames.filter((frame) => {
      const real = settled.get(frame.key);

      return (
        real &&
        !UNESTIMATED_STATES.has(frame.key.split(' ')[1]) &&
        (differs(frame.width, real.width) || differs(frame.height, real.height))
      );
    });
    const compared = load.frames.filter(
      (frame) => settled.has(frame.key) && !UNESTIMATED_STATES.has(frame.key.split(' ')[1]),
    ).length;
    const size = (frame, zoom) => `${Math.round(frame.width / zoom)}x${Math.round(frame.height / zoom)}`;

    return {
      ok: compared > 0 && changed.length === 0,
      detail: `splash ${coveredAtSettle ? 'still up' : 'gone'} ${LOAD_SETTLE_MS} ms after the listings; zoom ${load.zoom} then ${final.zoom}; ${
        changed.length === 0
          ? `${compared} frames keep their load size`
          : changed
              .map((frame) => `${frame.key} ${size(frame, load.zoom)} then ${size(settled.get(frame.key), final.zoom)}`)
              .join(', ')
      }`,
    };
  },
});

const CASES = [
  {
    name: 'hero reload shows the splash, then every frame at its final box',
    target: 'elements/hero',
    viewport: { width: 1920, height: 1200 },
    warm: true,
    run: async (page) => {
      await page.waitForTimeout(PICTURE_DELAY_MS);
      await page.route('**/a-knight-of-the-seven-kingdoms-2026-logo.png', (route) =>
        setTimeout(() => route.continue().catch(() => undefined), HERO_LOGO_DELAY_MS),
      );
      let slowSystem = Number(process.env['B1248_SYSTEM_DELAY_MS'] ?? 0);
      await page.route(
        (url) => url.pathname.includes('__design/system'),
        (route) => {
          const delay = slowSystem;
          slowSystem = 0;
          setTimeout(() => route.fallback().catch(() => undefined), delay);
        },
      );
      await installReloadSampler(page);
      await page.evaluate((flag) => localStorage.setItem(flag, 'on'), RELOAD_SAMPLER);
      await page.reload();
      const { screens, frames, requests } = await reloadSamplesOf(page);
      const count = Math.max(0, ...frames.map((sample) => sample.frames.length));
      const named = screens.map(({ at, screen }) => ({
        at,
        screen: screen === `frames ${count}` ? 'frames' : screen,
      }));
      const sequence = named.filter(({ screen }, index) => !(index === 0 && screen === 'blank'));
      const extra = sequence.filter(({ screen }) => screen !== 'splash' && screen !== 'frames');
      const order = sequence.map(({ screen }) => screen).join(' > ');
      const moved = movedFramesOf(frames);

      if (shots) await page.screenshot({ path: join(shots, 'placeholder-sizes-hero-reload.png') });

      const ok = count > 0 && order === 'splash > frames' && moved.length === 0;

      return {
        ok,
        detail: `${count} frames; screens ${named.map(({ at, screen }) => `${screen} @${at}`).join(' > ')}${
          extra.length > 0 ? `; ${extra.length} extra screens` : ''
        }; ${
          moved.length === 0
            ? 'no frame changed its box'
            : `${moved.length} frames changed their box: ${moved
                .slice(0, 6)
                .map(({ from, to }) => `${from.key} ${boxLineOf(from)} then ${boxLineOf(to)}`)
                .join(', ')}`
        }${ok ? '' : `; page requests ${requestLineOf(requests)}`}`,
      };
    },
  },
  {
    name: 'hero phone frames stand under their column heads from a cold load',
    target: 'elements/hero',
    viewport: { width: 2100, height: 2600 },
    slowFrame: (state) => state.endsWith('-phone'),
    run: async (page) => {
      await page.waitForTimeout(SLOW_FRAME_MS + LOAD_SETTLE_MS);
      await page.locator('[data-sk-matrix] [data-sk-row]').first().waitFor({ timeout: CELLS_TIMEOUT_MS });
      const { zoom, heads, frames } = await layoutOf(page);
      const missing = frames.filter(({ key }) => !heads[key.split(' ')[0]]);
      const off = frames.filter(({ key, x }) => Math.abs(x - heads[key.split(' ')[0]]?.x) > POSITION_TOLERANCE_PX);

      if (!frames.some(({ key }) => key.endsWith('-phone'))) return { ok: false, detail: 'no hero phone frames' };
      if (missing.length > 0)
        return { ok: false, detail: `no column head for ${missing.map(({ key }) => key).join(', ')}` };

      return {
        ok: off.length === 0,
        detail: `zoom ${zoom}; ${
          off.length === 0
            ? `${frames.length} frames under their heads`
            : off.map(({ key, x }) => `${key} ${Math.round(x - heads[key.split(' ')[0]].x)} px off`).join(', ')
        }`,
      };
    },
  },
  titleCardCase({ name: 'title card frames load at the size they settle on' }),
  titleCardCase({
    name: 'title card frames load at the size they settle on when one variant draws late',
    slowFrame: (state, variant) => variant === 'c',
  }),
  titleCardCase({
    name: 'title card frames load at the size they settle on when one variant draws and shoots past the splash cap',
    lateVariant: 'a',
  }),
];

const picked = only ? CASES.filter(({ name }) => name.includes(only)) : CASES;

if (picked.length === 0) {
  console.log(noMatchLineOf({ flag: '--case', only, names: CASES.map(({ name }) => name) }));
  process.exit(1);
}

const listingFetches = [];

const SERVER_TRACE =
  /^(http \d|sketches |system request|serve |warm|checker job|sketch check worker|open sketches)|loop lag: timer late \d{4,}/;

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

const serverTimingOf = () => {
  const traced = jsonLinesOf(process.env['DE_TRACE_LOG']).filter(({ line }) => SERVER_TRACE.test(line));
  const requests = jsonLinesOf(process.env['DE_REQUEST_LOG']);
  const startedAt = Math.min(traced[0]?.at ?? Infinity, ...requests.map(({ start }) => Date.parse(start)));
  const byPath = new Map();

  for (const { url, ms } of requests) {
    const path = url.split('?')[0].replace(/^(\/__design\/[^/]+|\/[^/]*).*$/, '$1');
    const seen = byPath.get(path) ?? { count: 0, total: 0, max: 0 };

    byPath.set(path, { count: seen.count + 1, total: seen.total + ms, max: Math.max(seen.max, ms) });
  }

  return [
    `server timing on ${cpus().length} cpus, load ${loadavg()[0].toFixed(1)}`,
    `requests ${[...byPath].map(([path, { count, total, max }]) => `${path} ${count}x sum ${Math.round(total)} max ${Math.round(max)} ms`).join(', ')}`,
    `trace ${traced.map(({ at, thread, line }) => `+${at - startedAt} t${thread} ${line}`).join(' / ')}`,
  ].join('; ');
};

const results = await withStudio(
  async ({ page, studioUrl }) => {
    const outcomes = [];

    for (const entry of picked) {
      try {
        await page.setViewportSize(entry.viewport);
        if (!entry.warm) await coldListings(page, entry);
        await openSketch(page, studioUrl, entry.target);
        const outcome = await entry.run(page);

        if (shots) await page.screenshot({ path: join(shots, `placeholder-sizes-${entry.target.split('/')[1]}.png`) });

        outcomes.push({ name: entry.name, ...outcome });
      } catch (error) {
        outcomes.push({ name: entry.name, ok: false, detail: String(error?.message ?? error).split('\n')[0] });
      } finally {
        await page.unrouteAll({ behavior: 'ignoreErrors' });
      }
    }

    return outcomes;
  },
  { built, checkout },
);

const serverTiming = serverTimingOf();

for (const [index, { name, ok, detail }] of results.entries())
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${name}: ${detail}; listing fetches ${listingFetches.join(', ') || '-'}${
      index === results.length - 1 ? `; ${serverTiming}` : ''
    }`,
  );
const passed = results.filter(({ ok }) => ok).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
