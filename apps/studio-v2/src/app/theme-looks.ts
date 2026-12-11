import { Renderer2 } from '@angular/core';
import { PartTheme } from './part-cases.types';
import { partThemeClasses } from './direction-themes';

const THEME_CLASS = /^et-(?:surface|color)--/u;
const HOST_ATTRIBUTE = '_nghost-';
const STILL = new CSSStyleSheet();
STILL.replaceSync(
  '[data-theme-look], [data-theme-look] *, [data-theme-look] *::before, [data-theme-look] *::after { transition: none !important; animation: none !important; }',
);

const hashOf = (text: string) => {
  let first = 0xdeadbeef;
  let second = 0x41c6ce57;

  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    first = Math.imul(first ^ code, 2654435761);
    second = Math.imul(second ^ code, 1597334677);
  }

  first = Math.imul(first ^ (first >>> 16), 2246822507) ^ Math.imul(second ^ (second >>> 13), 3266489909);
  second = Math.imul(second ^ (second >>> 16), 2246822507) ^ Math.imul(first ^ (first >>> 13), 3266489909);

  return (4294967296 * (2097151 & second) + (first >>> 0)).toString(36);
};

const styleTextOf = (style: CSSStyleDeclaration) => {
  const values: string[] = [];

  for (let index = 0; index < style.length; index++) {
    const name = style.item(index);

    if (!name.startsWith('--')) values.push(style.getPropertyValue(name));
  }

  return values.join('|');
};

const elementLookOf = (element: Element) => {
  const pseudos = (['::before', '::after'] as const).map((pseudo) => {
    const style = getComputedStyle(element, pseudo);

    return style.content === 'none' || style.content === 'normal' ? '' : styleTextOf(style);
  });

  return [styleTextOf(getComputedStyle(element)), ...pseudos].join('#');
};

/** The elements of the part's own components under `root`, without what a sub-part host draws. */
const elementsOf = (root: Element, ownIds: readonly string[] | null) => {
  const found: Element[] = [];
  const visit = (element: Element, inOwn: boolean) => {
    const host = ownIds && element.getAttributeNames().find((name) => name.startsWith(HOST_ATTRIBUTE));
    const isOwn = host ? ownIds.some((id) => host.endsWith(`-${id}`)) : inOwn;

    if (isOwn) found.push(element);
    for (const child of element.children) visit(child, isOwn);
  };

  visit(root, !ownIds);

  return found;
};

export type ThemeLookTarget = { root: HTMLElement; ownIds: readonly string[]; renderer: Renderer2 };

/**
 * One fingerprint per theme of how the part rendered at `root` looks in it: the computed styles of every element of
 * its own components (`ownIds`, the `ɵcmp.id` of each), sub-parts left out. Equal fingerprints look the same.
 */
export const themeLooksOf = ({ root, ownIds, renderer }: ThemeLookTarget, themes: readonly (PartTheme | null)[]) => {
  const own = elementsOf(root, ownIds);
  const elements = own.length ? own : elementsOf(root, null);
  const classes = [...root.classList].filter((name) => THEME_CLASS.test(name));
  const document = root.ownerDocument;
  const sheets = document.adoptedStyleSheets;
  const setThemeClasses = (names: string[]) => {
    for (const name of [...root.classList]) if (THEME_CLASS.test(name)) renderer.removeClass(root, name);
    for (const name of names) renderer.addClass(root, name);
  };

  document.adoptedStyleSheets = [...sheets, STILL];
  renderer.setAttribute(root, 'data-theme-look', '');

  try {
    return themes.map((theme) => {
      setThemeClasses(partThemeClasses(theme));

      return hashOf(elements.map(elementLookOf).join('\n'));
    });
  } finally {
    setThemeClasses(classes);
    renderer.removeAttribute(root, 'data-theme-look');
    document.adoptedStyleSheets = sheets;
  }
};
