import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const RENDER_TIMEOUT_MS = 30_000;
const WIDTH = 1920;
const HEIGHT = 1200;
const MAX_SHOT_EDGE = 8000;

const KIND_TEXT = {
  overflow: ({ numbers }) =>
    `ragt über den Rand (${numbers.left}–${numbers.right} px bei ${numbers.frameWidth} px Breite)`,
  cut: ({ numbers }) =>
    `Text abgeschnitten (Box ${numbers.boxWidth}×${numbers.boxHeight} px, Text ${numbers.textWidth} px breit)`,
  squeezed: ({ numbers }) =>
    `schmaler als sein Inhalt (${numbers.width} px breit, Inhalt braucht ${numbers.contentWidth} px)`,
  covered: ({ numbers }) => `feste Fläche (${numbers.top}–${numbers.bottom} px) liegt über Inhalt`,
  'grid-edge': ({ numbers }) =>
    `Inhaltskante bei ${numbers.at} px, Rahmenkante bei ${numbers.frameEdge} px: richte ihn an var(--frame-margin) aus oder gib dem Bereich, der bis zum Rand reichen soll, class="breakout"`,
  'grid-gap': ({ numbers }) =>
    `Abschnittsabstand ${numbers.gap} px ist kein Abstände-Token${numbers.frameGap === undefined ? '' : ` (Rahmen: ${numbers.frameGap} px)`}: nutze var(--frame-gap)`,
  'grid-missing': ({ numbers }) =>
    numbers.margin === undefined
      ? 'kein Inhaltsrahmen angegeben: setze --frame-margin und --frame-gap (Abstände-Token) auf .page-areas'
      : `Inhaltsrahmen ist kein Abstände-Token (Rand ${numbers.margin} px, Abstand ${numbers.gap} px): setze --frame-margin und --frame-gap auf var(--space-N)`,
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

/** One hidden canvas window, reused and serialised across variants: `render(state, round, variantId, { shotDir })` renders the variant in its desktop and phone frame and returns the measurement; with `shotDir` it also writes a PNG of each frame there and returns them as `shots`. */
export function roundRenderOf({ BrowserWindow, url, timeoutMs = RENDER_TIMEOUT_MS }) {
  let window = null;
  let ready = null;
  let queue = Promise.resolve();

  const windowReady = () => {
    if (ready && window && !window.isDestroyed()) return ready;
    window = new BrowserWindow({
      show: false,
      width: WIDTH,
      height: HEIGHT,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
    });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    ready = window
      .loadURL(new URL('canvas.html', url).href)
      .then(() =>
        window.webContents.executeJavaScript(
          `new Promise((resolve) => { const check = () => (window.studioRoundRender ? resolve(true) : setTimeout(check, 20)); check(); })`,
        ),
      );
    ready.catch(() => {
      ready = null;
    });

    return ready;
  };

  const renderNow = (input) =>
    windowReady().then(() =>
      window.webContents.executeJavaScript(`window.studioRoundRender.render(${JSON.stringify(input)})`),
    );

  const shotsOf = async (frames, shotDir, variantId) => {
    const placed = frames.filter(({ box }) => box && box.width >= 1 && box.height >= 1);
    if (!placed.length) return [];
    await mkdir(shotDir, { recursive: true });
    const [width, height] = window.getContentSize();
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
      window.setContentSize(right, bottom);
      await window.webContents.executeJavaScript(
        'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))',
      );
    }
    try {
      const shots = [];
      for (const { device, box } of placed) {
        const x = Math.max(0, Math.round(box.x));
        const y = Math.max(0, Math.round(box.y));
        const rect = {
          x,
          y,
          width: Math.min(Math.round(box.width), right - x),
          height: Math.min(Math.round(box.height), bottom - y),
        };
        if (rect.width < 1 || rect.height < 1) continue;
        const image = await window.webContents.capturePage(rect, { stayHidden: true });
        const size = image.getSize();
        if (!size.width || !size.height) continue;
        const path = join(shotDir, `${variantId}-${device}.png`);
        await writeFile(path, image.toPNG());
        shots.push({ device, path, width: size.width, height: size.height });
      }

      return shots;
    } finally {
      if (grown && !window.isDestroyed()) window.setContentSize(width, height);
    }
  };

  const renderAndShoot = async (input, shotDir) => {
    const result = await renderNow(input);

    return shotDir ? { ...result, shots: await shotsOf(result.frames, shotDir, input.variantId) } : result;
  };

  const render = (state, round, variantId, { shotDir = null } = {}) => {
    const run = queue.then(() =>
      withTimeout(renderAndShoot({ state, round, variantId }, shotDir), timeoutMs, 'round render'),
    );
    queue = run.catch(() => undefined);

    return run;
  };

  const stop = () => {
    if (window && !window.isDestroyed()) window.destroy();
    window = null;
    ready = null;
  };

  return { render, stop };
}
