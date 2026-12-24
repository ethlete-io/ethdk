const holds = (title) => `.et-tree-node:has(.et-tree-node-label [title=${JSON.stringify(title)}])`;

const LABEL = '.et-tree-node-label';

/** The row of the page called `name` in „Seiten“. */
export const pageRowIn = (page, name) => page.locator(`et-tree[aria-label="Seiten"] ${holds(name)}[aria-level="1"] ${LABEL}`);

/** The rows of the sections called `name` of the shown page: the first level of „Aufbau“, not what stands in a section. */
export const sectionRowsIn = (page, name) =>
  page.locator(`et-tree[aria-label="Aufbau"] ${holds(name)}[aria-level="1"] ${LABEL}`);

/** The rows of the components called `name` in „Komponenten“. */
export const componentRowsIn = (page, name) => page.locator(`et-tree[aria-label="Komponenten"] ${holds(name)} ${LABEL}`);

/** The trees „Seiten“ and „Aufbau“: the pages and what the shown one holds. */
export const pageTreesIn = (page) => page.locator('et-tree[aria-label="Seiten"], et-tree[aria-label="Aufbau"]');
