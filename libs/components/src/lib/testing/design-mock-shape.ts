export type DesignMockShape = { tag: string; classes: string[]; attributes: string[]; children: DesignMockShape[] };

const RELEVANT_ATTRIBUTE = /^(data-|aria-|disabled$|type$|role$|hidden$)/;

const TRANSIENT_ATTRIBUTE = /^data-et-theme-swap$/;

const ID_REFERENCE_ATTRIBUTE = /^aria-(labelledby|describedby|controls|activedescendant)$/;

const valueOf = (attribute: Attr) =>
  ID_REFERENCE_ATTRIBUTE.test(attribute.name) ? attribute.value.replace(/\S+/g, 'ref') : attribute.value;

/** The tag, sorted classes, relevant attributes and children of an element - what a design mock must match. */
export const shapeOf = (element: Element): DesignMockShape => ({
  tag: element.tagName.toLowerCase(),
  classes: [...element.classList].sort(),
  attributes: [...element.attributes]
    .filter((attribute) => RELEVANT_ATTRIBUTE.test(attribute.name) && !TRANSIENT_ATTRIBUTE.test(attribute.name))
    .map((attribute) => `${attribute.name}=${valueOf(attribute)}`)
    .sort(),
  children: [...element.children].map(shapeOf),
});

/**
 * Parses a mock's HTML and returns the shape of the first element matching `selector`. A `data-et-auto-surface`
 * becomes the `et-surface--inherited` class that `etAutoSurface` renders when no surface theme is registered.
 */
export const mockShapeOf = (html: string, selector: string) => {
  const template = document.createElement('template');
  template.innerHTML = html;

  for (const element of template.content.querySelectorAll('[data-et-auto-surface]')) {
    element.removeAttribute('data-et-auto-surface');
    element.classList.add('et-surface--inherited');
  }

  const drawn = template.content.querySelector(selector);
  if (!drawn) throw new Error(`the mock drew no ${selector}`);

  return shapeOf(drawn);
};
