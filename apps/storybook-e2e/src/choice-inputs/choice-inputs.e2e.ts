import { Locator, expect, test } from '@playwright/test';
import {
  expectFocusVisible,
  openStory,
  pressKey,
  setColorScheme,
  tap,
  themeErrorHoverIn,
  themeErrorHoverMixIn,
  themePrimaryIn,
} from '../support';

const CHECKBOX_DEFAULT = 'components-forms-checkbox--default';
const CHECKBOX_READONLY = 'components-forms-checkbox--readonly';
const SWITCH_DEFAULT = 'components-forms-switch--default';
const SWITCH_DISABLED = 'components-forms-switch--disabled';
const RADIO_GROUP_DEFAULT = 'components-forms-selection-list-radio-group--default';
const RADIO_GROUP_HORIZONTAL = 'components-forms-selection-list-radio-group--horizontal';
const RADIO_GROUP_PAGED = 'components-forms-selection-list-radio-group--paged';
const RADIO_GROUP_ASYNC_VALIDATION = 'components-forms-selection-list-radio-group--async-validation';
const CHECKBOX_GROUP_DEFAULT = 'components-forms-selection-list-checkbox-group--default';
const SEGMENTED_BUTTON_GROUP_DEFAULT = 'components-forms-selection-list-segmented-button-group--default';
const SEGMENTED_BUTTON_GROUP_OVERFLOW_SCROLL =
  'components-forms-selection-list-segmented-button-group--overflow-scroll';
const SEGMENTED_BUTTON_GROUP_STRETCH = 'components-forms-selection-list-segmented-button-group--stretch';
const SEGMENTED_BUTTON_GROUP_TABS = 'components-forms-selection-list-segmented-button-group--tabs';

interface SegmentBackground {
  opacity: number;
  height: number;
  hostHeight: number;
  bottomGap: number;
}

function segmentBackground(segment: Locator): Promise<SegmentBackground> {
  return segment.evaluate((host) => {
    const background = host.querySelector('.et-segmented-button-bg');
    const rect = background?.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();

    return {
      opacity: Number(background ? getComputedStyle(background).opacity : 0),
      height: Math.round(rect?.height ?? 0),
      hostHeight: Math.round(hostRect.height),
      bottomGap: Math.round(hostRect.bottom - (rect?.bottom ?? 0)),
    };
  });
}

/**
 * Presses the key and reads the checked background's first FLIP keyframe before the 250ms slide ends.
 * The slide starts in the change detection after the key press, so it is polled for per frame.
 */
async function pressAndReadSlideStart(segment: Locator, key: string): Promise<number | null> {
  await segment.page().keyboard.press(key);

  return segment.evaluate(
    (host) =>
      new Promise<number | null>((resolve) => {
        const deadline = performance.now() + 1000;

        const read = () => {
          const [animation] = host.querySelector('.et-segmented-button-bg')?.getAnimations() ?? [];
          const first = (animation?.effect as KeyframeEffect | null)?.getKeyframes()[0];

          if (typeof first?.['transform'] === 'string') {
            resolve(new DOMMatrixReadOnly(first['transform']).m41);
          } else if (performance.now() > deadline) {
            resolve(null);
          } else {
            requestAnimationFrame(read);
          }
        };

        read();
      }),
  );
}

/** The switch and radio family draw the focus ring on a child, not on the focused host. */
async function expectChildFocusVisible(control: Locator, childSelector: string): Promise<void> {
  await expect(control).toBeFocused();

  const state = await control.evaluate((el, selector) => {
    const ring = el.querySelector(selector);
    const style = ring ? getComputedStyle(ring) : null;

    return {
      matchesFocusVisible: el.matches(':focus-visible'),
      outlineStyle: style?.outlineStyle ?? 'none',
      outlineColor: style?.outlineColor ?? 'transparent',
    };
  }, childSelector);

  expect(state.matchesFocusVisible).toBe(true);
  expect(state.outlineStyle).not.toBe('none');
  expect(state.outlineColor).not.toBe('transparent');
}

test.describe('choice-inputs / focus', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus order');

  test('Tab reaches the checkbox and the focus ring is visible', async ({ page }) => {
    const root = await openStory(page, CHECKBOX_DEFAULT);
    const checkbox = root.getByRole('checkbox').first();

    await pressKey(page, 'Tab');

    await expectFocusVisible(checkbox);
  });

  test('Tab reaches the switch and its track shows the focus ring', async ({ page }) => {
    const root = await openStory(page, SWITCH_DEFAULT);
    const toggle = root.getByRole('switch').first();

    await pressKey(page, 'Tab');

    await expectChildFocusVisible(toggle, '.et-switch-track');
  });

  test('Tab reaches the radio group as a single stop, with the ring on the active option', async ({ page }) => {
    const root = await openStory(page, RADIO_GROUP_DEFAULT);
    const radios = root.getByRole('radio');

    await pressKey(page, 'Tab');

    await expectChildFocusVisible(radios.first(), '.et-radio-circle');

    await pressKey(page, 'Tab');
    await expect(radios.nth(1)).not.toBeFocused();
  });

  test('a disabled control is skipped in the tab order', async ({ page }) => {
    await openStory(page, SWITCH_DISABLED);

    await pressKey(page, 'Tab');

    const active = await page.evaluate(() => document.activeElement?.tagName ?? null);
    expect(active === 'BODY' || active === null).toBe(true);
  });
});

test.describe('choice-inputs / keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard activation');

  test('Space toggles the checkbox', async ({ page }) => {
    const root = await openStory(page, CHECKBOX_DEFAULT);
    const checkbox = root.getByRole('checkbox', { name: 'I accept the terms and conditions' });

    await pressKey(page, 'Tab');
    await expect(checkbox).toHaveAttribute('aria-checked', 'false');

    await pressKey(page, ' ');

    await expect(checkbox).toHaveAttribute('aria-checked', 'true');
  });

  test('Space toggles the switch', async ({ page }) => {
    const root = await openStory(page, SWITCH_DEFAULT);
    const toggle = root.getByRole('switch', { name: 'Enable notifications' });

    await pressKey(page, 'Tab');
    await expect(toggle).toHaveAttribute('aria-checked', 'true');

    await pressKey(page, ' ');

    await expect(toggle).toHaveAttribute('aria-checked', 'false');
  });

  test('a readonly checkbox stays focusable but does not toggle', async ({ page }) => {
    const root = await openStory(page, CHECKBOX_READONLY);
    const checkbox = root.getByRole('checkbox', { name: 'I accept the terms and conditions' });

    await pressKey(page, 'Tab');
    await expect(checkbox).toBeFocused();
    await expect(checkbox).toHaveAttribute('aria-readonly', 'true');

    await pressKey(page, ' ');

    await expect(checkbox).toHaveAttribute('aria-checked', 'false');
  });

  test('a disabled switch does not toggle on Space even when focused', async ({ page }) => {
    const root = await openStory(page, SWITCH_DISABLED);
    const toggle = root.getByRole('switch').first();

    await toggle.evaluate((el) => (el as HTMLElement).focus());
    await expect(toggle).toHaveAttribute('aria-checked', 'true');

    await pressKey(page, ' ');

    await expect(toggle).toHaveAttribute('aria-checked', 'true');
  });

  test('a paged radio group stays reachable by Tab while its value is on another page', async ({ page }) => {
    const root = await openStory(page, RADIO_GROUP_PAGED);
    const value = root.locator('output');
    const layouts = root.getByRole('radiogroup', { name: 'Layout' });
    const splitScreen = layouts.getByRole('radio', { name: 'Split screen' });

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowDown');
    await expect(splitScreen).toHaveAttribute('aria-checked', 'true');

    await root.getByRole('navigation').getByRole('button', { name: 'Page 2', exact: true }).focus();
    await pressKey(page, 'Enter');

    const scoreboard = layouts.getByRole('radio', { name: 'Scoreboard' });

    await expect(scoreboard).toBeVisible();
    await expect(layouts.getByRole('radio', { checked: true })).toHaveCount(0);
    await expect(value).toContainText('"layout": "Split screen"');

    await layouts.evaluate((group) => {
      group.setAttribute('tabindex', '-1');
      group.focus();
    });
    await pressKey(page, 'Tab');

    await expect(scoreboard).toBeFocused();
    await expect(value).toContainText('"layout": "Split screen"');

    await pressKey(page, 'Space');

    await expect(scoreboard).toHaveAttribute('aria-checked', 'true');
    await expect(value).toContainText('"layout": "Scoreboard"');
  });

  test('radio group arrow keys select while roving, wrapping at both ends', async ({ page }) => {
    const root = await openStory(page, RADIO_GROUP_DEFAULT);
    const red = root.getByRole('radio', { name: 'Red' });
    const green = root.getByRole('radio', { name: 'Green' });
    const blue = root.getByRole('radio', { name: 'Blue' });

    await pressKey(page, 'Tab');
    await expect(red).toBeFocused();

    await pressKey(page, 'ArrowDown');
    await expect(green).toBeFocused();
    await expect(green).toHaveAttribute('aria-checked', 'true');
    await expect(red).toHaveAttribute('aria-checked', 'false');

    await pressKey(page, 'ArrowDown');
    await expect(blue).toBeFocused();
    await expect(blue).toHaveAttribute('aria-checked', 'true');

    await pressKey(page, 'ArrowDown');
    await expect(red).toBeFocused();
    await expect(red).toHaveAttribute('aria-checked', 'true');

    await pressKey(page, 'ArrowUp');
    await expect(blue).toBeFocused();
    await expect(blue).toHaveAttribute('aria-checked', 'true');
  });

  test('all four arrow keys move a horizontal radio group', async ({ page }) => {
    const root = await openStory(page, RADIO_GROUP_HORIZONTAL);
    const red = root.getByRole('radio', { name: 'Red' });
    const green = root.getByRole('radio', { name: 'Green' });

    await pressKey(page, 'Tab');
    await expect(red).toBeFocused();

    await pressKey(page, 'ArrowRight');
    await expect(green).toBeFocused();

    await pressKey(page, 'ArrowLeft');
    await expect(red).toBeFocused();
  });

  test('checkbox group arrow keys move focus only, without changing selection', async ({ page }) => {
    const root = await openStory(page, CHECKBOX_GROUP_DEFAULT);
    const cheese = root.getByRole('checkbox', { name: 'Cheese' });
    const pepperoni = root.getByRole('checkbox', { name: 'Pepperoni' });

    await pressKey(page, 'Tab');
    await expect(cheese).toBeFocused();

    await pressKey(page, 'ArrowDown');

    await expect(pepperoni).toBeFocused();
    await expect(pepperoni).toHaveAttribute('aria-checked', 'false');
    await expect(cheese).toHaveAttribute('aria-checked', 'false');
  });

  test('checkbox group toggles on Space but leaves Enter alone', async ({ page }) => {
    const root = await openStory(page, CHECKBOX_GROUP_DEFAULT);
    const cheese = root.getByRole('checkbox', { name: 'Cheese' });

    await pressKey(page, 'Tab');
    await expect(cheese).toBeFocused();

    await pressKey(page, 'Enter');
    await expect(cheese).toHaveAttribute('aria-checked', 'false');

    await pressKey(page, 'Space');
    await expect(cheese).toHaveAttribute('aria-checked', 'true');
  });

  test('segmented button group follows the same roving-selection pattern as radio', async ({ page }) => {
    const root = await openStory(page, SEGMENTED_BUTTON_GROUP_DEFAULT);
    const list = root.getByRole('radio', { name: 'List' });
    const grid = root.getByRole('radio', { name: 'Grid' });
    const table = root.getByRole('radio', { name: 'Table' });

    await pressKey(page, 'Tab');
    await expect(list).toBeFocused();
    await expect(list).toHaveAttribute('aria-checked', 'true');

    await pressKey(page, 'ArrowRight');
    await expect(grid).toBeFocused();
    await expect(grid).toHaveAttribute('aria-checked', 'true');
    await expect(list).toHaveAttribute('aria-checked', 'false');

    await pressKey(page, 'ArrowRight');
    await expect(table).toBeFocused();
    await expect(table).toHaveAttribute('aria-checked', 'true');

    await pressKey(page, 'ArrowRight');
    await expect(list).toBeFocused();
    await expect(list).toHaveAttribute('aria-checked', 'true');
  });
});

test.describe('choice-inputs / segmented overflow scroll', () => {
  test.use({ viewport: { width: 390, height: 800 } });

  test('the selected 4th option scrolls into view, a picked option is centered and no label is truncated', async ({
    page,
  }) => {
    const root = await openStory(page, SEGMENTED_BUTTON_GROUP_OVERFLOW_SCROLL);
    const selected = root.getByRole('radio', { name: 'Finished matches' });
    await expect(selected).toHaveAttribute('aria-checked', 'true');

    const container = root.locator('.et-scrollable-container');
    await expect.poll(() => container.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);

    const measure = () =>
      container.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const target = el.querySelector('[aria-checked="true"]')!.getBoundingClientRect();
        const labels = [...el.querySelectorAll('.et-segmented-button-label')];
        return {
          containerCenter: box.left + box.width / 2,
          selectedCenter: target.left + target.width / 2,
          inView: target.left >= box.left - 1 && target.right <= box.right + 1,
          atEnd: el.scrollLeft >= el.scrollWidth - el.clientWidth - 1,
          truncated: labels.filter((l) => l.scrollWidth > l.clientWidth).length,
        };
      });

    await expect.poll(async () => (await measure()).atEnd).toBe(true);
    expect((await measure()).inView).toBe(true);

    await root.getByRole('radio', { name: 'Upcoming matches' }).click();
    await expect(root.getByRole('radio', { name: 'Upcoming matches' })).toHaveAttribute('aria-checked', 'true');
    await expect
      .poll(async () => {
        const m = await measure();
        return Math.abs(m.selectedCenter - m.containerCenter);
      })
      .toBeLessThanOrEqual(24);

    const metrics = await measure();
    expect(metrics.truncated).toBe(0);
  });
});

test.describe('choice-inputs / segmented shrink before scroll', () => {
  test.use({ viewport: { width: 700, height: 800 } });

  const measureTrack = (root: Locator) =>
    root.evaluate((el) => {
      const container = el.querySelector('.et-scrollable-container')!;
      const group = el.querySelector('et-segmented-button-group')!;
      return {
        overflowX: container.scrollWidth - container.clientWidth,
        truncated: [...el.querySelectorAll('.et-segmented-button-label')].filter((l) => l.scrollWidth > l.clientWidth)
          .length,
        chrome: el.querySelectorAll('.et-scrollable-button, .et-scrollable-mask').length,
        height: group.getBoundingClientRect().height,
      };
    });

  test('stretched segments that fit only after shrinking neither scroll nor truncate', async ({ page }) => {
    const root = await openStory(page, SEGMENTED_BUTTON_GROUP_STRETCH, { args: { maxWidth: '500px' } });
    const metrics = await measureTrack(root);

    expect(metrics.overflowX).toBeLessThanOrEqual(0);
    expect(metrics.truncated).toBe(0);
    expect(metrics.chrome).toBe(0);
  });

  test('a group that fits is as tall as the truncate one and shows no scroll chrome', async ({ page }) => {
    const height = async (args?: Record<string, string>) =>
      (await openStory(page, SEGMENTED_BUTTON_GROUP_DEFAULT, { args }))
        .locator('et-segmented-button-group')
        .evaluate((el) => el.getBoundingClientRect().height);

    const scrollHeight = await height();
    const root = page.locator('#storybook-root');
    const metrics = await measureTrack(root);
    const truncateHeight = await height({ overflow: 'truncate' });

    expect(metrics.overflowX).toBeLessThanOrEqual(0);
    expect(metrics.chrome).toBe(0);
    expect(scrollHeight).toBe(truncateHeight);
  });
});

test.describe('choice-inputs / segmented presentation', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard selection');

  test('the pill variant fills the checked segment and slides the fill in from the previous one', async ({ page }) => {
    const root = await openStory(page, SEGMENTED_BUTTON_GROUP_DEFAULT);
    const list = root.getByRole('radio', { name: 'List' });
    const grid = root.getByRole('radio', { name: 'Grid' });

    await expect(grid).toHaveAttribute('data-can-animate', 'true');
    expect(await segmentBackground(list)).toMatchObject({ opacity: 1 });
    expect((await segmentBackground(list)).height).toBe((await segmentBackground(list)).hostHeight);

    await pressKey(page, 'Tab');
    await expect(list).toBeFocused();

    expect(await pressAndReadSlideStart(grid, 'ArrowRight')).toBeLessThan(0);
    await expect(grid).toHaveAttribute('aria-checked', 'true');
    await expect.poll(async () => (await segmentBackground(grid)).opacity).toBe(1);
    await expect.poll(async () => (await segmentBackground(list)).opacity).toBe(0);
  });

  test('the fill slides back towards the start when the selection moves left', async ({ page }) => {
    const root = await openStory(page, SEGMENTED_BUTTON_GROUP_DEFAULT);
    const list = root.getByRole('radio', { name: 'List' });
    const grid = root.getByRole('radio', { name: 'Grid' });
    const table = root.getByRole('radio', { name: 'Table' });

    await expect(grid).toHaveAttribute('data-can-animate', 'true');
    await pressKey(page, 'Tab');
    await expect(list).toBeFocused();
    await pressKey(page, 'End');
    await expect(table).toHaveAttribute('aria-checked', 'true');
    await expect.poll(async () => (await segmentBackground(list)).opacity).toBe(0);

    expect(await pressAndReadSlideStart(grid, 'ArrowLeft')).toBeGreaterThan(0);
    await expect(grid).toHaveAttribute('aria-checked', 'true');
  });

  test('the tabs variant underlines the checked segment on a baseline instead of filling it', async ({ page }) => {
    const root = await openStory(page, SEGMENTED_BUTTON_GROUP_TABS);
    const list = root.getByRole('radio', { name: 'List' });
    const grid = root.getByRole('radio', { name: 'Grid' });

    const underline = await segmentBackground(list);
    expect(underline.opacity).toBe(1);
    expect(underline.height).toBeGreaterThan(0);
    expect(underline.height).toBeLessThan(underline.hostHeight / 4);
    expect(underline.bottomGap).toBe(0);
    expect((await segmentBackground(grid)).opacity).toBe(0);

    const baseline = await root
      .locator('.et-segmented-button-group-buttons')
      .evaluate((el) => getComputedStyle(el).boxShadow);
    expect(baseline).toContain('inset');

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowRight');

    await expect.poll(async () => (await segmentBackground(grid)).opacity).toBe(1);
    await expect.poll(async () => (await segmentBackground(list)).opacity).toBe(0);
  });
});

test.describe('choice-inputs / Home, End and typeahead', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard navigation');

  test('a radio group jumps to its ends and to a typed prefix, checking as it moves', async ({ page }) => {
    const root = await openStory(page, RADIO_GROUP_DEFAULT);
    const red = root.getByRole('radio', { name: 'Red' });
    const green = root.getByRole('radio', { name: 'Green' });
    const blue = root.getByRole('radio', { name: 'Blue' });

    await pressKey(page, 'Tab');
    await expect(red).toBeFocused();

    await pressKey(page, 'End');
    await expect(blue).toBeFocused();
    await expect(blue).toHaveAttribute('aria-checked', 'true');

    await pressKey(page, 'Home');
    await expect(red).toBeFocused();
    await expect(red).toHaveAttribute('aria-checked', 'true');

    await pressKey(page, 'g');
    await expect(green).toBeFocused();
    await expect(green).toHaveAttribute('aria-checked', 'true');
  });

  test('a checkbox group jumps to its ends and to a typed prefix without toggling', async ({ page }) => {
    const root = await openStory(page, CHECKBOX_GROUP_DEFAULT);
    const cheese = root.getByRole('checkbox', { name: 'Cheese' });
    const pepperoni = root.getByRole('checkbox', { name: 'Pepperoni' });
    const mushrooms = root.getByRole('checkbox', { name: 'Mushrooms' });

    await pressKey(page, 'Tab');
    await expect(cheese).toBeFocused();

    await pressKey(page, 'End');
    await expect(mushrooms).toBeFocused();

    await pressKey(page, 'Home');
    await expect(cheese).toBeFocused();

    await pressKey(page, 'p');
    await expect(pepperoni).toBeFocused();

    await expect(root.getByRole('checkbox', { checked: true })).toHaveCount(0);
  });

  test('a segmented button group jumps to its ends and to a typed prefix', async ({ page }) => {
    const root = await openStory(page, SEGMENTED_BUTTON_GROUP_DEFAULT);
    const list = root.getByRole('radio', { name: 'List' });
    const grid = root.getByRole('radio', { name: 'Grid' });
    const table = root.getByRole('radio', { name: 'Table' });

    await pressKey(page, 'Tab');
    await expect(list).toBeFocused();

    await pressKey(page, 'End');
    await expect(table).toBeFocused();
    await expect(table).toHaveAttribute('aria-checked', 'true');

    await pressKey(page, 'Home');
    await expect(list).toBeFocused();

    await pressKey(page, 'g');
    await expect(grid).toBeFocused();
    await expect(grid).toHaveAttribute('aria-checked', 'true');
  });
});

test.describe('choice-inputs / touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: tap interaction');

  test('a tap toggles the checkbox', async ({ page }) => {
    const root = await openStory(page, CHECKBOX_DEFAULT);
    const checkbox = root.getByRole('checkbox', { name: 'I accept the terms and conditions' });

    await tap(checkbox);

    await expect(checkbox).toHaveAttribute('aria-checked', 'true');
  });

  test('a tap toggles the switch', async ({ page }) => {
    const root = await openStory(page, SWITCH_DEFAULT);
    const toggle = root.getByRole('switch', { name: 'Dark mode' });

    await tap(toggle);

    await expect(toggle).toHaveAttribute('aria-checked', 'true');
  });

  test('a tap selects a radio option', async ({ page }) => {
    const root = await openStory(page, RADIO_GROUP_DEFAULT);
    const green = root.getByRole('radio', { name: 'Green' });

    await tap(green);

    await expect(green).toHaveAttribute('aria-checked', 'true');
  });
});

test.describe('choice-inputs / support region', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: the fade does not depend on the input type');

  test('the hint and the error swap with an opacity-only fade, the leaving one out of flow', async ({ page }) => {
    const root = await openStory(page, RADIO_GROUP_DEFAULT, { args: { required: true, hint: 'Pick one' } });

    await page.evaluate(() => {
      const runs: { kind: string; property: string; position: string }[] = [];
      (window as unknown as { __supportRuns: typeof runs }).__supportRuns = runs;

      document.addEventListener('transitionrun', (event) => {
        const target = event.target as HTMLElement;

        if (!target.classList.contains('et-form-support-content')) return;

        runs.push({
          kind: target.classList.contains('et-form-support-hint') ? 'hint' : 'other',
          property: event.propertyName,
          position: getComputedStyle(target).position,
        });
      });
    });

    const option = root.getByRole('radio').first();

    await option.focus();
    await option.blur();

    await expect(root.locator('.et-form-support-errors')).toHaveAttribute('data-active', 'true');

    const readRuns = () =>
      page.evaluate(
        () =>
          (window as unknown as { __supportRuns: { kind: string; property: string; position: string }[] })
            .__supportRuns,
      );

    await expect
      .poll(async () => new Set((await readRuns()).map((run) => run.kind)))
      .toEqual(new Set(['hint', 'other']));

    const runs = await readRuns();

    expect(new Set(runs.map((run) => run.property))).toEqual(new Set(['opacity']));
    expect(runs.filter((run) => run.kind === 'hint').map((run) => run.position)).toContain('absolute');
  });

  test('the fade collapses under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });

    const root = await openStory(page, RADIO_GROUP_DEFAULT, { args: { required: true, hint: 'Pick one' } });
    const hint = root.locator('.et-form-support-hint');

    await expect(hint).toHaveCSS('transition-duration', '0.001s');
  });
});

function settledBorderColor(element: Locator): Promise<string> {
  return element.evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((animation) => animation.finished));

    return getComputedStyle(el).borderTopColor;
  });
}

function settledBackgroundColor(element: Locator): Promise<string> {
  return element.evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((animation) => animation.finished));

    return getComputedStyle(el).backgroundColor;
  });
}

test.describe('choice-inputs / error state', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: the error border is checked under hover');

  for (const scheme of ['dark', 'light'] as const) {
    test(`an invalid checkbox draws its hovered border in the error hover tone (${scheme})`, async ({ page }) => {
      const root = await openStory(page, CHECKBOX_DEFAULT, { args: { required: true } });
      const field = root.locator('et-choice-field').first();
      const checkbox = field.getByRole('checkbox');
      const box = field.locator('.et-checkbox-box');

      await setColorScheme(root, scheme);
      await checkbox.focus();
      await checkbox.blur();
      await expect(field).toHaveAttribute('data-error');

      const errorTone = await themePrimaryIn(field);

      await expect(box).toHaveCSS('border-top-color', errorTone);
      await box.hover();
      expect(await settledBorderColor(box)).toBe(await themeErrorHoverIn(field, scheme));
    });
  }

  for (const scheme of ['dark', 'light'] as const) {
    test(`an invalid switch tints its hovered track in the error hover tone (${scheme})`, async ({ page }) => {
      const root = await openStory(page, SWITCH_DEFAULT);
      const field = root.locator('et-choice-field', { hasText: 'Accept terms' });
      const toggle = field.getByRole('switch');
      const track = field.locator('.et-switch-track');

      await setColorScheme(root, scheme);
      await toggle.focus();
      await toggle.blur();
      await expect(field).toHaveAttribute('data-error');

      const hoverTone = await themeErrorHoverMixIn(field, scheme, 40);

      expect(await settledBackgroundColor(track)).not.toBe(hoverTone);
      await track.hover();
      expect(await settledBackgroundColor(track)).toBe(hoverTone);
    });
  }

  test('an invalid radio group draws its circles in the error theme, at rest and hovered', async ({ page }) => {
    const root = await openStory(page, RADIO_GROUP_DEFAULT, { args: { required: true } });
    const group = root.locator('et-radio-group');
    const option = root.getByRole('radio').first();
    const circle = group.locator('.et-radio-circle').first();

    await option.focus();
    await option.blur();
    await expect(group).toHaveAttribute('data-error');

    const errorTone = await themePrimaryIn(group);

    await expect(circle).toHaveCSS('border-top-color', errorTone);
    await circle.hover();
    expect(await settledBorderColor(circle)).toBe(errorTone);
  });
});

test.describe('choice-inputs / async validation', () => {
  test('the radio group is aria-busy while its async validator runs, and drops it once settled', async ({ page }) => {
    const root = await openStory(page, RADIO_GROUP_ASYNC_VALIDATION);
    const group = root.getByRole('radiogroup');
    const green = root.getByRole('radio', { name: 'Green' });

    await expect(group).not.toHaveAttribute('aria-busy');

    await green.click();

    await expect(green).toHaveAttribute('aria-checked', 'true');
    await expect(group).toHaveAttribute('aria-busy', 'true');
    await expect(group).not.toHaveAttribute('aria-busy', { timeout: 5000 });
  });
});

test.describe('switch / track edge', () => {
  test('the off track draws no edge, at rest and hovered', async ({ page }) => {
    const root = await openStory(page, SWITCH_DEFAULT);
    const track = root.locator('et-switch:not([aria-checked="true"]) .et-switch-track').first();

    await expect(track).toHaveCSS('box-shadow', 'none');
    const rest = await settledBackgroundColor(track);
    await track.hover();
    await expect(track).toHaveCSS('box-shadow', 'none');
    expect(await settledBackgroundColor(track)).toBe(rest);
  });

  for (const [scheme, edge] of [
    ['light', 'rgb(1, 2, 3) 0px 0px 0px 1px inset'],
    ['dark', 'rgba(0, 0, 0, 0) 0px 0px 0px 1px inset'],
  ] as const) {
    test(`the on track draws its ink edge only in the light scheme (${scheme})`, async ({ page }) => {
      const root = await openStory(page, SWITCH_DEFAULT);
      await setColorScheme(root, scheme);
      await root
        .locator('et-switch:not([aria-checked="true"])')
        .first()
        .evaluate((el) => el.setAttribute('data-e2e-edge', ''));
      const toggle = root.locator('et-switch[data-e2e-edge]');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-checked', 'true');

      const track = toggle.locator('.et-switch-track');
      await track.evaluate((el: HTMLElement) => el.style.setProperty('--et-tone-text', 'rgb(1 2 3)'));

      await expect(track).toHaveCSS('box-shadow', edge);
    });
  }
});
