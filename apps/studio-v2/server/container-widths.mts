import type { Browser } from 'playwright';
import { importedPieceOf, mergedPartsOf, mergedPartUsersOf } from './merged-parts.mts';
import { pageDrawingsOf } from './page-drawings.mts';
import { productWidthsOf } from './product-widths.mts';
import { type RunningStudio, runningStudioOf } from './running-studio.mts';
import { timeStep } from './step-times.mts';

export type ContainerWidth = { user: string; width: number | null };

type Box = {
  clientWidth: number;
  parentElement: Box | null;
  style: {
    display: string;
    getPropertyValue: (name: string) => string;
    setProperty: (name: string, value: string) => void;
  };
  querySelector: (selector: string) => Box | null;
  ownerDocument: {
    defaultView: {
      getComputedStyle: (box: Box) => { display: string; paddingLeft: string; paddingRight: string };
    } | null;
  };
};

const RENDER_TIMEOUT = 60000;
const CHILD_TIMEOUT = 10000;
const VIEWPORT = { width: 2400, height: 1600 };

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

const distinct = (widths: number[]) => [...new Set(widths)].sort((a, b) => a - b);

const caseWidthsOf = async (designRoot: string, product: string, part: string) => {
  if (part.startsWith('pages/')) return distinct(productWidthsOf(designRoot, product).map(({ width }) => width));

  const drawings = await pageDrawingsOf(designRoot, product, part).catch(() => null);
  return distinct(drawings?.drawings.flatMap(({ width }) => (width ? [width.width] : [])) ?? []);
};

const isFoundation = (part: string) => part.startsWith('foundations/');

const storedWidthsOf = async (
  designRoot: string,
  product: string,
  user: string,
  seen: ReadonlySet<string> = new Set(),
): Promise<number[]> => {
  const own = await caseWidthsOf(designRoot, product, user);
  if (own.length || seen.has(user)) return own;

  const next = new Set([...seen, user]);
  const inherited = await Promise.all(
    (mergedPartUsersOf(designRoot, product).get(user) ?? []).map((outer) =>
      storedWidthsOf(designRoot, product, outer, next),
    ),
  );
  return distinct(inherited.flat());
};

const foundationWidthsOf = async (designRoot: string, product: string, part: string): Promise<ContainerWidth[]> => {
  const users = mergedPartUsersOf(designRoot, product).get(part) ?? [];
  const perUser = await Promise.all(users.map((user) => storedWidthsOf(designRoot, product, user)));

  return users.flatMap((user, index): ContainerWidth[] => {
    const widths = perUser[index] ?? [];
    return widths.length ? widths.map((width) => ({ user, width })) : [{ user, width: null }];
  });
};

const measureIn = async (
  browser: Browser,
  running: RunningStudio,
  designRoot: string,
  product: string,
  part: string,
  seen: ReadonlySet<string>,
  measuredParts: Map<string, Promise<ContainerWidth[]>>,
): Promise<ContainerWidth[]> => {
  const users = timeStep(`find users of ${part}`, () => mergedPartUsersOf(designRoot, product).get(part) ?? []);
  if (!users.length) return [];

  const selectors = childSelectorsOf(designRoot, product, part, users);
  const rendering = users.filter((user) => selectors.get(user));
  if (!rendering.length) return users.map((user) => ({ user, width: null }));

  const usersOf = (user: string) => {
    let measured = measuredParts.get(user);
    if (!measured) {
      measured = measureIn(browser, running, designRoot, product, user, new Set([...seen, part]), measuredParts);
      measuredParts.set(user, measured);
    }
    return measured;
  };
  const userWidths = new Map<string, number[]>();
  for (const user of rendering) {
    const own = await timeStep(`case widths ${user}`, () => caseWidthsOf(designRoot, product, user));
    if (own.length || seen.has(user)) {
      userWidths.set(user, own);
      continue;
    }

    const inherited = distinct(
      (await timeStep(`measure users of ${user}`, () => usersOf(user))).flatMap(({ width }) =>
        width === null ? [] : [width],
      ),
    );
    userWidths.set(
      user,
      inherited.length ? inherited : distinct(productWidthsOf(designRoot, product).map(({ width }) => width)),
    );
  }

  const page = await browser.newPage({ viewport: VIEWPORT, locale: 'de-DE' });
  const measured: ContainerWidth[] = [];
  try {
    await timeStep(`open ${part} in Studio`, () =>
      page.goto(`${running.url}/#${encodeURIComponent(`${product}:${part}`)}`),
    );

    for (const user of users) {
      const selector = selectors.get(user);
      const frame = page.locator(`[data-part-user] [data-sk-frame][data-sk-sketch="${product}:${user}"]`).first();
      const rendered =
        selector &&
        (await timeStep(`render ${user}`, async () => {
          await timeStep(
            'open user',
            () =>
              page
                .getByRole('button', { name: user, exact: true })
                .and(page.locator('button[data-part-user-open]'))
                .click({ timeout: RENDER_TIMEOUT }),
            RENDER_TIMEOUT,
          );
          await timeStep(
            'compile and render user',
            () =>
              frame
                .locator('[data-direction-root] > :not(style), [role="alert"], :scope > p:not([data-cell-loading])')
                .first()
                .waitFor({ state: 'attached', timeout: RENDER_TIMEOUT }),
            RENDER_TIMEOUT,
          );
          await timeStep(
            `show ${part}`,
            () => frame.locator(`[data-direction-root] ${selector}`).first().waitFor({ timeout: CHILD_TIMEOUT }),
            CHILD_TIMEOUT,
          );
        }).then(
          () => true,
          () => false,
        ));
      if (!rendered) {
        measured.push({ user, width: null });
        continue;
      }

      const widths = userWidths.get(user) ?? [];
      const found: (number | null)[] = [];
      await timeStep(`measure ${user}`, async () => {
        await page.evaluate('document.fonts.ready');
        await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');

        for (const width of widths.length ? widths : [null]) {
          if (width !== null) await page.setViewportSize({ width, height: VIEWPORT.height });
          found.push(
            await frame.evaluate(
              (element, { childSelector, userWidth }) => {
                const frameElement = element as unknown as Box;
                const root = frameElement.querySelector('[data-direction-root]');
                const child = root?.querySelector(childSelector);
                const view = frameElement.ownerDocument.defaultView;
                if (!root || !child || !view) return null;

                const blockAncestors: Box[] = [];
                for (let node = child.parentElement; node && node !== root; node = node.parentElement) {
                  const display = view.getComputedStyle(node).display;
                  if (display !== 'inline' && display !== 'contents') blockAncestors.push(node);
                }

                const containerWidth = () => {
                  const shown = blockAncestors.map((node) => node.clientWidth);
                  const childDisplay = child.style.display;
                  child.style.display = 'none';
                  const container = blockAncestors.find((node, index) => node.clientWidth === shown[index]);
                  child.style.display = childDisplay;
                  if (!container) return null;

                  const style = view.getComputedStyle(container);
                  return Math.round(
                    container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
                  );
                };

                const set = (target: Box, property: string, value: string) => {
                  const before = target.style.getPropertyValue(property);
                  target.style.setProperty(property, value);
                  return () => target.style.setProperty(property, before);
                };

                if (userWidth !== null) {
                  const restore = [
                    set(frameElement, 'width', `${userWidth}px`),
                    set(frameElement, 'container-type', 'inline-size'),
                  ];
                  const width = containerWidth();
                  restore.forEach((undo) => undo());
                  return width;
                }

                const width = containerWidth();
                const restore = set(root, 'width', `${root.clientWidth + 397}px`);
                const widerWidth = containerWidth();
                restore();

                return width === widerWidth ? width : null;
              },
              { childSelector: selector, userWidth: width },
            ),
          );
        }
        await page.setViewportSize(VIEWPORT);
      });

      const known = distinct(found.flatMap((width) => (width === null ? [] : [width])));
      measured.push(...(known.length ? known.map((width) => ({ user, width })) : [{ user, width: null }]));
    }
  } finally {
    await page.close();
  }

  return measured;
};

/**
 * Measures the width of the container `part` lives in inside each merged part that uses it, in the running Studio
 * for `designRoot`: the content width of the nearest block box around the embedded part that does not size itself
 * to it. A user is measured at each of its own widths: a page at the product's widths, a part at the widths its cases
 * name, otherwise at the container widths of its own users, and at the product's widths when those give none; a user
 * gives one entry per distinct width. A width is null when Studio does not run, the user does not render the part, or
 * the render fails.
 * A foundation has no element to measure: each of its users gets its own stored widths, or those of the pages around
 * it, without a browser.
 */
export const containerWidthsOf = async (
  designRoot: string,
  product: string,
  part: string,
): Promise<ContainerWidth[]> => {
  if (isFoundation(part))
    return timeStep('stored widths of users', () => foundationWidthsOf(designRoot, product, part));

  const users = timeStep('find users', () => mergedPartUsersOf(designRoot, product).get(part) ?? []);
  const running = users.length ? timeStep('find running Studio', () => runningStudioOf(designRoot)) : null;
  if (!running) return users.map((user) => ({ user, width: null }));

  const browser = await timeStep('launch browser', async () => {
    const { chromium } = await import('playwright');
    return chromium.launch();
  });

  try {
    return await measureIn(browser, running, designRoot, product, part, new Set(), new Map());
  } catch {
    return users.map((user) => ({ user, width: null }));
  } finally {
    await browser.close();
  }
};
