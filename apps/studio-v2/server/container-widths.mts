import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { importedPieceOf, mergedPartsOf, mergedPartUsersOf } from './merged-parts.mts';

export type ContainerWidth = { user: string; width: number | null };

type RunningStudio = { url: string; pid: number };

const RENDER_TIMEOUT = 60000;

const runningStudioOf = (designRoot: string): RunningStudio | null => {
  const hash = createHash('sha1').update(resolve(designRoot)).digest('hex').slice(0, 16);

  try {
    const running = JSON.parse(
      readFileSync(join(tmpdir(), 'studio-v2-servers', `${hash}.json`), 'utf8'),
    ) as RunningStudio;
    process.kill(running.pid, 0);
    return running;
  } catch {
    return null;
  }
};

const childSelectorsOf = (designRoot: string, product: string, part: string, users: string[]) => {
  const merged = mergedPartsOf(designRoot, product);
  const child = merged.find((entry) => entry.part === part);

  return new Map(
    users.map((user) => {
      const file = merged.find((entry) => entry.part === user)?.file;
      const piece = child && file ? importedPieceOf(file, part) : null;

      return [user, child?.exports.find((entry) => entry.name === piece)?.selector ?? null];
    }),
  );
};

/**
 * Measures the width of the container `part` lives in inside each merged part that uses it, in the running Studio
 * for `designRoot`: the content width of the nearest block box around the embedded part. A width is null when
 * Studio does not run, the user does not render the part, the render fails, or the container follows the width of
 * Studio's preview cell because the user sets none.
 */
export const containerWidthsOf = async (
  designRoot: string,
  product: string,
  part: string,
): Promise<ContainerWidth[]> => {
  const users = mergedPartUsersOf(designRoot, product).get(part) ?? [];
  const widths = new Map<string, number | null>(users.map((user) => [user, null]));
  const running = users.length ? runningStudioOf(designRoot) : null;
  if (!running) return users.map((user) => ({ user, width: null }));

  const selectors = childSelectorsOf(designRoot, product, part, users);
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();

  const measure = async () => {
    const page = await browser.newPage({ viewport: { width: 2400, height: 1600 }, locale: 'de-DE' });
    await page.goto(`${running.url}/#${encodeURIComponent(`${product}:${part}`)}`);

    for (const user of users) {
      const selector = selectors.get(user);
      if (!selector) continue;

      const frame = page.locator(`[data-sk-frame][data-sk-sketch="${product}:${user}"]`).first();
      const rendered = await frame
        .locator('[data-direction-root] > :not(style), [role="alert"], :scope > p')
        .first()
        .waitFor({ timeout: RENDER_TIMEOUT })
        .then(
          () => true,
          () => false,
        );
      if (!rendered) continue;

      await page.evaluate('document.fonts.ready');
      await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
      widths.set(
        user,
        await frame.evaluate((element, childSelector) => {
          const root = element.querySelector<Element & { style: { width: string } }>('[data-direction-root]');
          const view = element.ownerDocument.defaultView;
          if (!root || !view) return null;

          const containerWidth = () => {
            for (
              let node = root.querySelector(childSelector)?.parentElement;
              node && node !== root;
              node = node.parentElement
            ) {
              const style = view.getComputedStyle(node);
              if (style.display === 'inline' || style.display === 'contents') continue;

              return Math.round(node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
            }

            return null;
          };

          const width = containerWidth();
          const rootWidth = root.style.width;
          root.style.width = `${root.clientWidth + 397}px`;
          const widerWidth = containerWidth();
          root.style.width = rootWidth;

          return width === widerWidth ? width : null;
        }, selector),
      );
    }
  };

  await measure()
    .catch(() => undefined)
    .finally(() => browser.close());

  return users.map((user) => ({ user, width: widths.get(user) ?? null }));
};
