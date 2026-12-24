import { existsSync, readdirSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeAtomic } from './atomic-write.mjs';

const STILLS_DIR = 'assets/stills';
const STILLS = 4;
const TIMEOUT_MS = 20_000;

const readStillsOf = (url) => `(async () => {
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  const once = (type, act) => new Promise((resolve, reject) => {
    video.addEventListener(type, resolve, { once: true });
    video.addEventListener('error', () => reject(new Error('error')), { once: true });
    act?.();
  });
  await once('loadeddata', () => (video.src = ${JSON.stringify(url)}));
  if (!video.videoWidth) return null;
  const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const context = canvas.getContext('2d');
  const length = Number.isFinite(video.duration) ? video.duration : 0;
  const stills = [];
  for (let index = 0; index < (length ? ${STILLS} : 1); index++) {
    if (length) await once('seeked', () => (video.currentTime = (length * (index + 0.1)) / ${STILLS}));
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    stills.push(canvas.toDataURL('image/jpeg', 0.85));
  }
  return stills;
})().catch(() => null)`;

/** Reads still pictures (JPEG bytes) spread over the video at a path, in a hidden silent window; null when Chromium cannot play it. */
export const videoStillsOf = ({ BrowserWindow }) => {
  let queue = Promise.resolve();
  const read = async (path) => {
    const window = new BrowserWindow({
      show: false,
      // Without it a canvas that drew a local file cannot be read.
      webPreferences: { contextIsolation: true, sandbox: true, offscreen: true, webSecurity: false },
    });
    let timer;
    try {
      window.webContents.setAudioMuted(true);
      window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      const stills = await Promise.race([
        window
          .loadURL('about:blank')
          .then(() => window.webContents.executeJavaScript(readStillsOf(pathToFileURL(path).href))),
        new Promise((resolve) => (timer = setTimeout(resolve, TIMEOUT_MS, null))),
      ]);

      return stills?.map((url) => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')) ?? null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      window.destroy();
    }
  };

  return (path) => (queue = queue.then(() => read(path)));
};

/** The still pictures of the video `id`, by their place in the product `folder`. */
export const stillsIn = (folder, id) =>
  existsSync(join(folder, STILLS_DIR))
    ? readdirSync(join(folder, STILLS_DIR))
        .filter((name) => name.replace(/-\d+\.jpg$/u, '') === id && name !== id)
        .sort()
        .map((name) => `${STILLS_DIR}/${name}`)
    : [];

/** Makes `stills` the still pictures of the asset `id`; the page shows the first one until the video runs. */
export async function writeStills(folder, id, stills) {
  await Promise.all(stillsIn(folder, id).map((file) => rm(join(folder, file), { force: true })));
  if (!stills.length) return;
  await mkdir(join(folder, STILLS_DIR), { recursive: true });
  for (const [index, bytes] of stills.entries())
    await writeAtomic(join(folder, STILLS_DIR, `${id}-${index + 1}.jpg`), bytes);
}
