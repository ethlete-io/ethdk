import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { CONTENT_MARK, declaredClassesOf } from '../design-own-classes.mts';
import { ownFilesOf, START_PAGE_ID } from './page.mjs';
import { renderedOf } from './rendered-markup.mjs';
import { compoundsOf, ROOT_SUBJECT, splitCssOf } from './split-css.mjs';

const CLASS_BINDINGS = ['[class]', '[classname]', '[ngclass]'];

export { CONTENT_MARK };

const IN_CONTENT = `:where([${CONTENT_MARK}], [${CONTENT_MARK}] *)`;
const PSEUDO_ELEMENT = /::|:(?:before|after|first-line|first-letter)(?![\w-])/iu;
const HOST_SUBJECT = /^:host(?:\([^()]*\))?/iu;

const withSelectorsOf = (css, change) => {
  const root = postcss.parse(css);
  root.walkRules((rule) => {
    if (!/keyframes$/iu.test(rule.parent.name ?? '')) rule.selectors = rule.selectors.map(change);
  });

  return root.toString().trim();
};

const withOnSubject = (selector, text) => {
  const last = compoundsOf(selector).at(-1).text;
  const pseudo = last.search(PSEUDO_ELEMENT);
  const at = selector.length - (pseudo < 0 ? 0 : last.length - pseudo);

  return `${selector.slice(0, at)}${text}${selector.slice(at)}`;
};

const isRoot = (selector) => [ROOT_SUBJECT, HOST_SUBJECT].some((root) => root.test(compoundsOf(selector).at(-1).text));

/** The start page's `css` without its reach into the marked content of a further page. */
export const frameOnlyCssOf = (css) =>
  withSelectorsOf(css, (selector) => (isRoot(selector) ? selector : withOnSubject(selector, `:not(${IN_CONTENT})`)));

/** The `css` of a further page's content without its reach into the frame; what it says of the page itself counts for the marked content. */
export const contentOnlyCssOf = (css) =>
  withSelectorsOf(css, (selector) =>
    isRoot(selector)
      ? compoundsOf(selector)
          .at(-1)
          .text.replace(ROOT_SUBJECT, `:where([${CONTENT_MARK}])`)
          .replace(HOST_SUBJECT, `:where([${CONTENT_MARK}])`)
      : withOnSubject(selector, IN_CONTENT),
  );

const textOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

const canMatch = (element, compound) => {
  const isAnyClass = CLASS_BINDINGS.some((name) => element.hasAttribute(name));
  try {
    return element.matches(isAnyClass ? compound.replace(/\.(?:\\.|[\w-])+/gu, '') || '*' : compound);
  } catch {
    return false;
  }
};

/**
 * The page's `css` once the plain section `section` of `html` is the Baustein with the attribute `mark`: a rule that
 * only the section or its old markup matched is gone, one that other markup of `html` or of the pages `others` matches
 * leaves the section out. What places the section stays. A class of its tag that no rule names any more stays declared where `isUtility` holds.
 */
export function replacedCssOf({ css, html, section, mark, others = [], isUtility = () => true }) {
  const document = renderedOf([html, ...others].join('\n'));
  const host = document.querySelector(`[data-section="${section}"]`);
  if (!host) return css;
  const sheets = splitCssOf(css, {
    document,
    ownerOf: (element) => (element !== host && host.contains(element) ? section : null),
    hostOf: (element) => (element === host ? section : null),
    canMatch,
    hostMark: `[${mark}]`,
  });
  if (!sheets.has(section)) return css;
  const kept = sheets.get(null);
  const known = declaredClassesOf(css);
  const left = declaredClassesOf(kept);
  // Tailwind stays off an element only while the page's sheet declares the class (`withoutOwnClasses`).
  const undeclared = [...host.classList].filter((name) => known.has(name) && !left.has(name) && isUtility(name));
  const names = undeclared.map((name) => `.${name.replace(/[^\w-]/gu, '\\$&')}`);

  return `${[kept, names.length ? `:where(${names.join(', ')}) {}` : ''].filter(Boolean).join('\n')}\n`;
}

/** The own css file of the split page `pageId` as `{ path, css, next }`, `next` for its plain section `section` as the Baustein with the attribute `mark`. A further page draws in the start page's css, so its content counts there. */
export function replacedPageCssOf(folder, { pageId, html, section, mark, isUtility }) {
  const path = ownFilesOf(pageId).css;
  const css = textOf(join(folder, path));
  const others =
    pageId === START_PAGE_ID
      ? readdirSync(join(folder, 'pages'))
          .filter((id) => id !== START_PAGE_ID)
          .map((id) => textOf(join(folder, ownFilesOf(id).html)))
      : [];

  return { path, css, next: css && replacedCssOf({ css, html, section, mark, others, isUtility }) };
}
