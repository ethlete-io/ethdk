import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { sketchDirOf, writeFileMaking } from './sketch-actions.mts';
import { DIRECTION_ENTRY } from './sketch-store.mts';

type RunningStudio = { url: string; pid: number };

const MAX_VIEWPORT_HEIGHT = 16000;

const hashOf = (designRoot: string) => createHash('sha1').update(resolve(designRoot)).digest('hex').slice(0, 16);

const studioFileOf = (designRoot: string) => join(tmpdir(), 'studio-v2-servers', `${hashOf(designRoot)}.json`);

const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** Records the URL of the Studio server that shows this design root, so the agent script can picture its cells. */
export const recordStudioUrl = (designRoot: string, address: AddressInfo | string | null) => {
  if (!address || typeof address === 'string') return;
  const host = ['::', '0.0.0.0', '::1'].includes(address.address) ? '127.0.0.1' : address.address;
  writeFileMaking(
    studioFileOf(designRoot),
    JSON.stringify({ url: `http://${host}:${address.port}`, pid: process.pid }),
  );
};

/** Forgets the Studio URL of this design root when it still belongs to this process. */
export const forgetStudioUrl = (designRoot: string) => {
  const running = runningStudioOf(designRoot);
  if (running?.pid === process.pid) rmSync(studioFileOf(designRoot), { force: true });
};

const runningStudioOf = (designRoot: string): RunningStudio | null => {
  try {
    const running = JSON.parse(readFileSync(studioFileOf(designRoot), 'utf8')) as RunningStudio;
    return isAlive(running.pid) ? running : null;
  } catch {
    return null;
  }
};

type CellPictures = { pictures: Record<string, string>; missing: string | null };

/**
 * Renders each direction's cell in the running Studio for `studioDesignRoot` (the design root itself, or for an SDK
 * sketch the design root of the project Studio runs for) and saves it as a PNG, keyed by direction.
 * `missing` says why no picture exists when Studio does not run or cannot render.
 */
export const cellPicturesOf = async (
  designRoot: string,
  product: string,
  sketch: string,
  directions: string[],
  studioDesignRoot = designRoot,
): Promise<CellPictures> => {
  const running = runningStudioOf(studioDesignRoot);
  if (!running) return { pictures: {}, missing: 'Studio v2 does not run for this project' };

  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const newest = Math.max(
    0,
    ...directions
      .map((key) => join(sketchDir, key, DIRECTION_ENTRY))
      .map((file) => (existsSync(file) ? statSync(file).mtimeMs : 0)),
  );
  const settle = newest + 1000 - Date.now();
  if (settle > 0) await new Promise((done) => setTimeout(done, settle));

  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const pictures: Record<string, string> = {};

  try {
    const page = await browser.newPage({ viewport: { width: 2400, height: 1600 }, locale: 'de-DE' });
    await page.goto(`${running.url}/#${encodeURIComponent(`${product}/${sketch}`)}`);
    const folder = join(tmpdir(), 'studio-v2-pictures', hashOf(designRoot));
    mkdirSync(folder, { recursive: true });

    for (const direction of directions) {
      const frame = page
        .locator(`section[data-round] et-direction-cell[data-direction="${direction}"]:not([data-change-before])`)
        .last()
        .locator('[data-sk-frame]');
      await frame.locator('[data-direction-root] > :not(style), [role="alert"], p').first().waitFor({ timeout: 60000 });
      await page.evaluate('document.fonts.ready');
      await page.waitForTimeout(300);
      const hidden = await frame.evaluate((element) => {
        for (let node = element.parentElement; node; node = node.parentElement) {
          const overflowY = element.ownerDocument.defaultView?.getComputedStyle(node).overflowY;
          if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
            return node.scrollHeight - node.clientHeight;
          }
        }
        return 0;
      });
      if (hidden > 0) {
        const { height } = page.viewportSize() ?? { height: 0 };
        await page.setViewportSize({ width: 2400, height: Math.min(MAX_VIEWPORT_HEIGHT, height + hidden) });
        await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
      }
      const file = join(folder, `${product}-${sketch}-${direction}.png`);
      await frame.screenshot({ path: file, timeout: 15000 });
      pictures[direction] = file;
    }
  } catch (error) {
    return {
      pictures,
      missing: `Studio could not render the cell (${error instanceof Error ? error.message.split('\n')[0] : error})`,
    };
  } finally {
    await browser.close();
  }

  return { pictures, missing: null };
};
