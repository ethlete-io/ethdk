import { Browser } from '../thumb';
import { playwrightTimeoutOf } from '../wait';

type Page = Awaited<ReturnType<Awaited<ReturnType<Browser['newContext']>>['newPage']>>;

type Locator = ReturnType<Page['locator']>;

const REACH_MS = 1_000;

/**
 * The point of `target` a pointer reaches when its centre lies under another element, such as a draft card laid over a
 * comment target; `undefined` when the centre is reachable or no point of the target is.
 */
export const reachablePointOf = (target: Locator) =>
  target
    .evaluate(
      (element) => {
        const box = element.getBoundingClientRect();
        const reaches = (x: number, y: number) => {
          const hit = element.ownerDocument.elementFromPoint(x, y);

          return !!hit && (hit === element || element.contains(hit));
        };

        if (reaches(box.left + box.width / 2, box.top + box.height / 2)) return undefined;

        const steps = [0.1, 0.3, 0.5, 0.7, 0.9];

        for (const dy of steps)
          for (const dx of steps)
            if (reaches(box.left + box.width * dx, box.top + box.height * dy))
              return { x: box.width * dx, y: box.height * dy };

        return undefined;
      },
      undefined,
      { timeout: REACH_MS },
    )
    .catch(() => undefined);

/**
 * Types into a text-entry control; a native `<select>` takes no text, so it picks an option other than the current one,
 * and so does a custom combobox that is no text field: it opens and clicks an option that is not selected.
 */
export const enterValue = async (target: Locator, timeout: number) => {
  const other = await target.evaluate((element) =>
    element instanceof HTMLSelectElement
      ? ([...element.options].find((option) => !option.disabled && option.index !== element.selectedIndex)?.value ??
        null)
      : undefined,
  );

  if (other !== undefined) {
    if (other !== null) await target.selectOption(other, { timeout });

    return;
  }

  const typable = await target.evaluate(
    (element) =>
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      (element instanceof HTMLElement && element.isContentEditable),
  );

  if (typable) {
    await target.fill('a', { timeout });

    return;
  }

  await target.click({ timeout });

  const listbox = await target.getAttribute('aria-controls', { timeout });
  const scope = listbox ? target.page().locator(`[id="${listbox}"]`) : target.page();

  await scope
    .locator('[role="option"]:not([aria-selected="true"]):not([aria-disabled="true"])')
    .first()
    .click({ timeout });
};

const ACTIVE_STEP_MS = 1_000;

/**
 * Focuses the element a key press goes to: for an option, the element that controls its listbox, moved onto the option
 * with the arrow keys until its `aria-activedescendant` names it; for any other element, the element itself.
 */
export const focusKeyTarget = async (options: { page: Page; target: Locator; timeout: number }): Promise<Locator> => {
  const { page, target, timeout } = options;
  const box = target.locator('xpath=ancestor::*[@role="listbox"][1]');
  const listbox =
    (await target.getAttribute('role', { timeout })) === 'option' && (await box.count()) > 0
      ? await box.getAttribute('id', { timeout })
      : null;
  const ownerSelector = `[aria-controls~="${listbox}"], [aria-owns~="${listbox}"]`;
  const owner = listbox ? page.locator(ownerSelector).first() : null;

  if (!listbox || !owner || (await owner.count()) === 0) {
    await target.focus({ timeout });

    return target;
  }

  const id = await target.getAttribute('id', { timeout });
  const steps = (await page.locator(`[id="${listbox}"] [role="option"]`).count()) + 1;

  await owner.focus({ timeout });

  for (let step = 0; step <= steps; step++) {
    const active = await owner.getAttribute('aria-activedescendant', { timeout });

    if (id && active === id) {
      await page.evaluate('window.__etPrevented = []; (window.__etDesignEmits ?? []).length = 0;');

      return owner;
    }

    await page.keyboard.press('ArrowDown');
    await page
      .waitForFunction(
        `document.querySelector(${JSON.stringify(ownerSelector)})?.getAttribute('aria-activedescendant') !== ${JSON.stringify(active)}`,
        undefined,
        { timeout: ACTIVE_STEP_MS },
      )
      .catch(() => undefined);
  }

  throw new Error(`the arrow keys on the owner of its listbox never make option #${id ?? '(no id)'} active`);
};

export const OVERLAY_ROOTS = '.et-overlay-runtime-root, .cdk-overlay-container';

export const EMIT_WAIT_MS = 400;

const SETTLED_FRAMES = 2;

const QUIET_FRAMES = 2;

const MAX_FRAME_MS = 100;

/** An init script that records each key whose keydown default the page prevented in `window.__etPrevented`. */
export const INIT_SCRIPT = `window.__etPrevented = [];
window.addEventListener('keydown', (event) => { if (event.defaultPrevented) window.__etPrevented.push(event.key); });`;

/** A page-side predicate: a finite, time-based animation that is still running. A scroll-driven one never ends. */
export const UNSETTLED_ANIMATION = `((animation) => animation.playState === 'running' &&
  animation.effect?.getTiming().iterations !== Infinity &&
  !(typeof ScrollTimeline !== 'undefined' && animation.timeline instanceof ScrollTimeline))`;

export const SETTLE_TIMEOUT_MS = 3_000;

export class SettleTimeoutError extends Error {}

/**
 * Waits until no finite, time-based animation runs for a few frames, finishing each one that ends within the cap
 * instead of waiting it out. Throws a `SettleTimeoutError` when they still run after `timeout`, capped at
 * `SETTLE_TIMEOUT_MS`. Only the time the page spends drawing frames counts towards that cap, each frame at most
 * `MAX_FRAME_MS`: a main thread stalled by machine load does not use it up. `timeout` itself stays a wall-clock limit.
 */
export const settle = async (page: Page, timeout: number) => {
  const cap = Math.min(timeout, SETTLE_TIMEOUT_MS);

  const outcome = await page
    .waitForFunction(
      `(() => {
        const now = performance.now();
        const state = (window.__etSettle ??= { last: now, spent: 0 });
        const frameMs = Math.min(now - state.last, ${MAX_FRAME_MS});
        state.last = now;
        for (const animation of document.getAnimations().filter(${UNSETTLED_ANIMATION})) {
          if (animation.effect.getComputedTiming().endTime > ${cap}) continue;
          try { animation.finish(); } catch {}
        }
        const settled = !document.getAnimations().some(${UNSETTLED_ANIMATION});
        window.__etActionFrames = settled ? (window.__etActionFrames ?? 0) + 1 : 0;
        if (window.__etActionFrames >= ${SETTLED_FRAMES}) return 'settled';
        state.spent += frameMs;
        return state.spent > ${cap} ? 'spent' : false;
      })()`,
      undefined,
      { timeout: playwrightTimeoutOf(timeout), polling: 'raf' },
    )
    .then((handle) => handle.jsonValue())
    .catch((error: unknown) => {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new SettleTimeoutError(`the page did not settle its animations within ${timeout} ms`);
      }
    });

  await page.evaluate('delete window.__etSettle');

  if (outcome === 'spent') {
    throw new SettleTimeoutError(`the page did not settle its animations within ${cap} ms`);
  }
};

/** Starts recording DOM changes on the page, for `awaitOutput`. Call it right before the press. */
export const watchMutations = (page: Page) =>
  page.evaluate(`(() => {
    window.__etMutated = true;
    window.__etQuietFrames = 0;
    window.__etMutations?.disconnect();
    window.__etMutations = new MutationObserver(() => (window.__etMutated = true));
    window.__etMutations.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  })()`);

/**
 * Waits until `output` fired, or the DOM did not change for a few frames since `watchMutations`, or `EMIT_WAIT_MS`
 * passes.
 */
export const awaitOutput = async (page: Page, output: string | null) => {
  const expected = JSON.stringify(output);

  await page
    .waitForFunction(
      `(() => {
        const fired = [...(window.__etDesignEmits ?? []).map((emit) => emit.output), ...(window.__etEmbeddedEmits ?? [])];

        if (${expected} !== null && fired.includes(${expected})) return true;

        window.__etQuietFrames = window.__etMutated ? 0 : (window.__etQuietFrames ?? 0) + 1;
        window.__etMutated = false;

        return window.__etQuietFrames >= ${QUIET_FRAMES};
      })()`,
      undefined,
      { timeout: EMIT_WAIT_MS, polling: 'raf' },
    )
    .catch(() => undefined);
  await page.evaluate('window.__etMutations?.disconnect()');
};

const WHEEL_STEPS = 4;

/**
 * Wheels `target` into the viewport as a user pans a canvas or scrolls a list before clicking, for an element whose
 * centre lies outside it: a camera transform moves content no scroll into view can reach. The wheel goes to a point of
 * the nearest clipping ancestor that hit-tests inside it; the pointer ends off the page.
 */
export const wheelIntoView = async (options: { page: Page; target: Locator; timeout: number }) => {
  const { page, target, timeout } = options;

  for (let step = 0; step < WHEEL_STEPS; step++) {
    const view = page.viewportSize();
    const box = await target.boundingBox({ timeout });

    if (!view || !box) return;

    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;

    if (x >= 0 && y >= 0 && x < view.width && y < view.height) return;

    const point = await target.evaluate((element, size) => {
      const page = element.ownerDocument;
      let clip = element.parentElement;

      while (clip && getComputedStyle(clip).overflowX === 'visible' && getComputedStyle(clip).overflowY === 'visible')
        clip = clip.parentElement;

      const area = (clip ?? page.documentElement).getBoundingClientRect();
      const left = Math.max(area.left, 0);
      const top = Math.max(area.top, 0);
      const right = Math.min(area.right, size.width);
      const bottom = Math.min(area.bottom, size.height);

      for (const fy of [0.5, 0.25, 0.75, 0.1, 0.9]) {
        for (const fx of [0.5, 0.25, 0.75, 0.1, 0.9]) {
          const px = left + (right - left) * fx;
          const py = top + (bottom - top) * fy;
          const hit = page.elementFromPoint(px, py);

          if (!clip || (hit && clip.contains(hit))) return { x: px, y: py };
        }
      }

      return null;
    }, view);

    if (!point) return;

    await page.mouse.move(point.x, point.y);
    await page.mouse.wheel(x - view.width / 2, y - view.height / 2);
    await page.mouse.move(-1, -1);
    await settle(page, timeout);
  }
};

/**
 * Blurs the element that shows a keyboard focus ring, so a picture after a key press compares against a goal state
 * the design draws unfocused.
 */
export const dropKeyboardFocus = (page: Page) =>
  page.evaluate(`(() => {
    const focused = document.activeElement;

    if (focused instanceof HTMLElement && focused.matches(':focus-visible')) focused.blur();
  })()`);
