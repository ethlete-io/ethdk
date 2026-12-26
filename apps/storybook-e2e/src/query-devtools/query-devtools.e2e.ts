import { Page, expect, test } from '@playwright/test';
import { openStory, settle, tap } from '../support';

const DEFAULT_STORY_ID = 'components-dev-tools-query-devtools--default';
const LAZY_STORY_ID = 'components-dev-tools-query-devtools--lazy';

const PANEL = '.et-query-devtools-panel';
const TOGGLE_BUTTON = 'et-query-devtools-toggle button';
const ACTIVE_TAB = '.et-query-devtools-tab--active';

async function pressShortcut(page: Page) {
  await page.keyboard.press('Control+Alt+KeyQ');
}

function appButton(page: Page) {
  return page.getByRole('button', { name: 'Download', exact: true });
}

async function countClicksOnAppButton(page: Page) {
  await appButton(page).evaluate((button) => {
    button.setAttribute('data-e2e-clicks', '0');
    button.addEventListener('click', () =>
      button.setAttribute('data-e2e-clicks', String(Number(button.getAttribute('data-e2e-clicks')) + 1)),
    );
  });
}

test.describe('query devtools / keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'keyboard shortcut');

  test('the shortcut opens the panel with focus on the active tab and closes it with focus restored', async ({
    page,
  }) => {
    await openStory(page, DEFAULT_STORY_ID);

    const trigger = appButton(page);
    await trigger.focus();

    await pressShortcut(page);
    await expect(page.locator(PANEL)).toBeVisible();
    await expect(page.locator(ACTIVE_TAB)).toBeFocused();

    await pressShortcut(page);
    await expect(page.locator(PANEL)).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test('closing from the panel without a previous focus lands on the floating toggle', async ({ page }) => {
    await openStory(page, DEFAULT_STORY_ID);

    await page.locator(TOGGLE_BUTTON).click();
    await expect(page.locator(ACTIVE_TAB)).toBeFocused();

    await page.locator(PANEL).getByRole('button', { name: /Close/ }).press('Enter');
    await expect(page.locator(PANEL)).toHaveCount(0);
    await expect(page.locator(TOGGLE_BUTTON)).toBeFocused();
  });

  test('closing the panel turns Inspect off, so app clicks reach the app', async ({ page }) => {
    await openStory(page, DEFAULT_STORY_ID);
    await countClicksOnAppButton(page);

    await pressShortcut(page);
    await page.locator('.et-query-devtools-inspect-btn').click();
    await expect(page.locator('.et-query-devtools-inspect-btn')).toHaveAttribute('aria-pressed', 'true');

    await pressShortcut(page);
    await expect(page.locator(PANEL)).toHaveCount(0);

    await appButton(page).click();
    await settle(page, 100);

    await expect(appButton(page)).toHaveAttribute('data-e2e-clicks', '1');
    await expect(page.locator('.et-query-devtools-inspect-box')).toHaveCount(0);
  });

  test('the lazy shell loads the panel on the first shortcut and focuses it', async ({ page }) => {
    await openStory(page, LAZY_STORY_ID);
    await expect(page.locator(TOGGLE_BUTTON)).toBeVisible();
    await expect(page.locator(PANEL)).toHaveCount(0);

    await pressShortcut(page);
    await expect(page.locator(PANEL)).toBeVisible();
    await expect(page.locator(ACTIVE_TAB)).toBeFocused();

    await pressShortcut(page);
    await expect(page.locator(PANEL)).toHaveCount(0);
  });
});

const AUTOMATION_STORY_ID = 'components-dev-tools-query-devtools--automation';
const PILL_HOST = '#et-query-devtools-pill';
const TOGGLE = 'et-query-devtools-toggle';

async function expectDevtoolsHidden(page: Page) {
  for (const selector of [PILL_HOST, TOGGLE, TOGGLE_BUTTON, PANEL]) {
    for (const element of await page.locator(selector).all()) {
      await expect(element).toBeHidden();
    }
  }
}

async function expectNoDevtoolsOverlap(page: Page) {
  const button = await appButton(page).boundingBox();
  expect(button).not.toBeNull();
  const hits = await page.evaluate((box) => {
    const overlaps = (r: DOMRect) =>
      !!box &&
      r.width > 0 &&
      r.height > 0 &&
      r.left < box.x + box.width &&
      r.right > box.x &&
      r.top < box.y + box.height &&
      r.bottom > box.y;
    return Array.from(
      document.querySelectorAll('#et-query-devtools-pill, et-query-devtools-toggle, .et-query-devtools-panel'),
    )
      .filter((el) => overlaps(el.getBoundingClientRect()))
      .map((el) => el.tagName);
  }, button);
  expect(hits).toEqual([]);
}

test.describe('query devtools / automation', () => {
  test('the UI hides itself under automation and never covers an app button', async ({ page }) => {
    await openStory(page, AUTOMATION_STORY_ID);
    await settle(page, 300);
    await countClicksOnAppButton(page);

    await expectDevtoolsHidden(page);
    await expectNoDevtoolsOverlap(page);

    await appButton(page).click();
    await settle(page, 100);
    await expect(appButton(page)).toHaveAttribute('data-e2e-clicks', '1');
  });

  test('the shortcut does not show the panel under automation', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard shortcut');
    await openStory(page, AUTOMATION_STORY_ID);
    await settle(page, 300);

    await pressShortcut(page);
    await settle(page, 200);

    await expectDevtoolsHidden(page);
    await expectNoDevtoolsOverlap(page);
  });

  test('showInAutomation keeps the toggle visible', async ({ page }) => {
    await openStory(page, DEFAULT_STORY_ID);

    await expect(page.locator(TOGGLE_BUTTON)).toBeVisible();
  });
});

test.describe('query devtools / queries tab', () => {
  for (const tab of ['Queries', 'Timeline']) {
    test(`the client picker of the ${tab} tab still names the picked client after a tab switch and a reload`, async ({
      page,
    }) => {
      const picker = page.locator(PANEL).getByRole('combobox', { name: 'Client' });
      const openTab = (name: string) =>
        page
          .locator(PANEL)
          .getByRole('tab', { name: new RegExp(`^\\s*${name}`) })
          .click();

      await openStory(page, DEFAULT_STORY_ID);
      await page.locator(TOGGLE_BUTTON).click();
      await openTab(tab);
      await picker.selectOption('devtools-demo');

      await openTab('Stacks');
      await openTab(tab);
      await expect(picker).toHaveValue('devtools-demo');

      await page.reload();
      await expect(picker).toHaveValue('devtools-demo');

      await picker.selectOption({ label: 'All clients' });
      await openTab('Stacks');
      await openTab(tab);
      await expect(picker).toHaveValue('');
    });
  }

  test('accent text uses the tone made for text, not the fill', async ({ page }) => {
    await openStory(page, DEFAULT_STORY_ID);
    await page.locator('html').evaluate((html) => {
      const style = document.createElement('style');
      style.textContent = '.et-query-devtools-host { --et-tone-fill: rgb(1 2 3); --et-tone-text: rgb(4 5 6); }';
      html.append(style);
    });
    await page.locator(TOGGLE_BUTTON).click();

    await expect(page.locator('.et-query-devtools-route-param').first()).toHaveCSS('color', 'rgb(4, 5, 6)');
  });
});

test.describe('query devtools / touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only');

  test('a query can be tapped in the list before and after another one is open', async ({ page }) => {
    await openStory(page, DEFAULT_STORY_ID);
    await tap(page.locator(TOGGLE_BUTTON));

    const detail = page.locator('.et-query-devtools-detail');
    const row = (route: string) => page.locator('.et-query-devtools-row-select', { hasText: route }).first();

    await tap(row('/server-time'));
    await expect(detail).toContainText('/server-time');

    await tap(row('/graphql'));
    await expect(detail).toContainText('/graphql');
  });
});

test.describe('query devtools / stacks tab', () => {
  test('the card of a paged stack names the error its tab counts', async ({ page }) => {
    await openStory(page, DEFAULT_STORY_ID);
    await page.locator(TOGGLE_BUTTON).click();

    const panel = page.locator(PANEL);
    const pagedCard = panel.locator('.et-query-devtools-card', { hasText: 'paged stack' });
    const errorChip = pagedCard.locator('.et-query-devtools-chip--error');

    await panel.getByRole('tab', { name: /^\s*Stacks/ }).click();
    await expect(pagedCard).toBeVisible();
    await expect(errorChip).toHaveCount(0);

    await panel.getByRole('button', { name: /^\s*More/ }).click();
    await page.getByRole('menuitem', { name: 'Mocks' }).click();
    await panel
      .locator('.et-query-devtools-mock-head', { hasText: '/posts' })
      .getByRole('button', { name: 'Capture', exact: true })
      .click();
    const mock = panel.locator('.et-query-devtools-mock-row');
    await mock.getByLabel('Status').fill('500');
    await mock.getByLabel('Status').press('Tab');
    await mock.getByRole('button', { name: 'Arm', exact: true }).click();

    await page.locator('et-sb-qd-paged').getByRole('button', { name: 'Next page' }).click();
    await panel.getByRole('tab', { name: /^\s*Stacks/ }).click();

    await expect(errorChip).toHaveText('error');
  });
});
