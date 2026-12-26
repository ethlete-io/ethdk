const SIDE_PX = 128;
const TIMEOUT_MS = 20_000;

const readPixelsOf = (url) => `(async () => {
  const image = new Image();
  image.src = ${JSON.stringify(url)};
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ${SIDE_PX};
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0, ${SIDE_PX}, ${SIDE_PX});
  return [...context.getImageData(0, 0, ${SIDE_PX}, ${SIDE_PX}).data];
})().catch(() => null)`;

/** Reads the RGBA pixels of the picture at each data address of a list, in a hidden window; null when Chromium cannot draw one of them. */
export const logoPixelsOf =
  ({ BrowserWindow }) =>
  async (urls) => {
    const window = new BrowserWindow({
      show: false,
      webPreferences: { contextIsolation: true, sandbox: true, offscreen: true },
    });
    let timer;
    const read = async () => {
      await window.loadURL('about:blank');
      const all = [];
      for (const url of urls) all.push(await window.webContents.executeJavaScript(readPixelsOf(url)));

      return all.includes(null) ? null : all;
    };
    try {
      window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

      return await Promise.race([read(), new Promise((resolve) => (timer = setTimeout(resolve, TIMEOUT_MS, null)))]);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      window.destroy();
    }
  };
