import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const RENDER_TIMEOUT_MS = 30_000;
const WIDTH = 1920;
const HEIGHT = 1200;
const MAX_SHOT_EDGE = 8000;
const STALE_GRACE_MS = 5000;
const PAINT_WAIT_MS = 1000;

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

/** One hidden offscreen canvas window of a fixed size, reused and serialised across variants: `render(state, round, variantId, { shotDir })` renders the variant in its desktop and phone frame and returns the measurement; with `shotDir` it also writes a PNG of each frame there and returns them as `shots`. `renderBitmaps` returns each frame's `shots` as one raw BGRA `bitmap` of the whole frame instead. Frames larger than the window, or outside it, are captured in window-sized tiles. */
export function roundRenderOf({
  BrowserWindow,
  nativeImage,
  url,
  timeoutMs = RENDER_TIMEOUT_MS,
  staleGraceMs = STALE_GRACE_MS,
  paintWaitMs = PAINT_WAIT_MS,
}) {
  let window = null;
  let ready = null;
  let queue = Promise.resolve();

  const windowReady = () => {
    if (ready && window && !window.isDestroyed()) return ready;
    // Offscreen and never resized: on native Wayland a hidden window stops producing frames once it is resized or
    // captured, so requestAnimationFrame and capturePage never resolve.
    const opened = new BrowserWindow({
      show: false,
      width: WIDTH,
      height: HEIGHT,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
        offscreen: true,
      },
    });
    window = opened;
    opened.webContents.setFrameRate(60);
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

  // An offscreen capture returns the last delivered frame, which can still predate the shift: wait for a fresh paint.
  const nextPaint = (job) => {
    const contents = owned(job).webContents;

    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        contents.removeListener('paint', done);
        resolve();
      };
      const timer = setTimeout(done, paintWaitMs);
      contents.on('paint', done);
      contents.invalidate();
    });
  };

  const shiftTo = async (x, y, job) => {
    await owned(job).webContents.executeJavaScript(
      `document.documentElement.style.translate = '${-x}px ${-y}px'; true`,
    );
    await nextFrame(job);
    await nextPaint(job);
  };

  const stitched = (rows) => {
    const widths = rows[0].map((image) => image.getSize().width);
    const heights = rows.map((row) => row[0].getSize().height);
    const width = widths.reduce((sum, w) => sum + w, 0);
    const height = heights.reduce((sum, h) => sum + h, 0);
    const bitmap = Buffer.alloc(width * height * 4);
    let top = 0;
    rows.forEach((row, r) => {
      let left = 0;
      row.forEach((image, c) => {
        const tile = image.toBitmap();
        const tileWidth = Math.min(widths[c], image.getSize().width);
        const tileHeight = Math.min(heights[r], image.getSize().height);
        for (let line = 0; line < tileHeight; line++) {
          const from = line * image.getSize().width * 4;
          tile.copy(bitmap, ((top + line) * width + left) * 4, from, from + tileWidth * 4);
        }
        left += widths[c];
      });
      top += heights[r];
    });

    return { bitmap, width, height };
  };

  const tilesOf = async (rect, job) => {
    const [windowWidth, windowHeight] = owned(job).getContentSize();
    const rows = [];
    try {
      for (let top = rect.y; top < rect.y + rect.height; top += windowHeight) {
        const height = Math.min(windowHeight, rect.y + rect.height - top);
        const row = [];
        for (let left = rect.x; left < rect.x + rect.width; left += windowWidth) {
          const width = Math.min(windowWidth, rect.x + rect.width - left);
          await shiftTo(left, top, job);
          const image = await owned(job).webContents.capturePage({ x: 0, y: 0, width, height }, { stayHidden: true });
          const size = image.getSize();
          if (!size.width || !size.height) return null;
          row.push(image);
        }
        rows.push(row);
      }
    } finally {
      if (owns(job)) await shiftTo(0, 0, job);
    }

    return rows.length ? stitched(rows) : null;
  };

  const shotsOf = async (frames, keep, job, { whole = false } = {}) => {
    const shots = [];
    for (const { device, box } of frames) {
      if (!box || box.width < 1 || box.height < 1) continue;
      const x = Math.max(0, Math.round(box.x));
      const y = Math.max(0, Math.round(box.y));
      const width = Math.round(box.x + box.width) - x;
      const height = Math.round(box.y + box.height) - y;
      if (width < 1 || height < 1) continue;
      const shot = await tilesOf({ x, y, width, height: whole ? height : Math.min(height, MAX_SHOT_EDGE) }, job);
      if (!shot) continue;
      owned(job);
      shots.push(
        whole ? { device, ...shot } : { device, width: shot.width, height: shot.height, ...(await keep(device, shot)) },
      );
    }

    return shots;
  };

  const pngTo = (shotDir, variantId) => async (device, image) => {
    await mkdir(shotDir, { recursive: true });
    const path = join(shotDir, `${variantId}-${device}.png`);
    await writeFile(
      path,
      nativeImage.createFromBitmap(image.bitmap, { width: image.width, height: image.height }).toPNG(),
    );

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
