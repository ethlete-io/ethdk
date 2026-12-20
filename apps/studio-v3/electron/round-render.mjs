import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const RENDER_TIMEOUT_MS = 30_000;
const WIDTH = 1920;
const HEIGHT = 1200;
const MAX_SHOT_EDGE = 8000;
const STALE_GRACE_MS = 5000;

const owned = (job) => {
  if (job.stopped || !job.window || job.window.isDestroyed()) throw new Error('round render stopped');

  return job.window;
};

const owns = (job) => !job.stopped && !!job.window && !job.window.isDestroyed();

const KIND_TEXT = {
  overflow: ({ numbers }) =>
    `ragt über den Rand (${numbers.left}–${numbers.right} px bei ${numbers.frameWidth} px Breite)`,
  cut: ({ numbers }) =>
    `Text abgeschnitten (Box ${numbers.boxWidth}×${numbers.boxHeight} px, Text ${numbers.textWidth} px breit)`,
  squeezed: ({ numbers }) =>
    `schmaler als sein Inhalt (${numbers.width} px breit, Inhalt braucht ${numbers.contentWidth} px)`,
  covered: ({ numbers }) => `feste Fläche (${numbers.top}–${numbers.bottom} px) liegt über Inhalt`,
  'broken-image': () => 'Bild fehlt oder lädt nicht (nimm einen Pfad aus `assets/images.json`)',
};

const DEVICE_TEXT = { phone: 'Mobil', desktop: 'Desktop' };

/** The repair lines for the findings of a rendered variant, in the shape of the markup findings: device, section, element, measured numbers. */
export const renderedFindingLinesOf = (findings) =>
  findings.map(
    (finding) =>
      `${DEVICE_TEXT[finding.device] ?? finding.device}, Abschnitt „${finding.sectionId ?? 'Seite'}“, ${finding.element}: ${KIND_TEXT[finding.kind](finding)}${finding.text ? ` – „${finding.text}“` : ''}`,
  );

const withTimeout = (promise, ms, what) => {
  let timer;

  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms} ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

/** One hidden canvas window, reused and serialised across variants: `render(state, round, variantId, { shotDir })` renders the variant in its desktop and phone frame and returns the measurement; with `shotDir` it also writes a PNG of each frame there and returns them as `shots`. `renderBitmaps` returns each frame's `shots` as one raw BGRA `bitmap` of the whole frame instead, captured in tiles when the frame is taller than a shot. */
export function roundRenderOf({ BrowserWindow, url, timeoutMs = RENDER_TIMEOUT_MS, staleGraceMs = STALE_GRACE_MS }) {
  let window = null;
  let ready = null;
  let queue = Promise.resolve();

  const windowReady = () => {
    if (ready && window && !window.isDestroyed()) return ready;
    const opened = new BrowserWindow({
      show: false,
      width: WIDTH,
      height: HEIGHT,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
    });
    window = opened;
    opened.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    opened.webContents.on('will-navigate', (event) => event.preventDefault());
    const loading = opened
      .loadURL(new URL('canvas.html', url).href)
      .then(() =>
        opened.webContents.executeJavaScript(
          `new Promise((resolve) => { const check = () => (window.studioRoundRender ? resolve(true) : setTimeout(check, 20)); check(); })`,
        ),
      )
      .then(() => opened);
    ready = loading;
    loading.catch(() => {
      if (ready === loading) ready = null;
    });

    return loading;
  };

  const renderNow = (input, job) =>
    windowReady().then((opened) => {
      job.window = opened;

      return owned(job).webContents.executeJavaScript(`window.studioRoundRender.render(${JSON.stringify(input)})`);
    });

  const nextFrame = (job) =>
    owned(job).webContents.executeJavaScript(
      'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))',
    );

  const shiftTo = async (offset, job) => {
    await owned(job).webContents.executeJavaScript(`document.documentElement.style.translate = '0 ${-offset}px'; true`);
    await nextFrame(job);
  };

  const wholeBitmapOf = async (rect, windowHeight, job) => {
    const tiles = [];
    try {
      for (let top = rect.y; top < rect.y + rect.height; top += windowHeight) {
        const height = Math.min(windowHeight, rect.y + rect.height - top);
        const offset = Math.max(0, top + height - windowHeight);
        if (offset) await shiftTo(offset, job);
        const image = await owned(job).webContents.capturePage(
          { x: rect.x, y: top - offset, width: rect.width, height },
          { stayHidden: true },
        );
        tiles.push(image);
      }
    } finally {
      if (owns(job)) await shiftTo(0, job);
    }
    const sizes = tiles.map((image) => image.getSize());

    return {
      bitmap: Buffer.concat(tiles.map((image) => image.toBitmap())),
      width: sizes[0]?.width ?? 0,
      height: sizes.reduce((sum, size) => sum + size.height, 0),
    };
  };

  const shotsOf = async (frames, keep, job, { whole = false } = {}) => {
    const placed = frames.filter(({ box }) => box && box.width >= 1 && box.height >= 1);
    if (!placed.length) return [];
    const [width, height] = owned(job).getContentSize();
    const edgeOf = (end) => Math.min(MAX_SHOT_EDGE, Math.ceil(Math.max(...placed.map(({ box }) => end(box)))));
    const right = Math.max(
      width,
      edgeOf(({ x, width: w }) => x + w),
    );
    const bottom = Math.max(
      height,
      edgeOf(({ y, height: h }) => y + h),
    );
    const grown = right > width || bottom > height;
    if (grown) {
      owned(job).setContentSize(right, bottom);
      await nextFrame(job);
    }
    try {
      const shots = [];
      for (const { device, box } of placed) {
        owned(job);
        const x = Math.max(0, Math.round(box.x));
        const y = Math.max(0, Math.round(box.y));
        const rect = {
          x,
          y,
          width: Math.min(Math.round(box.width), right - x),
          height: Math.min(Math.round(box.height), bottom - y),
        };
        if (rect.width < 1 || rect.height < 1) continue;
        if (whole) {
          const shot = await wholeBitmapOf({ ...rect, height: Math.round(box.y + box.height) - y }, bottom, job);
          if (shot.width && shot.height) shots.push({ device, ...shot });
          continue;
        }
        const image = await owned(job).webContents.capturePage(rect, { stayHidden: true });
        const size = image.getSize();
        if (!size.width || !size.height) continue;
        owned(job);
        shots.push({ device, width: size.width, height: size.height, ...(await keep(device, image)) });
      }

      return shots;
    } finally {
      if (grown && owns(job)) job.window.setContentSize(width, height);
    }
  };

  const pngTo = (shotDir, variantId) => async (device, image) => {
    await mkdir(shotDir, { recursive: true });
    const path = join(shotDir, `${variantId}-${device}.png`);
    await writeFile(path, image.toPNG());

    return { path };
  };

  const renderAndShoot = async (input, keep, job, options) => {
    const result = await renderNow(input, job);
    owned(job);

    return keep ? { ...result, shots: await shotsOf(result.frames, keep, job, options) } : result;
  };

  const queued = (input, keep, options) => {
    const job = { stopped: false, window: null };
    let work = Promise.resolve();
    const run = queue.then(() => {
      work = renderAndShoot(input, keep, job, options);

      return withTimeout(work, timeoutMs, 'round render');
    });
    queue = run.then(
      () => undefined,
      () => {
        job.stopped = true;
        stop();

        return Promise.race([
          work.then(
            () => undefined,
            () => undefined,
          ),
          new Promise((resolve) => setTimeout(resolve, staleGraceMs)),
        ]);
      },
    );

    return run;
  };

  const render = (state, round, variantId, { shotDir = null } = {}) =>
    queued({ state, round, variantId }, shotDir ? pngTo(shotDir, variantId) : null);

  const renderBitmaps = (state, round, variantId) => queued({ state, round, variantId }, () => ({}), { whole: true });

  const stop = () => {
    if (window && !window.isDestroyed()) window.destroy();
    window = null;
    ready = null;
  };

  return { render, renderBitmaps, stop };
}
