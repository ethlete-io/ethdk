import { existsSync } from 'node:fs';
import { runningStudioOf } from './cell-picture.mts';
import { mergedNamesOf } from './merged-parts.mts';

export type PartContrast = { part: string; hints: string[] };
export type MergedContrast = { parts: PartContrast[]; unshown: string[]; missing: string | null };

const SETTLE_MS = 300;
const HINT_WAIT_MS = 8000;
const PART_WAIT_MS = 30000;
const PAGES = 8;

/** Opens every merged non-theme part of a product in the running Studio and returns the parts with text under WCAG AA. */
export const mergedContrastOf = async (designRoot: string, product: string): Promise<MergedContrast> => {
  const running = runningStudioOf(designRoot);
  if (!running) return { parts: [], unshown: [], missing: 'Studio v2 does not run for this project' };

  const parts = mergedNamesOf(designRoot, product).filter(({ isTheme, file }) => !isTheme && existsSync(file));
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const failing: PartContrast[] = [];
  const unshown: string[] = [];

  try {
    const queue = [...parts];
    const worker = async () => {
      const page = await browser.newPage({ viewport: { width: 2400, height: 1600 }, locale: 'de-DE' });
      for (let next = queue.shift(); next; next = queue.shift()) {
        const { part } = next;
        await page.goto(`${running.url}/#${encodeURIComponent(`${product}:${part}`)}`);
        const cell = page.locator('[data-direction-root] > :not(style)');
        const board = page.locator('[data-foundation-board]');
        const shows = await cell
          .or(board)
          .first()
          .waitFor({ timeout: PART_WAIT_MS })
          .then(
            () => true,
            () => false,
          );
        if (!shows) unshown.push(part);
        else if (await cell.count()) {
          const hints = await settledHintsOf(page);
          if (hints.length) failing.push({ part, hints });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(PAGES, parts.length) }, worker));
  } catch (error) {
    const reason = error instanceof Error ? error.message.split('\n')[0] : String(error);
    return { parts: failing, unshown, missing: `Studio could not show the merged parts (${reason})` };
  } finally {
    await browser.close();
  }

  return { parts: failing, unshown, missing: null };
};

const settledHintsOf = async (page: import('playwright').Page) => {
  const read = async () =>
    [
      ...new Set(
        (await page.locator('[data-direction-layout-hint="contrast"]').allInnerTexts()).map((text) =>
          text.replace(/\s+/gu, ' ').trim(),
        ),
      ),
    ].sort();
  const deadline = Date.now() + HINT_WAIT_MS;
  let last = await read();
  let stableSince = Date.now();
  while (Date.now() < deadline && Date.now() - stableSince < SETTLE_MS) {
    await page.waitForTimeout(200);
    const next = await read();
    if (next.join('\n') !== last.join('\n')) {
      last = next;
      stableSince = Date.now();
    }
  }
  return last;
};
