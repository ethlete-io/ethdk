import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Page } from 'playwright';
import type { RebuildVerdictEntry } from '../src/app/part-cases.types.ts';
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
  const host =
    address.address === '::1'
      ? 'localhost'
      : ['::', '0.0.0.0'].includes(address.address)
        ? '127.0.0.1'
        : address.address;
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

const FOCUS_ROOM = 4;
const SIDES = [
  { key: 'before', label: 'vorher' },
  { key: 'after', label: 'nachher' },
] as const;

const firstLineOf = (error: unknown) => (error instanceof Error ? error.message.split('\n')[0] : String(error));
const unknownFor = (ids: string[], reason: string) =>
  Object.fromEntries(ids.map((id): [string, RebuildVerdictEntry] => [id, { verdict: 'unknown', reason }]));

const pairVerdictOf = async (page: Page, id: string): Promise<RebuildVerdictEntry> => {
  const row = page.locator(`[data-rebuild-case="${id.replaceAll('"', '\\"')}"]`);
  const shots: Buffer[] = [];

  for (const side of SIDES) {
    const frame = row.locator(`[data-rebuild-side="${side.key}"] [data-sk-frame]`);
    if (
      !(await frame.waitFor({ timeout: 30000 }).then(
        () => true,
        () => false,
      ))
    )
      return { verdict: 'unknown', reason: `Kein Render ${side.label}.` };

    await frame.locator('[data-direction-root] > :not(style), :scope > p').first().waitFor({ timeout: 30000 });
    const failure = frame.locator(':scope > p');
    if (await failure.count())
      return {
        verdict: 'unknown',
        reason: `Render ${side.label} fehlgeschlagen: ${(await failure.first().textContent())?.trim() ?? ''}`,
      };

    await frame.scrollIntoViewIfNeeded();
    const box = await frame.boundingBox();
    if (!box) return { verdict: 'unknown', reason: `Render ${side.label} ist nicht sichtbar.` };
    const scroll = await page.evaluate<{ x: number; y: number }>('({ x: scrollX, y: scrollY })');
    shots.push(
      await page.screenshot({
        clip: {
          x: box.x + scroll.x - FOCUS_ROOM,
          y: box.y + scroll.y - FOCUS_ROOM,
          width: box.width + 2 * FOCUS_ROOM,
          height: box.height + 2 * FOCUS_ROOM,
        },
        animations: 'disabled',
        caret: 'hide',
      }),
    );
  }

  const [before, after] = shots;

  return before && after?.equals(before)
    ? { verdict: 'unchanged', reason: null }
    : { verdict: 'changed', reason: null };
};

/**
 * Renders every before/after pair of a published rebuild in the running Studio for `studioDesignRoot` (the consumer's
 * design root) and compares their pixels. Each case is unchanged, changed or unknown with the reason it could not be
 * compared.
 */
export const rebuildVerdictsOf = async (
  studioDesignRoot: string,
  address: { owner: string; part: string; consumer: string },
  revision: number,
  ids: string[],
): Promise<Record<string, RebuildVerdictEntry>> => {
  const running = runningStudioOf(studioDesignRoot);
  if (!running) return unknownFor(ids, 'Studio v2 läuft für dieses Projekt nicht.');

  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const verdicts: Record<string, RebuildVerdictEntry> = {};

  try {
    const page = await browser.newPage({ viewport: { width: 2400, height: 1600 }, locale: 'de-DE' });
    const query = new URLSearchParams({ consumer: address.consumer });
    await page.goto(`${running.url}/?${query}#${encodeURIComponent(`${address.owner}:${address.part}`)}`);
    await page.locator(`[data-rebuild-pairs][data-revision="${revision}"]`).waitFor({ timeout: 60000 });
    await page.evaluate('document.fonts.ready');

    for (const id of ids)
      verdicts[id] = await pairVerdictOf(page, id)
        .catch(() => pairVerdictOf(page, id))
        .catch((error: unknown) => ({
          verdict: 'unknown' as const,
          reason: `Vergleich fehlgeschlagen (${firstLineOf(error)})`,
        }));
  } catch (error) {
    return { ...unknownFor(ids, `Studio konnte den Neuaufbau nicht zeigen (${firstLineOf(error)})`), ...verdicts };
  } finally {
    await browser.close();
  }

  return verdicts;
};
