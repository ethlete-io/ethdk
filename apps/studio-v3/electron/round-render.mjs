import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { browserStatesOf } from './browser-states.mjs';

const RENDER_TIMEOUT_MS = 30_000;
const LOAD_TIMEOUT_MS = 120_000;
const WIDTH = 1920;
const HEIGHT = 1200;
const MAX_SHOT_EDGE = 8000;
const STALE_GRACE_MS = 5000;
const PAINT_WAIT_MS = 1000;
const MAX_CAPTURES = 30;
const MARK = 4;
const MARK_ID = 'studio-round-render-mark';
const MARK_TOLERANCE = 24;
const MARK_COLORS = [
  [255, 0, 255],
  [0, 255, 0],
  [0, 0, 255],
  [255, 255, 0],
  [0, 255, 255],
  [255, 0, 0],
];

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
  tiny: ({ numbers }) => `Text nur ${String(numbers.size).replace('.', ',')} px groß gezeichnet, zu klein zum Lesen`,
  covered: ({ numbers }) => `feste Fläche (${numbers.top}–${numbers.bottom} px) liegt über Inhalt`,
  'end-covered': ({ numbers }) =>
    `feste Leiste unten (${numbers.height} px hoch) verdeckt das Seitenende, der letzte Inhalt rollt nie unter ihr hervor: gib dem Seitenende mindestens ${numbers.space} px Abstand`,
  'broken-image': () => 'Bild fehlt oder lädt nicht (nimm einen Pfad aus `assets/images.json`)',
  'press-missing': () => 'in der `.drawings.html` nennt `data-press` eine `id`, die beim Drücken nicht zu sehen war',
  'still-drawing': () => 'wird auch nach 10 s noch neu gezeichnet: das Bild zeigt sie, wie sie gerade steht',
  'section-space': () =>
    'diese Abschnitte bringen leeren Platz für ihre Nachbarn mit. Er gehört der Seite: nimm ihn heraus und setze ihn einmal in ihrer CSS-Datei auf `[data-section] + [data-section]`, und malt jeder denselben Grund, gehört auch der dorthin, auf `:host`; Platz für einen Schatten hebt ein gleich großer negativer Rand auf',
  'section-error': () => 'die gerenderten Abschnitte sind ungültig',
  'only-mismatch': ({ device, numbers }) =>
    numbers.shown
      ? `steht mit data-only nur auf ${DEVICE_TEXT[OTHER_DEVICE[device]]}, erscheint aber hier: blende es hier per CSS aus oder nimm data-only weg`
      : `ist mit data-only="${device}" erklärt, aber hier ausgeblendet: zeig es hier oder ändere data-only`,
  'only-undeclared': ({ device }) =>
    `fehlt hier, steht aber auf ${DEVICE_TEXT[OTHER_DEVICE[device]]}: gehört es nur dorthin, setze data-only="${OTHER_DEVICE[device]}" darauf, sonst zeig es auf beiden Geräten`,
};

const DEVICE_TEXT = { phone: 'Mobil', desktop: 'Desktop' };
const OTHER_DEVICE = { phone: 'desktop', desktop: 'phone' };

const causeOf = ({ device, kind, sectionId, element, text, numbers }) =>
  JSON.stringify([device, kind, sectionId, element, kind === 'not-drawn' ? text : numbers?.shown]);

/** The repair lines for the findings of a rendered variant, in the shape of the markup findings: device, section, element, measured numbers. Findings with the same cause share the line of the first one. */
export const renderedFindingLinesOf = (findings) =>
  [...Map.groupBy(findings, causeOf).values()].map(([finding, ...more]) => {
    const count = more.length ? ` (${more.length + 1}-mal gleich, hier die erste Stelle)` : '';

    if (finding.kind === 'not-drawn') {
      return finding.text
        ? `Die Seite wird nicht gezeichnet, sie zeigt nur diesen Fehler: ${finding.text}`
        : 'Die Seite wird nicht gezeichnet: sie ist auch nach 10 s noch nicht fertig';
    }

    return `${DEVICE_TEXT[finding.device] ?? finding.device}, Abschnitt „${finding.sectionId ?? 'Seite'}“, ${finding.element}: ${KIND_TEXT[finding.kind](finding)}${finding.text ? ` – „${finding.text}“` : ''}${count}`;
  });

/** Forces the browser states the canvas in `contents` marks, for as long as the window lives. */
const keepBrowserStates = async (contents) => {
  let force = null;
  while (!contents.isDestroyed?.()) {
    const answer = await contents.executeJavaScript('window.studioRoundRender.statesMarked()').catch(() => null);
    if (answer !== 'marked') return;
    force ??= browserStatesOf(contents, { isCanvas: true });
    await force();
  }
};

const withTimeout = (promise, ms, what) => {
  let timer;

  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms} ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

/** One hidden offscreen canvas window of a fixed size, reused and serialised across variants. `open()` loads it ahead of the first render. `render(state, round, variantId, { shotDir })` renders the variant in its desktop and phone frame and returns the measurement; with `shotDir` it also renders the phone's first screen at device height (`screen: true`), a second time with its menu or navigation sheet open when it has one (`open: true`), and writes a PNG of each frame there, returned as `shots`. `renderBitmaps` returns each frame's `shots` as one raw BGRA `bitmap` of the whole frame instead; with `device` only that frame, its animations stopped, with the box of each of its `sections`. Frames larger than the window, or outside it, are captured in window-sized tiles. */
export function roundRenderOf({
  BrowserWindow,
  nativeImage,
  url,
  timeoutMs = RENDER_TIMEOUT_MS,
  loadTimeoutMs = LOAD_TIMEOUT_MS,
  staleGraceMs = STALE_GRACE_MS,
  paintWaitMs = PAINT_WAIT_MS,
}) {
  let window = null;
  let ready = null;
  let queue = Promise.resolve();
  let tileCount = 0;
  let waitedFor = 0;
  let sdkPartJob = null;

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
      .then(() => {
        void keepBrowserStates(opened.webContents);

        return opened;
      });
    ready = loading;
    loading.catch(() => {
      if (ready === loading) ready = null;
    });

    return loading;
  };

  const renderNow = (input, job) =>
    owned(job).webContents.executeJavaScript(
      `window.studioRoundRender.${input.sdkPart ? 'renderSdkPart' : 'render'}(${JSON.stringify(input)})`,
    );

  const nextFrame = (job) =>
    owned(job).webContents.executeJavaScript(
      'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))',
    );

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

  const shiftTo = async (x, y, job, mark = null) => {
    const marking = mark
      ? `{ const mark = document.getElementById('${MARK_ID}') ?? document.documentElement.appendChild(document.createElement('div'));
         mark.id = '${MARK_ID}';
         mark.style.cssText = 'position: absolute; z-index: 2147483647; pointer-events: none; width: ${MARK}px; height: ${MARK}px; left: ${mark.left}px; top: ${y}px; background: rgb(${mark.color.join(' ')})'; }`
      : `document.getElementById('${MARK_ID}')?.remove();`;
    await owned(job).webContents.executeJavaScript(
      `document.documentElement.style.translate = '${-x}px ${-y}px'; ${marking} true`,
    );
    await nextFrame(job);
  };

  /** Whether the window has layers for uses at all. */
  const setUseLayers = (isOn, job) =>
    owned(job).webContents.executeJavaScript(`window.studioRoundRender?.setUseLayers?.(${isOn}) ?? false`);

  const markedOf = (image, windowWidth, color) => {
    const { width, height } = image.getSize();
    const scale = width / windowWidth;
    const at = (Math.floor((MARK * scale) / 2) * width + Math.floor((windowWidth - MARK / 2) * scale)) * 4;
    if (Math.floor((MARK * scale) / 2) >= height) return false;
    const bgra = image.toBitmap().subarray(at, at + 3);

    return [bgra[2], bgra[1], bgra[0]].every((channel, index) => Math.abs(channel - color[index]) <= MARK_TOLERANCE);
  };

  // An offscreen capture returns the last frame delivered to it, and under load that is still a frame from before
  // the shift, also after a paint. Each tile is shifted together with a mark of its own colour beside the tile, and
  // only a capture that shows that mark is taken.
  const tileAt = async (left, top, width, height, job) => {
    const [windowWidth] = owned(job).getContentSize();
    const color = MARK_COLORS[tileCount++ % MARK_COLORS.length];
    const mark = { left: left + windowWidth - MARK, color };
    // Order: the uses get their layers only once they are in view. Chromium draws a frame without waiting for a layer
    // it already had out of view, and the use in it is empty; for a new layer it waits.
    if (await setUseLayers(false, job)) {
      await shiftTo(left, top, job);
      await setUseLayers(true, job);
    }
    await shiftTo(left, top, job, mark);
    for (let attempt = 0; attempt < MAX_CAPTURES; attempt++) {
      await nextPaint(job);
      const image = await owned(job).webContents.capturePage(
        { x: 0, y: 0, width: windowWidth, height: Math.max(height, MARK) },
        { stayHidden: true },
      );
      const size = image.getSize();
      if (!size.width || !size.height) return null;
      if (markedOf(image, windowWidth, color)) return { image, width, height };
    }

    throw new Error(`round render: no fresh frame after ${MAX_CAPTURES} captures`);
  };

  const stitched = (rows) => {
    const width = rows[0].reduce((sum, tile) => sum + tile.width, 0);
    const height = rows.reduce((sum, row) => sum + row[0].height, 0);
    const bitmap = Buffer.alloc(width * height * 4);
    let top = 0;
    for (const row of rows) {
      let left = 0;
      for (const { image, width: tileWidth, height: tileHeight } of row) {
        const source = image.toBitmap();
        const lineBytes = image.getSize().width * 4;
        for (let line = 0; line < tileHeight; line++) {
          source.copy(bitmap, ((top + line) * width + left) * 4, line * lineBytes, line * lineBytes + tileWidth * 4);
        }
        left += tileWidth;
      }
      top += row[0].height;
    }

    return { bitmap, width, height };
  };

  const tilesOf = async (rect, job) => {
    const [windowWidth, windowHeight] = owned(job).getContentSize();
    const tileWidth = windowWidth - MARK;
    const rows = [];
    try {
      for (let top = rect.y; top < rect.y + rect.height; top += windowHeight) {
        const height = Math.min(windowHeight, rect.y + rect.height - top);
        const row = [];
        for (let left = rect.x; left < rect.x + rect.width; left += tileWidth) {
          const tile = await tileAt(left, top, Math.min(tileWidth, rect.x + rect.width - left), height, job);
          if (!tile) return null;
          row.push(tile);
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
    for (const { id, device, box, screen = false, open = false, sections, opened, hiddenRows } of frames) {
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
        whole
          ? { id, device, ...(sections ? { sections } : {}), ...(opened ? { opened } : {}), hiddenRows, ...shot }
          : {
              device,
              ...(screen ? { screen } : {}),
              ...(open ? { open } : {}),
              width: shot.width,
              height: shot.height,
              ...(await keep(screen ? `${device}-screen${open ? '-open' : ''}` : device, shot)),
            },
      );
    }

    return shots;
  };

  const savePng = (path, { bitmap, width, height }) =>
    writeFile(path, nativeImage.createFromBitmap(bitmap, { width, height }).toPNG());

  const pngTo = (shotDir, variantId) => async (device, image) => {
    await mkdir(shotDir, { recursive: true });
    const path = join(shotDir, `${variantId}-${device}.png`);
    await savePng(path, image);

    return { path };
  };

  const renderAndShoot = async (input, keep, job, options) => {
    const result = await renderNow(input, job);
    owned(job);

    return keep ? { ...result, shots: await shotsOf(result.frames, keep, job, options) } : result;
  };

  const giveUpSdkPart = () => {
    const job = sdkPartJob;
    if (!job) return;
    sdkPartJob = null;
    job.stopped = true;
    job.isGivenUp = true;
    if (job.window && !job.window.isDestroyed())
      job.window.webContents.executeJavaScript('window.studioRoundRender.giveUpSdkPart()').catch(() => undefined);
  };

  /** The window as the next render needs it, once `work` of a job that was given up touches it no more. */
  const clearedAfter = (work, { window: opened }) =>
    withTimeout(
      work.catch(() => undefined),
      staleGraceMs,
      'round render giving up',
    )
      .then(() => shiftTo(0, 0, { stopped: false, window: opened }))
      .catch(stop);

  const queued = (input, keep, options) => {
    const job = { stopped: false, window: null, isGivenUp: false };
    if (input.sdkPart) sdkPartJob = job;
    else {
      waitedFor++;
      giveUpSdkPart();
    }
    let work = Promise.resolve();
    const run = queue
      .then(() => withTimeout(windowReady(), loadTimeoutMs, 'round render window load'))
      .then((opened) => {
        job.window = opened;
        work = renderAndShoot(input, keep, job, options);

        return withTimeout(work, timeoutMs, 'round render');
      });
    queue = run.then(
      () => undefined,
      () => {
        job.stopped = true;
        if (job.window && job.isGivenUp) return clearedAfter(work, job);
        // The window is still loading: destroying it would start the same slow load again for the next render.
        if (!job.window) return undefined;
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

    const told = run.catch((error) => {
      throw job.isGivenUp ? Object.assign(new Error('round render given up'), { isGivenUp: true }) : error;
    });

    return told.finally(() => {
      if (sdkPartJob === job) sdkPartJob = null;
      if (!input.sdkPart) waitedFor--;
    });
  };

  const render = (state, round, variantId, { shotDir = null } = {}) =>
    queued({ state, round, variantId, screen: !!shotDir }, shotDir ? pngTo(shotDir, variantId) : null);

  const renderBitmaps = (state, round, variantId, { device } = {}) =>
    queued({ state, round, variantId, device }, () => ({}), { whole: true });

  /** One raw bitmap for each frame of the drawings of `sdkPart`, with the box of each row as its `sections` once the frame is at rest. Any other render gives it up; it then rejects with `isGivenUp`. */
  const renderSdkPart = (state, page, sdkPart) => queued({ state, page, sdkPart }, () => ({}), { whole: true });

  /** Whether a render is open that somebody waits for. */
  const isBusy = () => waitedFor > 0;

  const stop = () => {
    if (window && !window.isDestroyed()) window.destroy();
    window = null;
    ready = null;
  };

  const open = () => {
    windowReady().catch(() => undefined);
  };

  return { open, render, renderBitmaps, renderSdkPart, isBusy, savePng, stop };
}
