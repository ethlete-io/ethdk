import { JSDOM } from 'jsdom';

const STATE_CLASS = /^(?:is|has)-/u;
const IMAGE_TAGS = new Set(['IMG', 'SVG']);

const classKeyOf = (element) =>
  [...element.classList]
    .filter((name) => !STATE_CLASS.test(name) && !name.includes('--'))
    .sort()
    .join('.');

const contentOf = (element) => {
  let texts = 0;
  const walker = element.ownerDocument.createTreeWalker(element, 4);
  while (walker.nextNode()) if (walker.currentNode.textContent.trim()) texts++;
  const images = [...element.querySelectorAll('img, svg')].length + (IMAGE_TAGS.has(element.tagName) ? 1 : 0);

  return { texts, images };
};

const liftable = (element) => {
  const { texts, images } = contentOf(element);

  return texts >= 2 || (images >= 1 && texts + images >= 2);
};

const pathOf = (element, root) => {
  const path = [];
  for (let at = element; at !== root; at = at.parentElement) path.unshift([...at.parentElement.children].indexOf(at));

  return path;
};

/** The structures a free page repeats, each `{ id, places, html }`: elements with the same tag and class skeleton (state classes `is-*`/`has-*` and `--` modifiers left out, runs of equal siblings counted once) that occur at least twice across the page's sections and hold more than one text or an image. A structure that holds two or more places of another one is a list and not lifted; inside a lifted place nothing else is. Each place is `{ section, path }`, `path` the child indexes from its section; `html` is the first place's markup. */
export function repeatGroupsOf(html) {
  const dom = new JSDOM(html, { includeNodeLocations: true });
  const { document } = dom.window;
  const sections = [...document.querySelectorAll('[data-section]')].filter(
    (element) => !element.parentElement?.closest('[data-section]'),
  );
  const skeletons = new Map();
  const skeletonOf = (element) => {
    if (skeletons.has(element)) return skeletons.get(element);
    const children = [];
    for (const child of element.children) {
      const key = skeletonOf(child);
      if (children.at(-1) === key || children.at(-1) === `${key}+`) children[children.length - 1] = `${key}+`;
      else children.push(key);
    }
    const classes = classKeyOf(element);
    const key = `${element.localName}${classes ? `.${classes}` : ''}${children.length ? `[${children.join(',')}]` : ''}`;
    skeletons.set(element, key);

    return key;
  };
  const byKey = new Map();
  for (const section of sections) {
    for (const element of section.querySelectorAll('*')) {
      if (!dom.nodeLocation(element)) continue;
      const key = skeletonOf(element);
      byKey.set(key, [...(byKey.get(key) ?? []), { element, section }]);
    }
  }
  let groups = [...byKey.values()].filter(
    (places) => places.length >= 2 && places.every(({ element }) => liftable(element)),
  );
  const lists = new Set(
    groups.filter((group) =>
      groups.some(
        (other) =>
          other !== group &&
          group.some(({ element }) => other.filter((place) => element.contains(place.element)).length >= 2),
      ),
    ),
  );
  groups = groups.filter((group) => !lists.has(group));
  const lifted = new Set(groups.flat().map(({ element }) => element));
  const outermost = ({ element }) => {
    for (let at = element.parentElement; at; at = at.parentElement) if (lifted.has(at)) return false;

    return true;
  };

  return groups
    .map((group) => group.filter(outermost))
    .filter((group) => group.length >= 2)
    .sort((a, b) => (a[0].element.compareDocumentPosition(b[0].element) & 4 ? -1 : 1))
    .map((group, index) => {
      const { startOffset, endOffset } = dom.nodeLocation(group[0].element);

      return {
        id: `w${index + 1}`,
        places: group.map(({ element, section }) => ({
          section: section.getAttribute('data-section').trim(),
          path: pathOf(element, section),
        })),
        html: html.slice(startOffset, endOffset),
      };
    });
}
