/* eslint-disable ethlete/no-dom-query -- the page is the agent's own markup; no Angular query sees it */
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { FrameOutline, OutlineEntry } from '../app/page-outline';

type Prominence = readonly [size: number, weight: number];

type Found = {
  entry: OutlineEntry;
  /** Words or a picture of their own, a part one can act on or that is marked, or several entries that stand together. */
  kind: 'words' | 'picture' | 'thing' | 'group';
  prominence: Prominence;
  /** Where its name is written on the page. */
  source: Element;
  /** Whether it has a label or its section draws another one like it. */
  staysRow?: boolean;
};

const MAX_NAME = 60;
const MAX_ENTRIES = 1500;
const COMPONENT_ATTRIBUTE = /^studio-component-(.+)$/u;
const DECORATION = '[aria-hidden="true"]';
const HEADING = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
const NOT_SEEN = 1;
/** A picture without a description that is lower than this many font sizes is a sign beside words. */
const SIGN_HEIGHT = 2.5;
/** A bare number tells rows apart half as well as words do. */
const NUMBER_WORTH = 0.5;
/** Texts this close to the one that tells the rows apart best do it as well. */
const AS_GOOD = 0.9;

const cleaned = (text: string | null | undefined) => (text ?? '').replace(/\s+/gu, ' ').trim();

const isPunctuation = (text: string) => /^[\p{P}\s]+$/u.test(text);

const cut = (text: string) => (text.length > MAX_NAME ? `${text.slice(0, MAX_NAME - 1).trimEnd()}…` : text);

export const componentIdOf = (element: Element) => {
  for (const name of element.getAttributeNames()) {
    const id = COMPONENT_ATTRIBUTE.exec(name)?.[1];
    if (id) return id;
  }

  return null;
};

/** The component places in `section`, each with its number among those of the same component in page order. */
export const componentPlacesIn = (section: Element) => {
  const counts = new Map<string, number>();

  return [...section.querySelectorAll('*')].flatMap((element) => {
    const id = componentIdOf(element);
    if (!id) return [];
    const at = counts.get(id) ?? 0;
    counts.set(id, at + 1);

    return [{ element, id, at }];
  });
};

const isSdkHost = (element: Element) => element.hasAttribute('data-sdk');

/** Whether `element` is an SDK component, not a plain element with an SDK directive. */
export const isSdkPart = (element: Element) => isSdkHost(element) && !element.hasAttribute('data-sdk-directive');

const markOf = (element: Element) => componentIdOf(element) ?? element.getAttribute('data-sdk');

export const isDrawn = (element: Element) =>
  element.checkVisibility({ visibilityProperty: true }) || getComputedStyle(element).display === 'contents';

const isSeen = (element: Element) => {
  const { width, height } = element.getBoundingClientRect();

  return width > NOT_SEEN && height > NOT_SEEN;
};

const PICTURE_ATTRIBUTES = ['data-image', 'src', 'alt', 'aria-label'];

/** The words and pictures in `element`; empty when it has none. */
const contentOf = (element: Element) => {
  const pictures = [...element.querySelectorAll('img, [aria-label]')].flatMap((one) =>
    PICTURE_ATTRIBUTES.map((name) => one.getAttribute(name) ?? ''),
  );
  const content = [cleaned(element.textContent), ...pictures];

  return content.some(Boolean) ? content.join('|') : '';
};

/** What stands beside `element` and is repeated by it for the eye alone. */
const originalOf = (element: Element) => {
  if (element.getAttribute('aria-hidden') !== 'true') return undefined;
  const content = contentOf(element);
  if (!content) return undefined;

  return [...(element.parentElement?.children ?? [])].find(
    (other) =>
      other.getAttribute('aria-hidden') !== 'true' && contentOf(other) === content && isDrawn(other) && isSeen(other),
  );
};

const componentElementsOf = (element: Element) => [element, ...element.querySelectorAll('*')].filter(componentIdOf);

/** What an entry says of each component place in `section`; a place in a copy counts to the one it repeats. */
const usesIn = (section: Element) => {
  const uses = new Map(
    componentPlacesIn(section).map(({ element, id, at }) => [element, { component: id, places: [at] }]),
  );
  if (!uses.size) return uses;
  for (const copy of [...section.querySelectorAll(DECORATION)].reverse()) {
    const copies = componentElementsOf(copy);
    const original = copies.length ? originalOf(copy) : undefined;
    const originals = original ? componentElementsOf(original) : [];
    originals.forEach((element, index) => {
      const use = uses.get(element);
      const copied = copies[index] && uses.get(copies[index]);
      if (use && copied && use.component === copied.component) use.places.push(...copied.places);
    });
  }

  return uses;
};

const isInline = (element: Element) => getComputedStyle(element).display.startsWith('inline');

const canBeUsed = (element: Element) => (element as HTMLElement).tabIndex >= 0;

const isPicture = (element: Element) =>
  'currentSrc' in element ||
  element instanceof SVGSVGElement ||
  element instanceof HTMLCanvasElement ||
  getComputedStyle(element).backgroundImage.includes('url(');

const hasOwnWords = (element: Element) =>
  [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && cleaned(node.textContent));

/** The words of `element` and of what stands inline in it, as one reads them. */
const wordsOf = (element: Element): string =>
  cleaned(
    [...element.childNodes]
      .map((node) => {
        if (node.nodeType === Node.TEXT_NODE) return node.textContent;
        if (!(node instanceof Element)) return '';

        return isDrawn(node) && isInline(node) && !node.matches(DECORATION) ? wordsOf(node) : ' ';
      })
      .join(''),
  );

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** Several fields that have one name together. */
const FIELD_GROUPS = 'fieldset, [role="group"], [role="radiogroup"], [role="listbox"]';
const VALUELESS_INPUTS: readonly string[] = ['checkbox', 'radio', 'password'];

const isField = (element: Element): element is Field =>
  element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement;

const valueOf = (field: Field) => {
  if (field instanceof HTMLSelectElement)
    return cleaned([...field.selectedOptions].map(({ textContent }) => textContent).join(' '));

  return VALUELESS_INPUTS.includes(field.type) ? '' : cleaned(field.value);
};

const textBesideFields = (node: Node): string =>
  node instanceof Element && isField(node)
    ? ''
    : node.hasChildNodes()
      ? [...node.childNodes].map(textBesideFields).join('')
      : (node.textContent ?? '');

const legendOf = (element: Element) => (element.localName === 'fieldset' ? element.querySelector('legend') : null);

const elementById = (from: Element, id: string) => {
  const root = from.getRootNode();

  return root instanceof Document || root instanceof ShadowRoot ? root.getElementById(id) : null;
};

const describedBy = (element: Element) =>
  cleaned(
    (element.getAttribute('aria-labelledby') ?? '')
      .split(/\s+/u)
      .map((id) => (id ? (elementById(element, id)?.textContent ?? '') : ''))
      .join(' '),
  );

const labelOf = (element: Element) => {
  const { labels } = element as HTMLInputElement;

  return (
    cleaned(element.getAttribute('aria-label')) ||
    describedBy(element) ||
    cleaned(element.getAttribute('alt')) ||
    cleaned(labels?.[0] && textBesideFields(labels[0])) ||
    cleaned(legendOf(element)?.textContent) ||
    cleaned(element.getAttribute('placeholder')) ||
    (element.hasAttribute('data-image-state') ? '' : cleaned(element.getAttribute('title'))) ||
    (element instanceof SVGSVGElement ? cleaned(element.querySelector('title')?.textContent) : '')
  );
};

const prominenceOf = (element: Element): Prominence => {
  const { fontSize, fontWeight } = getComputedStyle(element);

  return [parseFloat(fontSize) || 0, parseFloat(fontWeight) || 0];
};

/** The elements that hold the name of a seen field or group of fields in `section`, and nothing else a row is for. */
const fieldLabelsIn = (section: Element) =>
  [...section.querySelectorAll(`input, select, textarea, ${FIELD_GROUPS}`)]
    .filter((element) => isDrawn(element) && isSeen(element))
    .flatMap((element) => [
      ...((element as HTMLInputElement).labels ?? []),
      legendOf(element),
      ...(element.getAttribute('aria-labelledby') ?? '')
        .split(/\s+/u)
        .map((id) => (id ? elementById(element, id) : null)),
    ])
    .filter((label) => label !== null);

const NONE: Prominence = [0, 0];

const isMoreProminent = (one: Prominence, other: Prominence) =>
  one[0] > other[0] || (one[0] === other[0] && one[1] > other[1]);

const hasLetters = (text: string) => /\p{L}/u.test(text);

/** The entry whose words stand out most among `found`, the first of equals; one with letters before a bare number. */
const loudestOf = (found: readonly Found[]) => {
  const named = found.filter(({ entry }) => entry.name);
  const said = named.filter(({ kind }) => kind !== 'picture');
  const lettered = said.filter(({ entry }) => hasLetters(entry.name));
  const [first, ...rest] = lettered.length ? lettered : said.length ? said : named;

  return (
    first && rest.reduce((loudest, one) => (isMoreProminent(one.prominence, loudest.prominence) ? one : loudest), first)
  );
};

let shapes = new WeakMap<Element, string>();

const shapeOf = (element: Element) => {
  const known = shapes.get(element);
  if (known !== undefined) return known;
  const look = `${element.localName} ${(element.getAttribute('class') ?? '').split(/\s+/u).sort().join(' ')}`;
  const shape = markOf(element) ?? look;
  shapes.set(element, shape);

  return shape;
};

const hasTwin = (element: Element, among: readonly Element[]) => {
  const shape = shapeOf(element);

  return among.some((other) => other !== element && shapeOf(other) === shape);
};

type Step = { shape: string; at: number };

/** The way from `row` down to `element`, by look and place among what looks the same. */
const wayTo = (element: Element, row: Element): Step[] => {
  const steps: Step[] = [];
  for (let one = element; one !== row && one.parentElement; one = one.parentElement) {
    const shape = shapeOf(one);
    const alike = [...one.parentElement.children].filter((other) => shapeOf(other) === shape);
    steps.unshift({ shape, at: alike.indexOf(one) });
  }

  return steps;
};

const followed = (row: Element, way: readonly Step[]) =>
  way.reduce<Element | undefined>(
    (from, { shape, at }) => from && [...from.children].filter((child) => shapeOf(child) === shape)[at],
    row,
  );

/** The equal rows `element` stands in one of, and that one; the nearest ones within `section`. */
const equalRowsAround = (element: Element, section: Element) => {
  for (let row = element; row !== section && row.parentElement; row = row.parentElement) {
    const shape = shapeOf(row);
    const rows = [...row.parentElement.children].filter((other) => shapeOf(other) === shape);
    if (rows.length > 1) return { row, rows };
  }

  return null;
};

/** How well the text at one place of a row tells `rows` apart, 1 when no two have the same. */
const worthOf = (rows: readonly Element[], way: readonly Step[]) => {
  const texts = rows.flatMap((row) => {
    const element = followed(row, way);

    return (element && isDrawn(element) && (cleaned(element.textContent) || labelOf(element))) || [];
  });

  return (new Set(texts).size / rows.length) * (texts.some(hasLetters) ? 1 : NUMBER_WORTH);
};

const childrenOf = (found: readonly Found[]) => (found.length ? { children: found.map(({ entry }) => entry) } : {});

type Holder = { child: Element; found: Found[] };

const loopOf = (element: Element) => (element.getAttribute('data-outline-loop') ?? '').split(':');

/** The loops of `section` in the order of the template, so a row's name of its loop outlives an edit of the text above. */
const loopsIn = (section: Element) =>
  [...new Set([...section.querySelectorAll('[data-outline-loop]')].map((element) => loopOf(element)[0] ?? ''))].sort(
    (first, second) => Number(first) - Number(second),
  );

const groupPictures = (holders: Holder[], loops: readonly string[]): Holder[] => {
  const iterations: { loop: string; at: number; holders: Holder[] }[] = [];
  for (const holder of holders) {
    const [loop = '', index] = loopOf(holder.child);
    const at = Number(index);
    const previous = iterations.at(-1);
    if (loop && previous?.loop === loop && previous.at === at) previous.holders.push(holder);
    else iterations.push({ loop, at, holders: [holder] });
  }
  const rows: Holder[] = [];
  let pictures: Found[] = [];
  let start: Element | undefined;
  let pictureLoop = '';
  const flush = () => {
    const [first] = pictures;
    if (start && first) {
      const found: Found = {
        entry: {
          name: '',
          group: 'pictures',
          loop: String(loops.indexOf(pictureLoop)),
          children: pictures.map(({ entry }) => entry),
        },
        kind: 'group',
        prominence: NONE,
        source: start,
      };
      rows.push({ child: start, found: pictures.length > 1 ? [found] : [first] });
    }
    pictures = [];
    start = undefined;
  };
  iterations.forEach(({ loop, at, holders }, index) => {
    const previous = iterations[index - 1];
    if (previous?.loop !== loop || previous.at >= at) flush();
    const found = holders.flatMap((holder) => holder.found);
    const [first, second] = found;
    if (loop && first?.kind === 'picture' && !second) {
      start ??= holders[0]?.child;
      pictureLoop = loop;
      pictures.push(first);
    } else {
      flush();
      rows.push(...holders);
    }
  });
  flush();

  return rows.filter(({ found }) => found.length);
};

/** `found` without a group around everything, and without a group that only says the name of what is around it or of a text in it again. */
const flattened = (
  found: readonly Found[],
  { groups, name }: { groups: ReadonlyMap<OutlineEntry, Found[]>; name: string },
): Found[] =>
  found.flatMap((one) => {
    const inner = one.kind === 'group' ? groups.get(one.entry) : undefined;
    const saysItself = !!inner?.some(({ entry, kind }) => kind === 'words' && entry.name === one.entry.name);

    return inner && (found.length === 1 || (name && one.entry.name === name) || (saysItself && !one.staysRow))
      ? inner
      : [one];
  });

export const decorativeImagesIn = (root: Element) => {
  const decorativeImages = new Set<string>();
  const nonDecorativeImages = new Set<string>();
  for (const image of [root, ...root.querySelectorAll('[data-image]')]) {
    const id = image.getAttribute('data-image');
    if (id) (image.closest(DECORATION) ? decorativeImages : nonDecorativeImages).add(id);
  }
  for (const id of nonDecorativeImages) decorativeImages.delete(id);

  return [...decorativeImages];
};

export const outlineElementAt = (root: Element, path: readonly number[]) =>
  path.reduce<Element | undefined>((element, index) => element?.children[index], root);

/** The selector from `top` that finds only `element` in what is drawn; `above` are the elements from it up to the one `top` names, without that one. */
export const selectorOf = (above: readonly Element[], top: string) => {
  const steps = above.map((element) => {
    const { localName, parentElement } = element;
    const alike = [...(parentElement?.children ?? [])].filter((beside) => beside.localName === localName);

    return alike.length > 1 ? `${localName}:nth-of-type(${alike.indexOf(element) + 1})` : localName;
  });

  return [...steps, top].reverse().join(' > ');
};

/** `element` and what it stands in while `isIn` holds, the innermost first. */
export const elementsUpFrom = (element: Element, isIn: (above: Element) => boolean) => {
  const above: Element[] = [];
  for (let one: Element | null = element; one && isIn(one); one = one.parentElement) above.push(one);

  return above;
};

export const pathFrom = (root: Element, element: Element): number[] => {
  const path: number[] = [];
  for (let child = element; child !== root && child.parentElement; child = child.parentElement) {
    path.push([...child.parentElement.children].indexOf(child));
  }

  return path.reverse();
};

const outlineIn = (
  section: Element,
  {
    name = '',
    alone = false,
    paths = false,
    only,
  }: { name?: string; alone?: boolean; paths?: boolean; only?: readonly Element[] } = {},
): OutlineEntry[] => {
  if (!isDrawn(section) || section.closest(DECORATION)) return [];
  shapes = new WeakMap();
  const groups = new Map<OutlineEntry, Found[]>();
  const loops = loopsIn(section);
  const worths = new Map<Element, Map<string, number>>();
  const fieldLabels = fieldLabelsIn(section);
  const uses = usesIn(section);
  const isSdkLeaf = (element: Element) => alone && element !== section && isSdkHost(element);
  let left = MAX_ENTRIES;

  /** Those of `found` in `element` whose words tell it from the equal rows beside it; all of them where there are none. */
  const tellingOf = (found: readonly Found[], element: Element): readonly Found[] => {
    const around = equalRowsAround(element, section);
    if (!around?.row.parentElement) return found;
    const { row, rows } = around;
    const known = worths.get(around.row.parentElement) ?? new Map<string, number>();
    worths.set(around.row.parentElement, known);
    const rated = found
      .filter(({ entry }) => entry.name)
      .map((one) => {
        const way = wayTo(one.source, row);
        const key = JSON.stringify([shapeOf(row), way]);
        const worth = known.get(key) ?? worthOf(rows, way);
        known.set(key, worth);

        return { one, worth };
      });
    const best = Math.max(...rated.map(({ worth }) => worth));

    return rated.filter(({ worth }) => worth >= best * AS_GOOD).map(({ one }) => one);
  };

  const readPicture = (element: Element): Found[] => {
    const name = cut(labelOf(element));
    const image = element.getAttribute('data-image');
    const { height } = element.getBoundingClientRect();
    if (!isSeen(element) || (!name && !image && height < SIGN_HEIGHT * prominenceOf(element)[0])) return [];

    return [
      { entry: { name, picture: true, ...(image && { image }) }, kind: 'picture', prominence: NONE, source: element },
    ];
  };

  const namesField = (element: Element) =>
    !componentIdOf(element) && !canBeUsed(element) && fieldLabels.some((label) => label.contains(element));

  const readField = (field: Field): Found[] => {
    const component = uses.get(field)?.component;
    const name = cut(labelOf(field) || valueOf(field));
    if (!isSeen(field) || (!name && !component && !canBeUsed(field))) return [];

    return [
      {
        entry: { name, ...uses.get(field) },
        kind: 'thing',
        prominence: prominenceOf(field),
        source: field,
      },
    ];
  };

  const readWords = (element: Element): Found[] => {
    const component = uses.get(element)?.component;
    const isThing = !!component || isSdkHost(element) || canBeUsed(element);
    if (!isThing && !isSeen(element)) return [];
    const inner = groupPictures(
      [...element.children].map((child) => ({
        child,
        found: isInline(child) ? read(child).filter(({ kind }) => kind === 'thing' || kind === 'picture') : read(child),
      })),
      loops,
    ).flatMap(({ found }) => found);
    if (namesField(element)) return inner;
    const words = wordsOf(element);
    const name = cut(isPunctuation(words) ? labelOf(element) : words);
    if (!name && !component) return inner;

    return [
      {
        entry: { name, ...uses.get(element), ...childrenOf(inner) },
        kind: isThing ? 'thing' : 'words',
        prominence: prominenceOf(element),
        source: element,
      },
    ];
  };

  const readHolder = (element: Element): Found[] => {
    const component = uses.get(element)?.component;
    const sdkLeaf = isSdkLeaf(element);
    const isNamedGroup = element.matches(FIELD_GROUPS) && !!(describedBy(element) || legendOf(element));
    const isThing = !!component || isNamedGroup || isSdkHost(element) || canBeUsed(element);
    const holders = readChildren(element);
    const found = holders.flatMap((holder) => holder.found);
    const children = holders.map(({ child }) => child);
    const [only] = found;
    const siblings = [...(element.parentElement?.children ?? [])];
    const hasEqualRow = hasTwin(element, siblings);
    if (!only) {
      if (isPicture(element))
        return isThing ? readPicture(element).map((one) => ({ ...one, kind: 'thing' })) : readPicture(element);
      if (!isThing || !isSeen(element) || namesField(element)) return [];
      const name = cut(labelOf(element) || cleaned(element.textContent));
      if (isPunctuation(name) && !component) return [];
      if (!name && !component && !canBeUsed(element)) return [];

      return [
        {
          entry: { name, ...uses.get(element) },
          kind: 'thing',
          prominence: prominenceOf(element),
          source: element,
        },
      ];
    }
    if (found.length === 1 && !isNamedGroup && !sdkLeaf) {
      if (!isThing) return found;
      if (!component)
        return [
          {
            ...only,
            kind: 'thing',
            entry: {
              ...only.entry,
              name: only.entry.name || cut(labelOf(element)),
              ...(paths && !alone && { path: undefined }),
            },
          },
        ];
    } else if (!isThing) {
      if (children.length > 1 && children.every((child) => hasTwin(child, children)) && !hasEqualRow) return found;
    }
    const label = cut(labelOf(element));
    const telling = label ? found : tellingOf(found, element);
    const single = holders
      .filter(({ child }) => !hasTwin(child, children))
      .flatMap((holder) => holder.found)
      .filter((one) => telling.includes(one));
    const title = loudestOf(single.filter(({ kind, source }) => kind === 'words' && source.matches(HEADING)));
    const loudest =
      title ?? loudestOf(single.filter(({ kind }) => kind === 'words')) ?? loudestOf(single) ?? loudestOf(telling);
    const name = label || loudest?.entry.name || '';
    const inner = flattened(found, { groups, name });
    const isGroup = !label && !title && !component && !sdkLeaf && !(hasEqualRow && loudest?.kind === 'words');
    const entry: OutlineEntry = {
      name,
      ...uses.get(element),
      ...childrenOf(inner),
      ...(isGroup && { group: 'entries' }),
    };
    if (!isThing) groups.set(entry, inner);

    return [
      {
        entry,
        kind: isThing ? 'thing' : 'group',
        prominence: loudest?.prominence ?? NONE,
        source: (!label && loudest?.source) || element,
        staysRow: !!label || hasTwin(element, [...section.querySelectorAll(element.localName)]),
      },
    ];
  };

  const read = (element: Element): Found[] => {
    if (left <= 0 || element.hasAttribute('data-placeholder-label') || element.matches(DECORATION) || !isDrawn(element))
      return [];
    const svg = element instanceof SVGElement;
    const found = svg
      ? readPicture(element)
      : isField(element)
        ? readField(element)
        : hasOwnWords(element)
          ? readWords(element)
          : readHolder(element);
    if (!svg) left -= found.length;
    const set = element.getAttribute('data-set');
    if (set) for (const { entry } of found) entry.set ??= set;
    if (!alone && !paths) return found;

    return found.map((one) => {
      const { entry } = one;
      if (entry.group === 'pictures') return one;
      if (entry.path && !(element === section && canBeUsed(element))) return one;
      const path = pathFrom(section, element);
      const use = uses.get(element);
      if (use || !isSdkLeaf(element)) return { ...one, entry: { ...entry, ...use, path } };

      const { children, ...leaf } = entry;

      return { ...one, entry: { ...leaf, path } };
    });
  };

  const readChildren = (element: Element) =>
    groupPictures(
      [...element.children].map((child) => ({ child, found: read(child) })),
      loops,
    );

  if (
    alone &&
    (isField(section) ||
      canBeUsed(section) ||
      section instanceof SVGElement ||
      (!section.children.length && isPicture(section)))
  )
    return read(section).map(({ entry }) => entry);

  if (only) {
    const inside = only.flatMap(read);
    const [first, ...others] = inside;
    if (!first) return [];
    const loudest = others.length ? loudestOf(inside) : first;
    const { group, ...entry } = others.length
      ? { name: loudest?.entry.name ?? '', group: undefined, ...childrenOf(flattened(inside, { groups, name: '' })) }
      : first.entry;

    const isName = ({ name, children, component, image }: OutlineEntry) =>
      name === entry.name && !children && !component && !image;
    const children = entry.children?.filter((child) => !isName(child));

    return [{ ...entry, children: children?.length ? children : undefined, ...(group === 'pictures' && { group }) }];
  }

  const own = hasOwnWords(section) ? [{ name: cut(wordsOf(section)), ...(alone && { path: [] }) }] : [];
  let found = readChildren(section).flatMap(({ found }) => found);
  for (let before: Found[] = []; before.length !== found.length;) {
    before = found;
    found = flattened(found, { groups, name });
  }

  return [...own, ...found.map(({ entry }) => entry)];
};

export const outlineOf = (section: Element, name = '') => outlineIn(section, { name });

/** `outlineOf` with the path of each element, for the canvas only. */
export const inspectOutlineOf = (section: Element, name = '') => outlineIn(section, { name, paths: true });

/** One entry, with paths from their parent, for `elements` that stand beside each other; none when they show nothing. */
export const inspectThingOf = ([first, ...others]: readonly Element[]) =>
  first?.parentElement ? outlineIn(first.parentElement, { paths: true, only: [first, ...others] }) : [];

export const componentFrameOutlineOf = (
  element: Element | null,
  { file, device, id }: { file: string; device: FrameOutline['device']; id: string },
): FrameOutline => ({
  file,
  device,
  sections: {},
  component: { id, entries: element ? outlineIn(element, { alone: true }) : [] },
});
