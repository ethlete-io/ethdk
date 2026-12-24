import { app, BrowserWindow, nativeImage } from 'electron';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { allowDesignRoot } from '../design-root.mjs';
import { gpuSwitchesOf } from '../gpu-switches.mjs';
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

  return {
    changed: (counts[0] + counts[1]) / (width * height),
    upperChanged: counts[0] / area,
    lowerChanged: counts[1] / area,
  };
};

/** The middle pixel of the first section on `device`, drawn twice with everything that moves stopped. */
const stoppedMiddlesOf = async (renderer, state, id, device) => {
  const middles = [];
  for (let at = 0; at < 2; at++) {
    const { shots } = await renderer.renderBitmaps(state, 1, id, { device });
    const [{ bitmap, width, height, sections }] = shots;
    const [box] = sections;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2].map(Math.floor);
    middles.push(pixelOf(nativeImage.createFromBitmap(bitmap, { width, height }), x, y));
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }

  return middles;
};

const writeStill = async ({ path, color: [red, green, blue] }) => {
  const [width, height] = [64, 48];
  const bitmap = Buffer.alloc(width * height * 4, Buffer.from([blue, green, red, 255]));
  await mkdir(dirname(join(folder, path)), { recursive: true });
  await writeFile(join(folder, path), nativeImage.createFromBitmap(bitmap, { width, height }).toJPEG(100));
};

const writeRound = async (variants) => {
  const dir = join(folder, 'pages', 'start', 'layouts-round-1');
  await mkdir(dir, { recursive: true });
  for (const [index, { id, html, css, component }] of variants.entries()) {
    if (component !== undefined) await writeFile(join(dir, `${id}.component.ts`), component);
    await writeFile(join(dir, `${id}.html`), html);
    await writeFile(join(dir, `${id}.css`), css);
    await writeFile(join(dir, `${id}.json`), JSON.stringify({ name: id, why: id, recommended: index === 0 }));
  }
};

app.whenReady().then(async () => {
  const vite = spawn('node', [viteChild], { cwd: workspaceRoot, stdio: ['pipe', 'pipe', 'inherit', 'ipc'] });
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
    await allowDesignRoot(vite, resolvePath(folder, '../../..'));
    const drawn = spec.variants.filter((variant) => variant.html !== undefined);
    if (drawn.length) await writeRound(drawn);
    if (spec.still) await writeStill(spec.still);
    const state = await startStateOf(folder, { pageId: 'start' });
    const results = [];
    for (const { id } of spec.variants) {
      const { frames, findings, shots = [], only = null } = await renderer.render(state, 1, id, { shotDir });
      const variant = state.layoutRounds.find(({ number }) => number === 1)?.variants.find((one) => one.id === id);
      const { component } = variant?.page ?? {};
      if (!component || component.error) {
        throw new Error(`${id}: ${component?.error ?? (state.errors.join('\n') || 'no design component')}`);
      }
      const stopped = spec.stoppedOn ? await stoppedMiddlesOf(renderer, state, id, spec.stoppedOn) : null;
      results.push({
        id,
        stopped,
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
