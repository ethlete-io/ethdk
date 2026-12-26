const products = new Map();

/** The place `{ page, device, width, path }` the own drawing of `component` in the product `folder` is made from, with the drawings last `drawn` from it; undefined before one is measured. Held in memory only. */
export const drawingPlaceOf = (folder, component) => products.get(folder)?.get(component);

export const holdDrawingPlace = (folder, component, place) => {
  const held = products.get(folder) ?? new Map();
  held.set(component, { ...held.get(component), place });
  products.set(folder, held);
};
