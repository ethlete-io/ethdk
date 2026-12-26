import { Locator, Page, expect, test } from '@playwright/test';
import { boxOf, openStory, settle, tabSequence } from '../support';

const HORIZONTAL_STORY_ID = 'components-data-display-bar-chart--horizontal';
const LARGE_VALUES_STORY_ID = 'components-data-display-bar-chart--horizontal-large-values';
const LARGE_VALUES_ARGS: Record<string, string | number>[] = [
  { width: 280 },
  { width: 280, currency: 'USD' },
  { width: 280, currency: 'USD', dataset: 'budget' },
];
const SANKEY_STORY_ID = 'components-data-display-sankey-chart--default';

const CATEGORIES = ['Falcons', 'Harbour City', 'Rovers', 'United Athletic Club', 'Wanderers'];
const VALUES = [54, 47, 41, 36, 29];

const barMark = (root: Locator, name: string) =>
  root.getByRole('img', { name, exact: true }).locator('.et-bar-chart-bar-mark');
const categoryLabels = (root: Locator) => root.locator('.et-bar-chart-category-axis .et-chart-axis-label');
const valueLabels = (root: Locator) => root.locator('.et-bar-chart-value-axis .et-chart-axis-label');
const sankeyNode = (root: Locator, name: string) =>
  root.getByRole('img', { name, exact: true }).locator('.et-sankey-chart-node-mark');
const sankeyLabel = (root: Locator, name: string) =>
  root.locator('.et-sankey-chart-label').filter({ hasText: new RegExp(`^${name}$`) });

const middleY = (box: { y: number; height: number }) => box.y + box.height / 2;

async function expectLabelTruncated(label: Locator) {
  await expect(label).toHaveCSS('text-overflow', 'ellipsis');
  expect(await label.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
}

const setDirection = (page: Page, direction: string) =>
  page.evaluate((dir) => {
    document.documentElement.dir = dir;
  }, direction);

async function expectValueLabelsInsideAndApart(root: Locator) {
  const chart = await boxOf(root.locator('et-bar-chart'));
  const labels = await valueLabels(root).evaluateAll((els) =>
    els.map((el) => {
      const { left, right } = el.getBoundingClientRect();

      return { left, right, isCut: el.scrollWidth > el.clientWidth };
    }),
  );

  expect(labels.length).toBeGreaterThan(1);
  labels.forEach((label, index) => {
    expect(label.isCut).toBe(false);
    expect(label.left).toBeGreaterThanOrEqual(chart.x - 0.5);
    expect(label.right).toBeLessThanOrEqual(chart.x + chart.width + 0.5);
    expect(label.left).toBeGreaterThan(labels[index - 1]?.right ?? -Infinity);
  });
}

test.describe('bar chart / horizontal layout', () => {
  test('the categories run top to bottom, each label left of the plot and level with its bar', async ({ page }) => {
    const root = await openStory(page, HORIZONTAL_STORY_ID);
    const labels = categoryLabels(root);
    const plot = await boxOf(root.locator('.et-bar-chart-plot'));

    await expect(labels).toHaveText(CATEGORIES);

    for (const [index, name] of CATEGORIES.entries()) {
      const label = await boxOf(labels.nth(index));
      const bar = await boxOf(barMark(root, name));

      expect(label.x + label.width).toBeLessThanOrEqual(plot.x + 1);
      expect(middleY(label)).toBeCloseTo(middleY(bar), 0);
    }
  });

  test('the bars grow right from one baseline, their lengths in proportion to the values', async ({ page }) => {
    const root = await openStory(page, HORIZONTAL_STORY_ID);
    const boxes = await Promise.all(CATEGORIES.map((name) => boxOf(barMark(root, name))));
    const first = boxes[0];

    expect(new Set(boxes.map((box) => Math.round(box.x)))).toEqual(new Set([Math.round(first?.x ?? 0)]));
    expect((boxes[4]?.width ?? 0) / (first?.width ?? 1)).toBeCloseTo((VALUES[4] ?? 0) / (VALUES[0] ?? 1), 1);
  });

  test('the value axis sits under the plot and counts up from left to right', async ({ page }) => {
    const root = await openStory(page, HORIZONTAL_STORY_ID);
    const plot = await boxOf(root.locator('.et-bar-chart-plot'));
    const ticks = root.locator('.et-bar-chart-value-axis .et-chart-axis-label');
    const first = await boxOf(ticks.first());
    const last = await boxOf(ticks.last());

    await expect(ticks.first()).toHaveText('0');
    expect(first.y).toBeGreaterThanOrEqual(plot.y + plot.height - 1);
    expect(last.x).toBeGreaterThan(first.x);
    expect(Number(await ticks.last().textContent())).toBeGreaterThanOrEqual(Math.max(...VALUES));
  });

  test('in a narrow chart the labels of large values keep clear of each other', async ({ page }) => {
    const root = await openStory(page, 'components-data-display-bar-chart--horizontal-large-values');
    const labels = root.locator('.et-bar-chart-value-axis .et-chart-axis-label');

    await expect(labels.first()).toHaveText('0');
    const boxes = await Promise.all((await labels.all()).map((label) => boxOf(label)));

    expect(boxes.length).toBeGreaterThan(1);
    boxes.slice(1).forEach((box, index) => {
      const previous = boxes[index];

      expect(box.x).toBeGreaterThan((previous?.x ?? 0) + (previous?.width ?? 0));
    });
  });

  for (const direction of ['ltr', 'rtl']) {
    for (const args of LARGE_VALUES_ARGS) {
      test(`${direction}, ${JSON.stringify(args)}: value labels stay inside the chart, uncut and apart`, async ({
        page,
      }) => {
        const root = await openStory(page, LARGE_VALUES_STORY_ID, { args });
        await setDirection(page, direction);

        await expectValueLabelsInsideAndApart(root);
      });
    }
  }

  for (const { dataset, width, shown } of [
    { dataset: 'revenue', width: 120, shown: ['$0.00'] },
    { dataset: 'budget', width: 120, shown: ['$0.00'] },
    { dataset: 'budget', width: 140, shown: ['-$200.00', '$0.00', '$200.00'] },
  ]) {
    test(`${dataset} at ${width}px, narrow plot: only end labels that would cover the zero label are left out`, async ({
      page,
    }) => {
      const root = await openStory(page, LARGE_VALUES_STORY_ID, { args: { width, currency: 'USD', dataset } });

      await expect(valueLabels(root)).toHaveText(shown);
    });
  }

  test('at twice the font size the value labels stay inside the chart, uncut and apart', async ({ page }) => {
    const root = await openStory(page, LARGE_VALUES_STORY_ID, { args: { dataset: 'sign-ups', width: 400 } });

    await page.evaluate(() => document.documentElement.style.setProperty('--et-bar-chart-font-size', '24px'));
    await expect(valueLabels(root).first()).toHaveCSS('font-size', '24px');
    await settle(page, 200);
    await expectValueLabelsInsideAndApart(root);
  });

  test('in a narrow chart the label column stops at 40% and cuts a long name off', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    const root = await openStory(page, HORIZONTAL_STORY_ID);
    const chart = await boxOf(root.locator('et-bar-chart'));
    const axis = await boxOf(root.locator('.et-bar-chart-category-axis'));

    expect(axis.width).toBeLessThanOrEqual(chart.width * 0.4 + 1);
    await expectLabelTruncated(categoryLabels(root).filter({ hasText: 'United Athletic Club' }));
  });
});

test.describe('bar chart / horizontal keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus order');

  test('Tab walks the bars from the top category down', async ({ page }) => {
    await openStory(page, HORIZONTAL_STORY_ID);

    const names = (await tabSequence(page, CATEGORIES.length)).map((stop) => stop.name);

    expect(names).toEqual(CATEGORIES);
  });
});

test.describe('sankey chart / labels', () => {
  test('a first-column label sits left of its node, a middle one on a chip over it, a last one right of it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    const root = await openStory(page, SANKEY_STORY_ID);

    const tickets = await boxOf(sankeyNode(root, 'Tickets'));
    const ticketsLabel = await boxOf(sankeyLabel(root, 'Tickets'));
    const revenue = await boxOf(sankeyNode(root, 'Match-day revenue'));
    const revenueLabel = await boxOf(sankeyLabel(root, 'Match-day revenue'));
    const reserves = await boxOf(sankeyNode(root, 'Reserves'));
    const reservesLabel = await boxOf(sankeyLabel(root, 'Reserves'));

    expect(ticketsLabel.x + ticketsLabel.width).toBeLessThanOrEqual(tickets.x);
    expect(revenueLabel.x).toBeLessThan(revenue.x);
    expect(revenueLabel.x + revenueLabel.width).toBeGreaterThan(revenue.x + revenue.width);
    expect(revenueLabel.x + revenueLabel.width / 2).toBeCloseTo(revenue.x + revenue.width / 2, 0);
    expect(reservesLabel.x).toBeGreaterThanOrEqual(reserves.x + reserves.width);

    expect(middleY(ticketsLabel)).toBeCloseTo(middleY(tickets), 0);
    expect(middleY(revenueLabel)).toBeCloseTo(middleY(revenue), 0);
    expect(middleY(reservesLabel)).toBeCloseTo(middleY(reserves), 0);
  });

  test('the labels stay inside the plot and out of the accessibility tree', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    const root = await openStory(page, SANKEY_STORY_ID);
    const plot = await boxOf(root.locator('.et-sankey-chart-plot'));
    const labels = await root
      .locator('.et-sankey-chart-label')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));

    await expect(root.locator('.et-sankey-chart-labels')).toHaveAttribute('aria-hidden', 'true');
    expect(labels).toHaveLength(8);
    expect(labels.every((box) => box.left >= plot.x - 1 && box.right <= plot.x + plot.width + 1)).toBe(true);
  });

  test('a label longer than its gutter is cut off with an ellipsis, and the node keeps its full name', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    const root = await openStory(page, SANKEY_STORY_ID, { args: { labelWidth: 40 } });

    await expectLabelTruncated(sankeyLabel(root, 'Stewards and staff'));
    await expect(root.getByRole('img', { name: 'Stewards and staff', exact: true })).toHaveCount(1);
  });
});

for (const story of ['bar-chart--default', 'line-chart--default']) {
  test(`${story} / in a right-to-left page the x labels stay under the plot, in its order`, async ({ page }) => {
    const root = await openStory(page, `components-data-display-${story}`);
    await setDirection(page, 'rtl');
    const plot = await boxOf(root.locator('[etChartPlot]'));
    const labels = root.locator('.et-chart-axis[data-orientation="horizontal"] .et-chart-axis-label');
    const boxes = await Promise.all((await labels.all()).map((label) => boxOf(label)));

    expect(boxes.length).toBeGreaterThan(1);
    boxes.forEach((box, index) => {
      expect(box.x).toBeGreaterThan(boxes[index - 1]?.x ?? plot.x - 20);
      expect(box.x + box.width).toBeLessThanOrEqual(plot.x + plot.width + 20);
    });
  });
}

test('line chart / a dot is never covered by the halo of its neighbour', async ({ page }) => {
  const root = await openStory(page, 'components-data-display-line-chart--dense-points');

  await expect(root.locator('.et-line-chart-point')).toHaveCount(90);

  const painted = await root.locator('.et-line-chart-series').evaluate((series) =>
    [...series.children].map((child) => {
      const { fill, stroke } = getComputedStyle(child);

      return child.matches('.et-line-chart-point') ? { fill, stroke } : null;
    }),
  );
  const firstDot = painted.findIndex((entry) => entry !== null);
  const dots = painted.slice(firstDot);

  expect(dots).toHaveLength(90);
  expect(new Set(dots.map((dot) => dot?.stroke))).toEqual(new Set(['none']));
});
