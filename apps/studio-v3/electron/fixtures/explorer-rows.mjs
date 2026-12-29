const holds = (title) => `.et-tree-node:has(.et-tree-node-label [title=${JSON.stringify(title)}])`;

const LABEL = '.et-tree-node-label';

/** The row of the page called `name` in „Seiten“. */
export const pageRowIn = (page, name) => page.locator(`et-tree[aria-label="Seiten"] ${holds(name)}[aria-level="1"] ${LABEL}`);

/** The rows of the sections called `name` of the shown page: the first level of „Aufbau“, not what stands in a section. */
export const sectionRowsIn = (page, name) =>
  page.locator(`et-tree[aria-label="Aufbau"] ${holds(name)}[aria-level="1"] ${LABEL}`);

/** Marks the section called `name` on its page: a click on the row that is marked already would open the section alone. */
export const markSectionIn = async (page, name) => {
  const row = page.locator(`et-tree[aria-label="Aufbau"] ${holds(name)}[aria-level="1"]`).first();
  if ((await row.getAttribute('aria-selected')) !== 'true') await row.locator(LABEL).first().click();
};

/** The rows of the components called `name` in „Komponenten“. */
export const componentRowsIn = (page, name) => page.locator(`et-tree[aria-label="Komponenten"] ${holds(name)} ${LABEL}`);

/** The trees „Seiten“ and „Aufbau“: the pages and what the shown one holds. */
export const pageTreesIn = (page) => page.locator('et-tree[aria-label="Seiten"], et-tree[aria-label="Aufbau"]');

const MOST_ROWS = 60;

/** Opens the closed rows of „Aufbau“ from the top until the row called `title` is there, all of them without a `title`. */
export const openRowsIn = async (page, title) => {
  const tree = page.locator('et-tree[aria-label="Aufbau"]');
  const closed = tree.locator('.et-tree-node[aria-expanded="false"]');
  const isThere = async () => !!title && (await tree.locator(`${LABEL} [title=${JSON.stringify(title)}]`).count()) > 0;
  await tree.locator('.et-tree-node[aria-expanded]').first().waitFor({ timeout: 60_000 });
  for (let turn = 0; !(await isThere()) && (await closed.count()); turn++) {
    if (turn === MOST_ROWS) throw new Error(`„Aufbau“ still has closed rows after ${MOST_ROWS} clicks`);
    const left = await closed.count();
    const value = await closed.first().locator(LABEL).first().innerText();
    await closed.first().locator('.et-tree-node-chevron').first().click();
    await page.waitForTimeout(300);
    if ((await closed.count()) === left && (await closed.first().locator(LABEL).first().innerText()) === value)
      throw new Error(`"${value}" in „Aufbau“ does not open`);
  }
  if (title && !(await isThere())) throw new Error(`„Aufbau“ has no row "${title}"`);
};

/** The first row of „Aufbau“ that opens variants of a part, not those of the page as a whole. */
export const partVariantsRowIn = (page) =>
  page
    .locator(`et-tree[aria-label="Aufbau"] .et-tree-node[aria-level="2"] > ${LABEL}`)
    .filter({ hasText: /^\s*\d+ Varianten?\s*$/u })
    .first();
