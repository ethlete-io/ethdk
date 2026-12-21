/* eslint-disable ethlete/no-dom-query -- measures the agent's free markup, parsed in Node or rendered in a frame; no Angular query reaches either */
const IMAGE_TAGS = new Set(['IMG', 'SVG']);
const INLINE_TAGS = new Set(['SPAN', 'STRONG', 'EM', 'B', 'I', 'SMALL', 'TIME', 'MARK', 'ABBR']);
const CONTROL_TAGS = new Set(['A', 'BUTTON']);
const SHOW_TEXT = 4;

const isImage = (element: Element) =>
  IMAGE_TAGS.has(element.tagName) ||
  (!element.children.length &&
    !element.textContent?.trim() &&
    (element.closest('[aria-hidden="true"]') !== null || element.getAttribute('role') === 'img'));

/** How many non-empty texts and images `element` holds, itself included. */
export const contentOf = (element: Element) => {
  let texts = 0;
  const walker = element.ownerDocument.createTreeWalker(element, SHOW_TEXT);
  while (walker.nextNode()) if (walker.currentNode.textContent?.trim()) texts++;
  const images = [element, ...element.querySelectorAll('*')].filter(isImage).length;

  return { texts, images };
};

/** The innermost element `element` only wraps: down through single children while no text of its own sits beside them. */
export const innermostOf = (element: Element) => {
  let at = element;
  for (let only = at.children[0]; at.children.length === 1 && only; only = at.children[0]) {
    if (at.textContent?.replace(only.textContent ?? '', '').trim()) break;
    at = only;
  }

  return at;
};

const isPicture = (image: Element) =>
  !/\.svg(?:[?#]|$)/iu.test(image.getAttribute('src') ?? '') && !image.closest('[aria-hidden="true"]');

/** Whether `element` wraps a single link or button with one label, or a link of plain texts only. */
export const isBareControl = (element: Element) => {
  const inner = innermostOf(element);
  if (!CONTROL_TAGS.has(inner.tagName)) return false;
  const { texts, images } = contentOf(inner);
  if (texts && [...inner.querySelectorAll('img')].some(isPicture)) return false;

  return texts <= 1 || (!images && [...inner.querySelectorAll('*')].every((child) => INLINE_TAGS.has(child.tagName)));
};

/** Whether `element` is too small for a Baustein of its own: one text or one image, a single link or button with one label, or a link of plain texts only. */
export const tooSmall = (element: Element) => {
  const { texts, images } = contentOf(element);

  return texts + images < 2 || (!images && texts < 2) || isBareControl(element);
};
