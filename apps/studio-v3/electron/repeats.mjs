import { JSDOM } from 'jsdom';

const STATE_CLASS = /^(?:is|has)-/u;
const NUMBERED_CLASS = /-\d+$/u;
const IMAGE_TAGS = new Set(['IMG', 'SVG']);

const classKeyOf = (element) => {
  const names = [...element.classList].filter((name) => !STATE_CLASS.test(name) && !name.includes('--'));
  const unnumbered = names.filter((name) => !NUMBERED_CLASS.test(name));

  return (unnumbered.length ? unnumbered : names).sort().join('.');
};

const INLINE_TAGS = new Set(['SPAN', 'STRONG', 'EM', 'B', 'I', 'SMALL', 'TIME', 'MARK', 'ABBR']);
const CONTROL_TAGS = new Set(['A', 'BUTTON']);

const isImage = (element) =>
  IMAGE_TAGS.has(element.tagName) ||
  (!element.children.length &&
    !element.textContent.trim() &&
    (element.closest('[aria-hidden="true"]') !== null || element.getAttribute('role') === 'img'));

const contentOf = (element) => {
  let texts = 0;
  const walker = element.ownerDocument.createTreeWalker(element, 4);
  while (walker.nextNode()) if (walker.currentNode.textContent.trim()) texts++;
  const images = [element, ...element.querySelectorAll('*')].filter(isImage).length;

  return { texts, images };
};

const innermostOf = (element) => {
  let at = element;
  while (at.children.length === 1 && !at.textContent.replace(at.children[0].textContent, '').trim())
    at = at.children[0];

  return at;
};

const isPicture = (image) =>
  !/\.svg(?:[?#]|$)/iu.test(image.getAttribute('src') ?? '') && !image.closest('[aria-hidden="true"]');

const isBareControl = (element) => {
  const inner = innermostOf(element);
  if (!CONTROL_TAGS.has(inner.tagName)) return false;
  const { texts, images } = contentOf(inner);
  if (texts && [...inner.querySelectorAll('img')].some(isPicture)) return false;

  return texts <= 1 || (!images && [...inner.querySelectorAll('*')].every((child) => INLINE_TAGS.has(child.tagName)));
};

/** Whether `element` is too small for a Baustein of its own: one text or one image, a single link or button with one label, or a link of plain texts only. */
export const tooSmall = (element) => {
  const { texts, images } = contentOf(element);

  return texts + images < 2 || (!images && texts < 2) || isBareControl(element);
};

const liftable = (element) => {
  const { texts, images } = contentOf(element);

  return (texts >= 2 || (images >= 1 && texts + images >= 2)) && !isBareControl(element);
};

const inControl = (element) => element.parentElement?.closest('a, button') != null;

const headOf = (element) => `${element.localName}.${classKeyOf(element)}`;

const isPureList = (element) => {
  const items = [...innermostOf(element).children];

  return items.length >= 2 && items.every((item) => headOf(item) === headOf(items[0]) && tooSmall(item));
};

const sizeOf = (element) => 1 + [...element.children].reduce((sum, child) => sum + sizeOf(child), 0);

const commonSizeOf = (a, b) => {
  if (headOf(a) !== headOf(b)) return 0;
  const left = [...a.children];
  const right = [...b.children];
  const table = Array.from({ length: left.length + 1 }, () => new Array(right.length + 1).fill(0));
  for (let i = left.length - 1; i >= 0; i--) {
    for (let j = right.length - 1; j >= 0; j--) {
      const shared = commonSizeOf(left[i], right[j]);
      table[i][j] = Math.max(table[i + 1][j], table[i][j + 1], shared ? shared + table[i + 1][j + 1] : 0);
    }
  }

  return 1 + table[0][0];
};

/** Whether two elements have the same build: the same tag and classes at the root, and children that align so the parts only one of them has stay a minority, as optional pieces of one component. With a shared root class the minority counts against the smaller of the two, without one against the larger. */
export const sameBuild = (a, b) => {
  const shared = commonSizeOf(a, b);
  const measure = classKeyOf(a) ? Math.min : Math.max;

  return shared > 1 && shared * 3 >= measure(sizeOf(a), sizeOf(b)) * 2;
};

const pathOf = (element, root) => {
  const path = [];
  for (let at = element; at !== root; at = at.parentElement) path.unshift([...at.parentElement.children].indexOf(at));

  return path;
};

/** The structures a free page repeats, each `{ id, places, html }`: elements with the same tag and class skeleton (state classes `is-*`/`has-*`, `--` modifiers and numbered classes such as `item-2` left out, runs of equal siblings counted once) that occur at least twice across the page's sections and hold more than one text or an image. A structure that holds two or more places of another one and nothing of its own, or only a run of too small items, is a list and not lifted; inside a lifted place nothing else is. Each place is `{ section, path }`, `path` the child indexes from its section; `html` is the first place's markup. */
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
  const merged = [];
  for (const places of byKey.values()) {
    const like = merged.find((group) => sameBuild(group[0].element, places[0].element));
    if (like) like.push(...places);
    else merged.push([...places]);
  }
  let groups = merged.filter(
    (places) =>
      places.length >= 2 &&
      places.some(({ element }) => liftable(element)) &&
      !places.some(({ element }) => inControl(element)) &&
      !places.every(({ element }) => isPureList(element)),
  );
  const innerOf = (group) =>
    groups.filter(
      (other) =>
        other !== group &&
        group.some(({ element }) => other.filter((place) => element.contains(place.element)).length >= 2),
    );
  const outsideInner = (element, inner) => {
    const copy = element.cloneNode(true);
    const places = new Set(inner.flat().map((place) => place.element));
    const strip = (from, to) => {
      for (const [index, child] of [...from.children].entries()) {
        if (places.has(child)) to.children[index].replaceWith(element.ownerDocument.createElement('i'));
        else strip(child, to.children[index]);
      }
    };
    strip(element, copy);

    return contentOf(copy);
  };
  const containers = new Map();
  groups = groups.filter((group) => {
    const inner = innerOf(group);
    if (!inner.length) return true;
    const own = group.every(({ element }) => {
      const { texts, images } = outsideInner(element, inner);

      return texts + images > 0;
    });
    if (own) containers.set(group, inner);

    return own;
  });
  const lifted = new Set(
    groups.filter((group) => !containers.has(group)).flatMap((group) => group.map(({ element }) => element)),
  );
  const containerOf = new Map(
    [...containers].flatMap(([group, inner]) => group.map(({ element }) => [element, inner])),
  );
  const outermost =
    (group) =>
    ({ element }) => {
      for (let at = element.parentElement; at; at = at.parentElement) {
        if (lifted.has(at) || (containerOf.has(at) && !containerOf.get(at).includes(group))) return false;
      }

      return true;
    };

  const kept = groups
    .map((group) => ({ group, places: group.filter(outermost(group)) }))
    .filter(({ places }) => places.length >= 2)
    .sort((a, b) => (a.places[0].element.compareDocumentPosition(b.places[0].element) & 4 ? -1 : 1));
  const idOf = new Map(kept.map(({ group }, index) => [group, `w${index + 1}`]));

  return kept.map(({ group, places }) => {
    const { startOffset, endOffset } = dom.nodeLocation(places[0].element);
    const holds = (containers.get(group) ?? []).map((inner) => idOf.get(inner)).filter(Boolean);

    return {
      id: idOf.get(group),
      places: places.map(({ element, section }) => ({
        section: section.getAttribute('data-section').trim(),
        path: pathOf(element, section),
      })),
      html: html.slice(startOffset, endOffset),
      ...(holds.length ? { holds } : {}),
    };
  });
}
