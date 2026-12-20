const RENDER_TIMEOUT_MS = 30_000;
const WIDTH = 1920;
const HEIGHT = 1200;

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

/** One hidden canvas window, reused and serialised across variants: `render(state, round, variantId)` renders the variant in its desktop and phone frame and returns the measurement. */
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

  const render = (state, round, variantId) => {
    const run = queue.then(() => withTimeout(renderNow({ state, round, variantId }), timeoutMs, 'round render'));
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
