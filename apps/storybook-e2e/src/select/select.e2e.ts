import { CDPSession, Locator, Page, expect, test } from '@playwright/test';
import { boxOf, expectFieldFocusVisible, expectTouchMode, openStory, pressKey, settle, tap } from '../support';

const DEFAULT_STORY_ID = 'components-forms-select--default';
const PRESELECTED_STORY_ID = 'components-forms-select--preselected';
const SEARCHABLE_STORY_ID = 'components-forms-select--searchable';
const SEARCHABLE_LONG_LABEL_STORY_ID = 'components-forms-select--searchable-long-label';
const ASYNC_OPTIONS_STORY_ID = 'components-forms-select--async-options';
const OBJECT_VALUES_STORY_ID = 'components-forms-select--object-values';
const SELECT_ALL_STORY_ID = 'components-forms-select--select-all';
const MULTIPLE_STORY_ID = 'components-forms-select--multiple';
const MAX_SELECTION_STORY_ID = 'components-forms-select--max-selection';
const MANY_OPTIONS_STORY_ID = 'components-forms-select--many-options';
const CUSTOM_VALUES_STORY_ID = 'components-forms-select--custom-values';
const OPTION_GROUP_SEARCH_STORY_ID = 'components-forms-select-option-group--with-search';

/** The option's `id`, which `aria-activedescendant` must carry. No id is a failure, not a pass. */
const idOf = async (option: Locator) => {
  const id = await option.getAttribute('id');

  if (!id) throw new Error('the option has no id, so aria-activedescendant cannot name it');

  return id;
};

interface ResizeWidthSample {
  panel: number;
  pane: number;
}

const startResizeWidthSampling = (page: Page) =>
  page.evaluate(() => {
    const samples: ResizeWidthSample[] = [];
    const record = () => {
      const panel = document.querySelector('.et-select-panel--resizing');
      const pane = panel?.closest('.et-select-overlay-pane');

      if (panel && pane) {
        samples.push({ panel: panel.getBoundingClientRect().width, pane: pane.getBoundingClientRect().width });
      }

      requestAnimationFrame(record);
    };

    (window as unknown as { resizeWidthSamples: ResizeWidthSample[] }).resizeWidthSamples = samples;
    requestAnimationFrame(record);
  });

const readResizeWidthSamples = (page: Page) =>
  page.evaluate(() => (window as unknown as { resizeWidthSamples: ResizeWidthSample[] }).resizeWidthSamples);

/** Deletes Tailwind preflight's `[hidden]` rule, so the page cascades like an app without Tailwind. */
const dropPreflightHiddenRule = (page: Page) =>
  page.evaluate(() => {
    const prune = (owner: CSSStyleSheet | CSSGroupingRule) => {
      for (let index = owner.cssRules.length - 1; index >= 0; index--) {
        const rule = owner.cssRules[index];

        if (rule instanceof CSSStyleRule && rule.selectorText.startsWith('[hidden]')) {
          owner.deleteRule(index);
        } else if (rule instanceof CSSGroupingRule) {
          prune(rule);
        }
      }
    };

    for (const sheet of Array.from(document.styleSheets)) prune(sheet);
  });

const heightOf = (locator: Locator) => locator.evaluate((element) => element.getBoundingClientRect().height);

const TRANSPARENT = 'rgba(0, 0, 0, 0)';

const backgroundOf = (locator: Locator) => locator.evaluate((element) => getComputedStyle(element).backgroundColor);
const outlineStyleOf = (locator: Locator) => locator.evaluate((element) => getComputedStyle(element).outlineStyle);

async function pressArrowDown(page: Page, times: number): Promise<void> {
  for (let press = 0; press < times; press++) await page.keyboard.press('ArrowDown');

  await settle(page, 200);
}

test.describe('select / focus', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus order');

  test('Tab reaches the trigger and the focus ring is visible', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const trigger = root.getByRole('combobox');

    await pressKey(page, 'Tab');

    await expectFieldFocusVisible(trigger);
  });
});

test.describe('select / keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard navigation');

  for (const key of ['Enter', ' ', 'ArrowDown']) {
    test(`${key === ' ' ? 'Space' : key} opens the listbox`, async ({ page }) => {
      const root = await openStory(page, DEFAULT_STORY_ID);
      const trigger = root.getByRole('combobox');

      await pressKey(page, 'Tab');
      await pressKey(page, key);

      await expect(trigger).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByRole('listbox')).toBeVisible();
    });
  }

  test('the first option is active on open, ArrowDown moves the active option forward, ArrowUp moves it back', async ({
    page,
  }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const trigger = root.getByRole('combobox');
    const apple = page.getByRole('option', { name: 'Apple' });
    const banana = page.getByRole('option', { name: 'Banana' });

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');

    await expect(apple).toHaveAttribute('data-active', 'true');
    await expect(trigger).toHaveAttribute('aria-activedescendant', await idOf(apple));

    await pressKey(page, 'ArrowDown');
    await expect(banana).toHaveAttribute('data-active', 'true');
    await expect(trigger).toHaveAttribute('aria-activedescendant', await idOf(banana));

    await pressKey(page, 'ArrowUp');
    await expect(apple).toHaveAttribute('data-active', 'true');
  });

  test('Enter commits the active option and closes the panel', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const trigger = root.getByRole('combobox');

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');
    await pressKey(page, 'ArrowDown');
    await pressKey(page, 'Enter');

    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(trigger).toContainText('Banana');
  });

  test('Escape closes the panel without changing the selection', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const trigger = root.getByRole('combobox');

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');
    await pressKey(page, 'ArrowDown');
    await pressKey(page, 'ArrowDown');
    await pressKey(page, 'Escape');

    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(trigger).toContainText('Pick a fruit');
  });

  test('a printable character commits the first matching option while closed', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const trigger = root.getByRole('combobox');

    await pressKey(page, 'Tab');
    await pressKey(page, 'c');

    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toContainText('Cherry');
  });

  test('a printable character moves virtual focus to the first match while open', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const trigger = root.getByRole('combobox');
    const grape = page.getByRole('option', { name: 'Grape' });

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');
    await pressKey(page, 'g');

    await expect(grape).toHaveAttribute('data-active', 'true');

    await pressKey(page, 'Enter');

    await expect(trigger).toContainText('Grape');
  });

  test('the preselected option is reflected in the trigger text and aria-selected', async ({ page }) => {
    const root = await openStory(page, PRESELECTED_STORY_ID);
    const trigger = root.getByRole('combobox');

    await expect(trigger).toContainText('Banana');

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');

    await expect(page.getByRole('option', { name: 'Banana' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('option', { name: 'Apple' })).toHaveAttribute('aria-selected', 'false');
  });

  test('a Tab past the panel last control closes the listbox', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const trigger = root.getByRole('combobox');

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');
    await expect(page.getByRole('listbox')).toBeVisible();

    await pressKey(page, 'Tab');

    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  for (const [name, id] of [
    ['trigger', DEFAULT_STORY_ID],
    ['trigger-hosted search', SEARCHABLE_STORY_ID],
  ] as const) {
    test(`a Tab from the open ${name} past the page's last tab stop does not pull focus back`, async ({ page }) => {
      const root = await openStory(page, id);
      const trigger = root.getByRole('combobox');

      await pressKey(page, 'Tab');
      await pressKey(page, 'ArrowDown');
      await expect(page.getByRole('listbox')).toBeVisible();

      await pressKey(page, 'Tab');

      await expect(page.getByRole('listbox')).toHaveCount(0);
      await settle(page, 300);
      await expect(trigger).not.toBeFocused();
    });
  }

  test('ArrowDown on the last loaded option loads the next page, and the next ArrowDown moves into it', async ({
    page,
  }) => {
    await openStory(page, ASYNC_OPTIONS_STORY_ID);
    const options = page.getByRole('option');

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowDown');
    await expect(options).toHaveCount(4);

    await pressKey(page, 'ArrowDown');
    await pressKey(page, 'ArrowDown');
    await pressKey(page, 'ArrowDown');
    await expect(options.nth(3)).toHaveAttribute('data-active', 'true');

    await pressKey(page, 'ArrowDown');
    await expect(options).toHaveCount(8);
    await expect(options.nth(3)).toHaveAttribute('data-active', 'true');

    await pressKey(page, 'ArrowDown');
    await expect(options.nth(4)).toHaveAttribute('data-active', 'true');
  });

  test('Enter picks nothing while the options still answer an older search, then picks the match', async ({ page }) => {
    const root = await openStory(page, ASYNC_OPTIONS_STORY_ID);
    const options = page.getByRole('option');
    const search = root.locator('input[etSelectSearch]');

    await search.click();
    await expect(options).toHaveCount(4);
    await search.pressSequentially('don');
    await page.keyboard.press('Enter');

    await expect(options).toHaveText(['Donald Knuth']);
    await expect(root.getByText('Form value: null')).toBeVisible();

    await page.keyboard.press('Enter');
    await expect(root.getByText('Form value: "Donald Knuth"')).toBeVisible();
  });

  test('Enter picks an option of the current search while the next page loads', async ({ page }) => {
    const root = await openStory(page, ASYNC_OPTIONS_STORY_ID);
    const options = page.getByRole('option');
    const search = root.locator('input[etSelectSearch]');

    await search.click();
    await expect(options).toHaveCount(4);
    await search.pressSequentially('a');
    await settle(page, 900);
    await pressArrowDown(page, 4);
    await page.keyboard.press('Enter');

    await expect(root.getByText('Form value: null')).toBeHidden();
  });
});

test.describe('select / multi keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard shortcuts');

  test('Shift+ArrowDown toggles the option it moves onto, Ctrl+A selects every enabled option and the next one clears them', async ({
    page,
  }) => {
    const root = await openStory(page, MULTIPLE_STORY_ID);
    const chips = root.locator('et-chip');

    await root.getByRole('combobox').click();
    await expect(page.getByRole('option', { name: 'Apple' })).toHaveAttribute('data-active', 'true');

    await pressKey(page, 'Shift+ArrowDown');
    await expect(page.getByRole('option', { name: 'Banana' })).toHaveAttribute('data-active', 'true');
    await expect(chips).toHaveText(['Apple', 'Cherry', 'Banana']);

    await pressKey(page, 'Shift+ArrowDown');
    await expect(chips).toHaveText(['Apple', 'Banana']);

    await pressKey(page, 'Control+a');
    await expect(chips).toHaveText(['Apple', 'Banana', 'Cherry', 'Dragonfruit', 'Fig', 'Grape']);

    await pressKey(page, 'Control+a');
    await expect(chips).toHaveCount(0);
    await expect(page.getByRole('listbox')).toBeVisible();
  });

  test('Enter that confirms an IME composition does not pick an option', async ({ page }) => {
    const root = await openStory(page, SEARCHABLE_STORY_ID);
    const client = await page.context().newCDPSession(page);

    await root.getByRole('combobox').click();
    await expect(page.getByRole('option')).not.toHaveCount(2);
    await client.send('Input.imeSetComposition', { text: 'b', selectionStart: 1, selectionEnd: 1 });
    await expect(page.getByRole('option')).toHaveCount(2);
    await client.send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 229,
    });
    await settle(page, 200);

    await expect(page.getByRole('listbox')).toBeVisible();
    await expect(page.getByRole('option', { selected: true })).toHaveCount(0);
  });

  test('Enter right after fast typing commits exactly the typed text as a custom value', async ({ page }) => {
    const root = await openStory(page, CUSTOM_VALUES_STORY_ID);
    const chips = root.locator('et-chip');
    const search = root.locator('input[etSelectSearch]');

    await root.getByRole('combobox').click();
    await expect(page.getByRole('listbox')).toBeVisible();
    await expect(chips).toHaveCount(0);

    await search.pressSequentially('kiwi', { delay: 0 });
    await page.keyboard.press('Enter');

    await expect(chips).toHaveText(['kiwi']);
  });
});

test.describe('select / layout', () => {
  test('the panel keeps the pane width while its block size animates past a long truncated option', async ({
    page,
  }) => {
    const root = await openStory(page, SEARCHABLE_LONG_LABEL_STORY_ID);
    const search = page.getByPlaceholder('Search fruits');
    const options = page.getByRole('option');

    await root.getByRole('combobox').click();
    await expect(search).toBeFocused();
    await expect(options).toHaveCount(8);

    await startResizeWidthSampling(page);

    await search.pressSequentially('an');
    await expect(options).toHaveCount(2);
    await settle(page, 400);

    await search.fill('');
    await expect(options).toHaveCount(8);
    await settle(page, 400);

    const samples = await readResizeWidthSamples(page);

    expect(samples.length).toBeGreaterThan(0);
    expect(Math.max(...samples.map(({ panel, pane }) => panel - pane))).toBeLessThanOrEqual(1);
  });

  test('a full multi select keeps its chip layout and a usable search input while open', async ({ page }) => {
    const root = await openStory(page, MAX_SELECTION_STORY_ID);
    const search = root.locator('input[etSelectSearch]');
    const layoutOf = () =>
      root.locator('et-chip, input[etSelectSearch]').evaluateAll((elements) =>
        elements.map((element) => {
          const box = element.getBoundingClientRect();

          return [Math.round(box.x), Math.round(box.y)];
        }),
      );

    await search.click();

    for (const name of ['Apple', 'Banana', 'Cherry']) await page.getByRole('option', { name }).click();

    await page.mouse.click(1, 1);
    await expect(page.getByRole('listbox')).toHaveCount(0);

    const closed = await layoutOf();

    await search.click();
    await expect(page.getByRole('listbox')).toBeVisible();
    await expect(root.locator('.et-input-clear')).toBeVisible();

    expect(await layoutOf()).toEqual(closed);

    await search.pressSequentially('an');
    await expect(page.getByRole('option')).toHaveText(['Banana']);
  });

  test('an empty select without a placeholder keeps the height of one that shows its placeholder', async ({ page }) => {
    const args = { appearance: 'underline', size: 'sm' };
    const withPlaceholder = await openStory(page, DEFAULT_STORY_ID, { args });
    const placeholderHeight = await heightOf(withPlaceholder.locator('et-select'));

    const empty = await openStory(page, DEFAULT_STORY_ID, { args: { ...args, placeholder: '' } });

    await expect(empty.locator('.et-select-value')).toHaveText('');
    expect(placeholderHeight).toBeGreaterThan(0);
    expect(await heightOf(empty.locator('et-select'))).toBe(placeholderHeight);
  });
});

test.describe('select / position', () => {
  test('the panel opens below the field and mirrors the control frame width', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const frame = root.locator('.et-form-field-control-frame');

    await root.getByRole('combobox').click();
    await expect(page.locator('.et-select-overlay-pane.et-animation-enter-done')).toBeVisible();

    const field = await boxOf(frame);
    const panel = await boxOf(page.locator('.et-select-panel'));

    expect(panel.y).toBeGreaterThanOrEqual(field.y + field.height - 1);
    expect(Math.abs(panel.x - field.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(panel.width - field.width)).toBeLessThanOrEqual(1);
  });
});

test.describe('select / focus ring source', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard and mouse');

  test('a keyboard open rings the selected option', async ({ page }) => {
    await openStory(page, PRESELECTED_STORY_ID);
    const banana = page.getByRole('option', { name: 'Banana' });

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');

    await expect(banana).toHaveAttribute('data-active', 'true');
    await expect.poll(() => outlineStyleOf(banana)).toBe('solid');
  });

  test('a click open leaves the selected option active without a ring', async ({ page }) => {
    const root = await openStory(page, PRESELECTED_STORY_ID);
    const banana = page.getByRole('option', { name: 'Banana' });

    await root.getByRole('combobox').click();
    await expect(page.locator('.et-select-overlay-pane.et-animation-enter-done')).toBeVisible();

    await expect(banana).toHaveAttribute('data-active', 'true');
    await settle(page, 200);
    expect(await outlineStyleOf(banana)).toBe('none');
  });

  test('a mouse move after keyboard navigation hands the highlight to the hovered option', async ({ page }) => {
    await openStory(page, DEFAULT_STORY_ID);
    const banana = page.getByRole('option', { name: 'Banana' });
    const dragonfruit = page.getByRole('option', { name: 'Dragonfruit' });

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');
    await expect(page.locator('.et-select-overlay-pane.et-animation-enter-done')).toBeVisible();
    await pressArrowDown(page, 3);
    await expect(dragonfruit).toHaveAttribute('data-active', 'true');
    await expect.poll(() => outlineStyleOf(dragonfruit)).toBe('solid');

    await banana.hover();

    await expect(banana).toHaveAttribute('data-active', 'true');
    await expect.poll(() => outlineStyleOf(dragonfruit)).toBe('none');
    await expect.poll(() => outlineStyleOf(banana)).toBe('none');
    await expect.poll(() => backgroundOf(banana)).not.toBe(TRANSPARENT);
  });

  test('a mouse nudge inside the hovered option after keyboard navigation takes the highlight back', async ({
    page,
  }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const banana = page.getByRole('option', { name: 'Banana' });
    const cherry = page.getByRole('option', { name: 'Cherry' });

    await root.getByRole('combobox').click();
    await expect(page.locator('.et-select-overlay-pane.et-animation-enter-done')).toBeVisible();

    const box = await boxOf(banana);

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(banana).toHaveAttribute('data-active', 'true');

    await pressKey(page, 'ArrowDown');
    await expect(cherry).toHaveAttribute('data-active', 'true');
    await expect.poll(() => outlineStyleOf(cherry)).toBe('solid');

    await page.mouse.move(box.x + box.width / 2 + 6, box.y + box.height / 2);

    await expect(banana).toHaveAttribute('data-active', 'true');
    await expect.poll(() => outlineStyleOf(cherry)).toBe('none');
    await expect.poll(() => outlineStyleOf(banana)).toBe('none');
  });
});

test.describe('select / pointer', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: hover');

  test('a click anywhere on the control frame opens the panel', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const frame = await boxOf(root.locator('.et-form-field-control-frame'));

    await page.mouse.click(frame.x + frame.width - 4, frame.y + frame.height / 2);

    await expect(root.getByRole('combobox')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('listbox')).toBeVisible();
  });

  test('hovering an option moves the active option, leaving the list clears its highlight, a keyboard highlight stays', async ({
    page,
  }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const trigger = root.getByRole('combobox');
    const cherry = page.getByRole('option', { name: 'Cherry' });

    await trigger.click();
    await expect(page.locator('.et-select-overlay-pane.et-animation-enter-done')).toBeVisible();

    await cherry.hover();
    await expect(cherry).toHaveAttribute('data-active', 'true');
    await expect(trigger).toHaveAttribute('aria-activedescendant', await idOf(cherry));

    await expect.poll(() => backgroundOf(cherry)).not.toBe(TRANSPARENT);

    const listbox = await boxOf(page.locator('.et-select-panel'));

    await page.mouse.move(listbox.x + listbox.width + 40, listbox.y + listbox.height / 2);
    await expect.poll(() => backgroundOf(cherry)).toBe(TRANSPARENT);

    await pressKey(page, 'ArrowDown');
    const dragonfruit = page.getByRole('option', { name: 'Dragonfruit' });

    await expect(dragonfruit).toHaveAttribute('data-active', 'true');
    await expect.poll(() => outlineStyleOf(dragonfruit)).toBe('solid');

    await page.mouse.click(listbox.x + listbox.width + 40, listbox.y + listbox.height / 2);
    await expect(page.getByRole('listbox')).toHaveCount(0);
  });

  test('the clear button shows on a filled field and clears the value without moving focus', async ({ page }) => {
    const root = await openStory(page, PRESELECTED_STORY_ID);
    const trigger = root.getByRole('combobox');
    const clear = root.locator('.et-input-clear');

    await expect(clear).toBeVisible();

    await pressKey(page, 'Tab');
    await expect(trigger).toBeFocused();
    await expect(clear).toBeVisible();

    await clear.click();

    await expect(trigger).toContainText('Pick a fruit');
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(clear).toHaveCount(0);
  });
});

test.describe('select / virtualization', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: wheel and keyboard');

  test('a 2000-option list renders only a window of rows and scrolling moves the window', async ({ page }) => {
    const root = await openStory(page, MANY_OPTIONS_STORY_ID);
    const options = page.getByRole('option');

    await root.getByRole('combobox').click();
    await expect(page.getByRole('option', { name: 'Item 1 -', exact: false }).first()).toBeVisible();

    expect(await options.count()).toBeLessThan(60);

    await options.first().hover();
    await page.mouse.wheel(0, 20000);

    await expect(page.getByRole('option', { name: 'Item 1 - ' })).toHaveCount(0);
    await expect(options.first()).toBeVisible();
    expect(await options.count()).toBeLessThan(60);
  });

  test('ArrowDown past the rendered window keeps the active option rendered and in view', async ({ page }) => {
    const root = await openStory(page, MANY_OPTIONS_STORY_ID);
    const trigger = root.getByPlaceholder('Search 2000 items');
    const target = page.getByRole('option', { name: /^Item 80 - / });

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowDown');
    await expect(page.getByRole('option', { name: /^Item 1 - / })).toHaveAttribute('data-active', 'true');
    await expect(target).toHaveCount(0);

    await pressArrowDown(page, 79);

    await expect(target).toHaveAttribute('data-active', 'true');
    await expect(target).toBeInViewport();
    await expect(trigger).toHaveAttribute('aria-activedescendant', await idOf(target));
  });

  test('the search filters across the full data set, not just the rendered window', async ({ page }) => {
    const root = await openStory(page, MANY_OPTIONS_STORY_ID);
    const search = page.getByPlaceholder('Search 2000 items');

    await root.getByRole('combobox').click();
    await expect(search).toBeFocused();

    await search.pressSequentially('Item 1999 ');

    await expect(page.getByRole('option')).toHaveCount(1);
    await expect(page.getByRole('option')).toContainText('Item 1999 -');
  });
});

test.describe('select / option groups', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: group filtering is covered once');

  test('a search hides a group whose options it all filters out, without Tailwind preflight', async ({ page }) => {
    const root = await openStory(page, OPTION_GROUP_SEARCH_STORY_ID);
    const search = page.getByPlaceholder('Search players');

    await dropPreflightHiddenRule(page);
    await root.getByRole('combobox').click();
    await expect(search).toBeFocused();

    await search.pressSequentially('Kane');

    await expect(page.getByRole('option')).toHaveCount(1);
    await expect(page.locator('et-select-option-group', { hasText: 'Midfielders' })).toBeHidden();
    await expect(page.locator('et-select-option-group', { hasText: 'Forwards' })).toBeVisible();
  });
});

test.describe('select / compareWith', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: value matching is covered once');

  test('matches copied object values to their options, across an options reload', async ({ page }) => {
    const root = await openStory(page, OBJECT_VALUES_STORY_ID);
    const chips = root.locator('et-chip');

    await expect(chips).toHaveText(['Platform', 'Growth']);

    await root.getByRole('button', { name: 'Reload options' }).click();
    await root.getByRole('combobox').click();

    await expect(page.getByRole('option', { name: 'Platform' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('option', { name: 'Payments' })).toHaveAttribute('aria-selected', 'false');
    await expect(page.getByRole('option', { name: 'Growth' })).toHaveAttribute('aria-selected', 'true');

    await page.getByRole('option', { name: 'Platform' }).click();

    await expect(page.getByRole('option', { name: 'Platform' })).toHaveAttribute('aria-selected', 'false');
    await expect(chips).toHaveText(['Growth']);
  });
});

test.describe('select / select all', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard navigation');

  test('the select-all row leads the listbox and toggles every enabled option from the keyboard', async ({ page }) => {
    const root = await openStory(page, SELECT_ALL_STORY_ID);
    const chips = root.locator('et-chip');
    const selectAll = page.getByRole('option', { name: 'Select all' });

    await root.getByRole('combobox').click();

    await expect(page.getByRole('option').first()).toHaveText('Select all');
    await expect(selectAll).toHaveAttribute('aria-checked', 'mixed');
    await expect(root.getByRole('combobox')).toBeFocused();

    await expect(page.getByRole('option', { name: 'Apple' })).toHaveAttribute('data-active', 'true');

    await pressKey(page, 'ArrowUp');
    await expect(selectAll).toHaveAttribute('data-active', 'true');
    await expect(root.getByRole('combobox')).toHaveAttribute('aria-activedescendant', await idOf(selectAll));

    await pressKey(page, 'Enter');
    await expect(selectAll).toHaveAttribute('aria-checked', 'true');
    await expect(chips).toHaveText(['Apple', 'Banana', 'Cherry', 'Dragonfruit', 'Fig', 'Grape']);

    await pressKey(page, 'Enter');
    await expect(selectAll).toHaveAttribute('aria-checked', 'false');
    await expect(chips).toHaveCount(0);
  });

  test('the mixed mark paints in the theme ink', async ({ page }) => {
    const root = await openStory(page, SELECT_ALL_STORY_ID);

    await root.getByRole('combobox').click();

    const dash = page.locator('.et-select-all-option-dash');

    await expect(dash).toBeVisible();

    const colors = await dash.evaluate((element) => {
      const probe = document.createElement('span');

      probe.style.color = 'var(--et-tone-text)';
      element.append(probe);

      const ink = getComputedStyle(probe).color;

      probe.remove();

      return { dash: getComputedStyle(element).backgroundColor, ink };
    });

    expect(colors.dash).toBe(colors.ink);
  });
});

test.describe('select / touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: tap interaction');

  test('the touch project satisfies the coarse-pointer check', async ({ page }) => {
    await openStory(page, DEFAULT_STORY_ID);

    await expectTouchMode(page);
  });

  test('a tap on the trigger opens the panel as the same anchored overlay', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const trigger = root.getByRole('combobox');

    await tap(trigger);

    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('listbox')).toBeVisible();
  });

  test('a tap on an option selects it and closes the panel', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const trigger = root.getByRole('combobox');

    await tap(trigger);
    await tap(page.getByRole('option', { name: 'Cherry' }));

    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toContainText('Cherry');
  });
});

/** Playback rate 0 holds every animation in place; the overlay removes its pane only once they finish. */
async function freezeAnimations(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);

  await cdp.send('Animation.enable');
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 });

  return cdp;
}

const resumeAnimations = (cdp: CDPSession) => cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });

const SELECT_PANE = '.et-select-overlay-pane';

test.describe('select / leave animation', () => {
  test('the closed panel stays in the DOM while its leave animation runs, then it is removed', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const trigger = root.getByRole('combobox');
    const pane = page.locator(SELECT_PANE);

    await trigger.click();
    await expect(pane).toHaveClass(/et-animation-enter-done/);

    const cdp = await freezeAnimations(page);
    await page.getByRole('option', { name: 'Cherry' }).click();

    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toContainText('Cherry');
    await expect(pane).toHaveClass(/et-animation-leave-active/);
    await expect(pane.getByRole('listbox')).toHaveCount(1);
    await expect.poll(() => pane.evaluate((el) => el.getAnimations().length)).toBeGreaterThan(0);

    await resumeAnimations(cdp);

    await expect(pane).toHaveCount(0);
    await expect(page.getByRole('listbox')).toHaveCount(0);
  });

  test('reopening during the leave animation ends with one open, interactive panel', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const trigger = root.getByRole('combobox');
    const pane = page.locator(SELECT_PANE);

    await trigger.click();
    await expect(pane).toHaveClass(/et-animation-enter-done/);

    const cdp = await freezeAnimations(page);
    await page.getByRole('option', { name: 'Cherry' }).click();
    await expect(pane).toHaveClass(/et-animation-leave-active/);

    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');

    await resumeAnimations(cdp);

    await expect(pane).toHaveCount(1);
    await expect(pane).toHaveClass(/et-animation-enter-done/);
    await expect(pane).toHaveCSS('opacity', '1');
    await expect(page.getByRole('listbox')).toBeVisible();

    await page.getByRole('option', { name: 'Banana' }).click();

    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toContainText('Banana');
    await expect(pane).toHaveCount(0);
  });
});

test.describe('select / ghost variant', () => {
  test.skip(({ isMobile }) => isMobile, 'hover is a desktop pointer state');

  test('a ghost field shows no border on hover', async ({ page }) => {
    await openStory(page, 'components-forms-select--ghost');

    const control = page.locator('et-form-field .et-form-field-control-frame').first();
    await control.hover();

    await expect(control).toHaveCSS('border-top-color', /^rgba\(.*, 0\)$|^transparent$/);
  });
});

test('select / a select named only by aria-label names its listbox', async ({ page }) => {
  const root = await openStory(page, DEFAULT_STORY_ID, { args: { label: '' } });

  await root.locator('[role="combobox"]').click();

  await expect(page.getByRole('listbox', { name: 'Fruit', exact: true })).toBeVisible();
});
