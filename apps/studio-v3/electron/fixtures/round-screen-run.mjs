import { app, BrowserWindow, nativeImage } from 'electron';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { gpuSwitchesOf } from '../gpu-switches.mjs';
import { freePageOf } from '../page.mjs';
import { startStateOf } from '../product-state.mjs';
import { roundRenderOf } from '../round-render.mjs';
import { localUrlOf } from '../server-ready.mjs';

const [folder, shotDir, specFile] = process.argv.slice(-3);
const workspaceRoot = fileURLToPath(new URL('../../../../', import.meta.url));
const viteChild = fileURLToPath(new URL('../vite-child.mjs', import.meta.url));

for (const [name, value] of gpuSwitchesOf(process.env, process.argv)) app.commandLine.appendSwitch(name, value);
app.on('window-all-closed', () => undefined);

const pixelOf = (image, x, y) => {
  const { width } = image.getSize();
  const at = (y * width + x) * 4;
  const bgra = image.toBitmap().subarray(at, at + 3);

  return [bgra[2], bgra[1], bgra[0]];
};

const differenceOf = (before, after) => {
  const { width, height } = after.getSize();
  const [a, b] = [before.toBitmap(), after.toBitmap()];
  const half = Math.floor(height / 2);
  const counts = [0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      if (Math.abs(a[at] - b[at]) + Math.abs(a[at + 1] - b[at + 1]) + Math.abs(a[at + 2] - b[at + 2]) > 24) {
        counts[y < half ? 0 : 1]++;
      }
    }
  }
  const area = width * half;

  return { changed: (counts[0] + counts[1]) / (width * height), upperChanged: counts[0] / area, lowerChanged: counts[1] / area };
};

app.whenReady().then(async () => {
  const vite = spawn('node', [viteChild], { cwd: workspaceRoot, stdio: ['pipe', 'pipe', 'inherit'] });
  const url = await new Promise((resolve) => {
    createInterface({ input: vite.stdout }).on('line', (line) => {
      const local = localUrlOf(stripVTControlCharacters(line));
      if (local) resolve(local);
    });
  });
  const renderer = roundRenderOf({ BrowserWindow, nativeImage, url, timeoutMs: 90_000 });
  const spec = JSON.parse(await readFile(specFile, 'utf8'));
  let code = 0;
  try {
    const state = await startStateOf(folder, { pageId: 'start' });
    const drawn = spec.variants.filter((variant) => variant.html !== undefined);
    const rounds = drawn.length
      ? [
          {
            number: 1,
            files: drawn.length,
            note: '',
            replies: [],
            variants: drawn.map(({ id, html, css }) => ({
              id,
              name: id,
              why: '',
              recommended: false,
              layout: 'free',
              page: freePageOf({ html, css }),
            })),
          },
        ]
      : state.layoutRounds;
    const results = [];
    for (const { id } of spec.variants) {
      const {
        frames,
        findings,
        shots = [],
        only = null,
      } = await renderer.render({ ...state, layoutRounds: rounds }, 1, id, {
        shotDir,
      });
      results.push({
        id,
        only,
        frames: frames.map(({ device, width, height, screen }) => ({ device, width, height, screen: !!screen })),
        findings: findings.map(({ device, kind, sectionId, element, text, numbers }) => ({
          device,
          kind,
          sectionId,
          element,
          text,
          numbers,
        })),
        shots: shots.map(({ device, screen, open, width, height, path }) => {
          const image = nativeImage.createFromPath(path);
          const { width: w, height: h } = image.getSize();
          const closed = open ? shots.find((shot) => shot.screen && !shot.open) : null;
          const difference = closed ? differenceOf(nativeImage.createFromPath(closed.path), image) : null;

          return {
            device,
            screen: !!screen,
            open: !!open,
            width,
            height,
            path,
            bottom: pixelOf(image, Math.floor(w / 2), h - 12),
            ...difference,
          };
        }),
      });
    }
    console.log(`RESULT ${JSON.stringify(results)}`);
  } catch (error) {
    console.log(`RESULT ${JSON.stringify({ error: error.message })}`);
    code = 1;
  } finally {
    renderer.stop();
    vite.stdin.end();
  }
  setTimeout(() => app.exit(code), 500);
});
