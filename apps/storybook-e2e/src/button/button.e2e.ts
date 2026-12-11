import { Locator, Page, expect, test } from '@playwright/test';
import {
  boxOf,
  colorIn,
  countClicks,
  expectFocusVisible,
  openStory,
  pressKey,
  setColorScheme,
  settle,
  tabUntilFocused,
  tap,
} from '../support';

const STORY_ID = 'components-actions-button-surface--default';

test.describe('button / focus', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus order');

  test('Tab reaches the button and the focus ring is visible', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const button = root.locator('button[et-button]').first();

    await pressKey(page, 'Tab');

    await expectFocusVisible(button);
  });

  test('a disabled button is skipped in the tab order', async ({ page }) => {
    await openStory(page, STORY_ID, { args: { disabled: true } });

    await pressKey(page, 'Tab');

    const activeTag = await page.evaluate(() => document.activeElement?.tagName);

    expect(activeTag).toBe('BODY');
  });
});

test.describe('button / keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard activation');

  test('Space activates the focused button', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const button = root.locator('button[et-button]').first();

    await button.focus();
    await countClicks(button);

    await pressKey(page, 'Space');

    await expect(button).toHaveJSProperty('__clicks', 1);
  });

  test('Enter activates the focused button', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const button = root.locator('button[et-button]').first();

    await button.focus();
    await countClicks(button);

    await pressKey(page, 'Enter');

    await expect(button).toHaveJSProperty('__clicks', 1);
  });

  test('a loading button stays focusable but its click is blocked', async ({ page }) => {
    const root = await openStory(page, STORY_ID, { args: { loading: true } });
    const button = root.locator('button[et-button]').first();

    await pressKey(page, 'Tab');

    await expect(button).toBeFocused();

    await countClicks(button);

    await pressKey(page, 'Enter');

    await expect(button).toHaveJSProperty('__clicks', 0);
  });
});

test.describe('button / touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: tap activation');

  test('a tap activates the button on a touch device', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const button = root.locator('button[et-button]').first();

    await countClicks(button);

    await tap(button);

    await expect(button).toHaveJSProperty('__clicks', 1);
  });
});

const ICON_STORY_ID = 'components-actions-button-icon--default';
const FAB_STORY_ID = 'components-actions-button-fab--default';
const WINDOW_CONTROL_STORY_ID = 'components-actions-button-window-control--default';
const CHECKBOX_STORY_ID = 'components-forms-checkbox--default';

test.describe('fab / right to left', () => {
  for (const [alignment, gapSide, flushSide] of [
    ['start', 'paddingLeft', 'paddingRight'],
    ['end', 'paddingRight', 'paddingLeft'],
  ] as const) {
    test(`an extended fab with icon at ${alignment} keeps the label gap on the far side of the icon`, async ({
      page,
    }) => {
      const root = await openStory(page, FAB_STORY_ID);
      const contents = root.locator(`button[et-fab][data-rtl-fab="${alignment}"] .et-fab-contents`);

      await settle(page, 500);

      const padding = await contents.evaluate((el) => {
        const style = getComputedStyle(el);

        return { paddingLeft: parseFloat(style.paddingLeft), paddingRight: parseFloat(style.paddingRight) };
      });

      expect(padding[gapSide]).toBeGreaterThan(0);
      expect(padding[flushSide]).toBe(0);
    });
  }
});

test('filled icon buttons have a round shape and inset themed edge', async ({ page }) => {
  const root = await openStory(page, ICON_STORY_ID);
  const button = root.locator('button[et-icon-button][data-variant="filled"]').first();

  await setColorScheme(root, 'light');
  const styles = await button.evaluate((el) => {
    const style = getComputedStyle(el);

    return { radius: style.borderRadius, shadow: style.boxShadow, width: style.width, height: style.height };
  });

  expect(styles.width).toBe(styles.height);
  expect(parseFloat(styles.radius)).toBeGreaterThanOrEqual(parseFloat(styles.width) / 2);
  const shadow = () => button.evaluate((el) => getComputedStyle(el).boxShadow);
  const ink = await colorIn(button, 'var(--et-tone-text)');

  expect(styles.shadow).toContain('inset');
  await expect.poll(shadow).toContain(ink);

  await setColorScheme(root, 'dark');

  await expect.poll(shadow).toContain('rgba(0, 0, 0, 0)');
});

test.describe('button / radius tokens', () => {
  const radiusOf = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
  const setRadius = (root: Locator, name: string, value: string) =>
    root.evaluate((el, token) => (el as HTMLElement).style.setProperty(token.name, token.value), { name, value });

  test('a button keeps its own radius while the product sets no radius scale', async ({ page }) => {
    const root = await openStory(page, STORY_ID);

    expect(await radiusOf(root.locator('button[et-button][data-size="md"]').first())).toBe('4px');
  });

  test('a button follows the product radius scale', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const button = root.locator('button[et-button][data-size="md"]').first();

    await setRadius(root, '--et-radius-sm', '11px');

    await expect.poll(() => radiusOf(button)).toBe('11px');
  });

  test('an icon button follows the product full radius', async ({ page }) => {
    const root = await openStory(page, ICON_STORY_ID);
    const button = root.locator('button[et-icon-button]').first();

    await setRadius(root, '--et-radius-full', '3px');

    await expect.poll(() => radiusOf(button)).toBe('3px');
  });
});

test.describe('button / spacing token', () => {
  const paddingOf = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).padding);

  test('a medium button keeps its default padding while the spacing token is unset', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const button = root.locator('button[et-button][data-size="md"]').first();

    expect(await paddingOf(button)).toBe('8px 16px');
  });

  test('a medium button doubles its padding when the spacing token doubles', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const button = root.locator('button[et-button][data-size="md"]').first();

    await root.evaluate((el) => el.style.setProperty('--et-spacing', '0.8rem'));

    await expect.poll(() => paddingOf(button)).toBe('16px 32px');

    await button.evaluate((el) => el.style.setProperty('--et-button-padding', '5px 10px'));

    await expect.poll(() => paddingOf(button)).toBe('5px 10px');
  });
});

async function backgroundOf(locator: Locator): Promise<string> {
  return locator.evaluate((el) => getComputedStyle(el).backgroundColor);
}

async function transformOf(locator: Locator): Promise<string> {
  return locator.evaluate((el) => getComputedStyle(el).transform);
}

async function focusRingStyleMounted(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('style')).some((style) =>
      style.textContent?.includes('.et-focus-ring:focus-visible'),
    ),
  );
}

test.describe('button / focus ring per kind', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus');

  for (const [kind, id, selector] of [
    ['icon', ICON_STORY_ID, 'button[et-icon-button]'],
    ['fab', FAB_STORY_ID, 'button[et-fab]'],
    ['window-control', WINDOW_CONTROL_STORY_ID, 'button[et-window-control-button]'],
  ] as const) {
    test(`Tab reaches the first ${kind} button and the focus ring is visible`, async ({ page }) => {
      const root = await openStory(page, id);

      await pressKey(page, 'Tab');

      await expectFocusVisible(root.locator(selector).first());
    });
  }
});

test.describe('button / pressed toggle', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard activation');

  test('a pressed toggle announces aria-pressed and swaps to its pressed variant', async ({ page }) => {
    const root = await openStory(page, STORY_ID, { args: { pressed: true } });
    const button = root.locator('button[et-button][data-variant="filled"]').first();

    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(button).toHaveAttribute('data-pressed-variant', 'outline');
  });

  test('an unpressed toggle announces aria-pressed="false" and keeps its own variant colours', async ({ page }) => {
    const pressedRoot = await openStory(page, STORY_ID, { args: { pressed: true } });
    const pressedBackground = await backgroundOf(pressedRoot.locator('button[et-button]').first());

    const root = await openStory(page, STORY_ID, { args: { pressed: false } });
    const button = root.locator('button[et-button]').first();

    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expect(button).not.toHaveAttribute('data-pressed-variant');
    expect(await backgroundOf(button)).not.toBe(pressedBackground);
  });

  test('Space on a toggle fires one click for the consumer to flip the state', async ({ page }) => {
    const root = await openStory(page, STORY_ID, { args: { pressed: false } });
    const button = root.locator('button[et-button]').first();

    await pressKey(page, 'Tab');
    await countClicks(button);

    await pressKey(page, 'Space');

    await expect(button).toHaveJSProperty('__clicks', 1);
    await expect(button).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('button / interaction colours', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: hover');

  test('hover and press each change the background of a filled button', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const button = root.locator('button[et-button]').first();
    const rest = await backgroundOf(button);
    const box = await boxOf(button);

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(() => backgroundOf(button)).not.toBe(rest);
    const hovered = await backgroundOf(button);

    await page.mouse.down();
    await expect.poll(() => backgroundOf(button)).not.toBe(hovered);

    await page.mouse.up();
    await page.mouse.move(0, 0);
    await expect.poll(() => backgroundOf(button)).toBe(rest);
  });

  test('a disabled button ignores hover', async ({ page }) => {
    const root = await openStory(page, STORY_ID, { args: { disabled: true } });
    const button = root.locator('button[et-button]').first();
    const rest = await backgroundOf(button);

    const box = await boxOf(button);

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await settle(page, 250);

    expect(await backgroundOf(button)).toBe(rest);
  });
});

test.describe('button / disabled look', () => {
  for (const variant of ['filled', 'outline', 'tonal', 'transparent']) {
    test(`a disabled ${variant} button is dimmed`, async ({ page }) => {
      const root = await openStory(page, STORY_ID, { args: { disabled: true } });
      const button = root.locator(`button[et-button][data-variant="${variant}"]`).first();

      await expect(button).toBeDisabled();
      expect(await button.evaluate((el) => Number(getComputedStyle(el).opacity))).toBeLessThan(1);
    });
  }
});

test.describe('button / focus ring press state', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard activation');

  for (const [name, key] of [
    ['Enter', 'Enter'],
    ['Space', ' '],
  ] as const) {
    test(`holding ${name} marks the focused button active until the key is released`, async ({ page }) => {
      const root = await openStory(page, STORY_ID);
      const button = root.locator('button[et-button]').first();

      await pressKey(page, 'Tab');
      await page.keyboard.down(key);

      await expect(button).toHaveClass(/et-focus-ring--active/);
      await expectFocusVisible(button);

      await page.keyboard.up(key);

      await expect(button).not.toHaveClass(/et-focus-ring--active/);
    });
  }

  test('the shared focus ring stylesheet is injected and paints the ring', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const button = root.locator('button[et-button]').first();

    expect(await focusRingStyleMounted(page)).toBe(true);
    await expect(button).toHaveClass(/et-focus-ring/);

    await pressKey(page, 'Tab');

    const outline = await button.evaluate((el) => {
      const style = getComputedStyle(el);

      return { style: style.outlineStyle, width: style.outlineWidth, offset: style.outlineOffset };
    });

    expect(outline).toEqual({ style: 'solid', width: '2px', offset: '3px' });
  });

  for (const [scheme, token] of [
    ['light', 'var(--et-tone-text)'],
    ['dark', 'var(--et-tone-fill)'],
  ] as const) {
    test(`the focus ring is drawn in ${token} in the ${scheme} scheme`, async ({ page }) => {
      const root = await openStory(page, STORY_ID, { args: { color: 'danger' } });
      const button = root.locator('button[et-button]').first();

      await setColorScheme(root, scheme);
      await pressKey(page, 'Tab');
      await expectFocusVisible(button);

      const ink = await colorIn(button, 'var(--et-tone-text)');
      const primary = await colorIn(button, 'var(--et-tone-fill)');

      expect(ink).not.toBe(primary);
      const expected = await colorIn(button, token);

      await expect
        .poll(async () => colorIn(button, await button.evaluate((el) => getComputedStyle(el).outlineColor)))
        .toBe(expected);
    });
  }

  test('blurring mid-press clears the active state', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const button = root.locator('button[et-button]').first();

    await pressKey(page, 'Tab');
    await page.keyboard.down(' ');
    await expect(button).toHaveClass(/et-focus-ring--active/);

    await button.evaluate((el) => (el as HTMLElement).blur());

    await expect(button).not.toHaveClass(/et-focus-ring--active/);
    await page.keyboard.up(' ');
  });

  test('a held Enter applies the checkbox press style through the active class', async ({ page }) => {
    const root = await openStory(page, CHECKBOX_STORY_ID);
    const checkbox = root.locator('et-checkbox').first();
    const box = checkbox.locator('.et-checkbox-box');

    await tabUntilFocused(page, checkbox);
    const rest = await transformOf(box);

    await page.keyboard.down('Enter');

    await expect(checkbox).toHaveClass(/et-focus-ring--active/);
    await expect.poll(() => transformOf(box)).not.toBe(rest);

    await page.keyboard.up('Enter');

    await expect.poll(() => transformOf(box)).toBe(rest);
  });
});

type SpinnerFrame = { sweep: boolean; ringOpacity: number };

const spinnerFrames = (page: Page) =>
  page.evaluate(() => (window as unknown as { spinnerFrames: SpinnerFrame[] }).spinnerFrames);

test.describe('button / query progress', () => {
  test('the spinner crossfades from indeterminate to the first progress instead of snapping', async ({ page }) => {
    const root = await openStory(page, 'components-actions-button-query--default');

    await page.evaluate(() => {
      const frames: SpinnerFrame[] = [];

      (window as unknown as { spinnerFrames: SpinnerFrame[] }).spinnerFrames = frames;

      const sample = () => {
        const ring = document.querySelector('.et-button-loader .et-spinner-determinate-graphic');

        if (ring) {
          frames.push({
            sweep: !!document.querySelector('.et-button-loader .et-spinner-indeterminate'),
            ringOpacity: Number(getComputedStyle(ring).opacity),
          });
        }

        if (!frames.length) requestAnimationFrame(sample);
      };

      requestAnimationFrame(sample);
    });

    await root.locator('button[et-button]').first().click();

    await expect.poll(async () => (await spinnerFrames(page)).length).toBeGreaterThan(0);

    const [firstFrame] = await spinnerFrames(page);

    expect(firstFrame?.sweep).toBe(true);
    expect(firstFrame?.ringOpacity).toBeLessThan(1);
  });
});

test.describe('button / loading look', () => {
  for (const variant of ['filled', 'tonal', 'outline', 'transparent']) {
    test(`a loading ${variant} button keeps the opacity and background of the idle one`, async ({ page }) => {
      const look = async (loading: boolean) => {
        const root = await openStory(page, STORY_ID, { args: { loading } });
        const button = root.locator(`button[et-button][data-variant='${variant}']`).first();
        await settle(page, 400);

        return button.evaluate((el) => {
          const style = getComputedStyle(el);
          return { opacity: style.opacity, background: style.backgroundColor };
        });
      };

      const idle = await look(false);
      const loading = await look(true);

      expect(loading).toEqual(idle);
    });
  }
});

const SWEEP_PERIOD_MS = 2800;
const SWEEP_SAMPLES = 40;

async function spinnerStray(page: Page, spinner: Locator, label: string): Promise<string | null> {
  const clip = await spinner.boundingBox();
  const stray = clip ? await strayPixels(page, await page.screenshot({ clip, animations: 'allow' })) : 0;

  return stray > 0 ? `${label}: ${stray} px` : null;
}

async function strayPixels(page: Page, png: Buffer): Promise<number> {
  return page.evaluate(async (base64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');

    if (!context) throw new Error('No 2d context for the spinner frame');

    context.drawImage(bitmap, 0, 0);
    const { data, width, height } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    const painted = new Uint8Array(width * height);

    for (let i = 0; i < width * height; i++) {
      const diff = [0, 1, 2].reduce((sum, c) => sum + Math.abs((data[i * 4 + c] ?? 0) - (data[c] ?? 0)), 0);
      painted[i] = diff > 60 ? 1 : 0;
    }

    const sizes: number[] = [];
    const seen = new Uint8Array(width * height);

    for (let start = 0; start < width * height; start++) {
      if (!painted[start] || seen[start]) continue;

      const stack = [start];
      seen[start] = 1;
      let size = 0;

      for (let i = stack.pop(); i !== undefined; i = stack.pop()) {
        const x = i % width;
        const y = Math.floor(i / width);
        size++;

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            const j = ny * width + nx;

            if (nx < 0 || ny < 0 || nx >= width || ny >= height || !painted[j] || seen[j]) continue;

            seen[j] = 1;
            stack.push(j);
          }
        }
      }

      sizes.push(size);
    }

    return sizes.reduce((sum, size) => sum + size, 0) - Math.max(0, ...sizes);
  }, png.toString('base64'));
}

test.describe('button / loading spinner', () => {
  test('the spinner paints nothing outside its arc at any phase of the sweep', async ({ page }) => {
    test.setTimeout(120_000);
    const root = await openStory(page, 'components-actions-button-surface--loading');
    const spinners = root.locator("button[et-button][data-variant='filled'] .et-button-loader-spinner");
    await expect(spinners.first()).toBeVisible();
    await settle(page, 400);

    const strays: (string | null)[] = [];
    const count = await spinners.count();

    for (let sample = 0; sample < SWEEP_SAMPLES; sample++) {
      const time = (sample / SWEEP_SAMPLES) * SWEEP_PERIOD_MS;

      await root.evaluate((el, at) => {
        for (const animation of el.getAnimations({ subtree: true })) {
          animation.pause();
          animation.currentTime = at;
        }
      }, time);

      for (let index = 0; index < count; index++) {
        strays.push(await spinnerStray(page, spinners.nth(index), `spinner ${index} at ${Math.round(time)}ms`));
      }
    }

    expect(strays.filter(Boolean)).toEqual([]);
  });
});

async function readLook(button: Locator) {
  return button.evaluate((el) => {
    const style = getComputedStyle(el);

    return { background: style.backgroundColor, color: style.color };
  });
}

function channels(color: string) {
  const scale = color.startsWith('color(') ? 255 : 1;
  const [r = 0, g = 0, b = 0, a = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);

  return [r * scale, g * scale, b * scale, a * 255] as const;
}

function distance(a: string, b: string) {
  const [ca, cb] = [channels(a), channels(b)];

  return Math.hypot(ca[0] - cb[0], ca[1] - cb[1], ca[2] - cb[2], ca[3] - cb[3]);
}

async function expectHeldKeepsPressedLook(page: Page, button: Locator, fullFill: Locator) {
  const filled = await readLook(fullFill);

  await button.hover();
  await page.mouse.down();
  await settle(page, 300);

  const held = await readLook(button);

  await page.mouse.up();

  expect(distance(held.background, filled.background)).toBeGreaterThan(40);
  expect(distance(held.color, held.background)).toBeGreaterThan(40);
}

test.describe('button / pressed filled held down', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: mouse down');

  for (const name of ['outline', 'tonal'] as const) {
    test(`a pressed filled button keeps the pressed ${name} look on :active`, async ({ page }) => {
      const root = await openStory(page, 'components-actions-button-surface--pressed-filled');

      await expectHeldKeepsPressedLook(
        page,
        root.locator(`button[data-case="${name}"]`),
        root.locator('button[data-case="filled"]'),
      );
    });
  }
});
