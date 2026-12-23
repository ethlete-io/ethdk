const holds = (title) => `.et-tree-node:has(.et-tree-node-label [title=${JSON.stringify(title)}])`;

const LABEL = '.et-tree-node-label';

/** The row of the page called `name`, not a link in „Aufbau“ with the same words. */
export const pageRowIn = (tree, name) => tree.locator(`${holds(name)}[aria-level="1"] ${LABEL}`);

/** The rows of the sections called `name` of `page`, else of the first page: directly under „Aufbau“, not what stands in a section. */
export const sectionRowsIn = (tree, name, page) => {
  const from = page === undefined ? '' : `${holds(page)}[aria-level="1"] ~ `;

  return tree.locator(
    `${from}${holds('Aufbau')} ~ ${holds(name)}[aria-level="3"]:not(${from}${holds('Bausteine')} ~ *) ${LABEL}`,
  );
};

/** The rows of the components called `name` in the list „Bausteine“. */
export const componentRowsIn = (tree, name) =>
  tree.locator(`${holds('Bausteine')} ~ ${holds(name)}[aria-level="3"] ${LABEL}`);
