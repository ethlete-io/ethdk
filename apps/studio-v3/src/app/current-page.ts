/* eslint-disable ethlete/no-dom-query -- a page's links are placed by the agent's own markup; no Angular query sees them */

type LinkWriter = Pick<
  import('@ethlete/core').AngularRenderer,
  'addClass' | 'removeClass' | 'setAttribute' | 'removeAttribute'
>;

const CURRENT_CLASS = /(?<![\w-])(?:is-|ist-)?(?:active|current|aktiv|selected)(?![\w-])/iu;
const PAGE_LINKS = 'a, button, [role="link"]';

const currentClassOf = (elements: readonly Element[]) =>
  elements.flatMap((element) => [...element.classList]).find((className) => CURRENT_CLASS.test(className));

const isMarked = (element: Element) =>
  currentClassOf([element]) !== undefined || element.getAttribute('aria-current') === 'page';

const markIn = (
  links: readonly HTMLElement[],
  { isCurrent, renderer }: { isCurrent: (link: Element) => boolean; renderer: LinkWriter },
) => {
  const marker = currentClassOf(links);
  const matches = links.filter(isCurrent);
  const current = matches.find(isMarked) ?? matches[0];
  // Only real changes are written: an observer of these attributes calls this again after each write.
  const unmark = (link: HTMLElement) => {
    if (marker && link.classList.contains(marker)) renderer.removeClass(link, marker);
    if (link.hasAttribute('aria-current')) renderer.removeAttribute(link, 'aria-current');
    if (link.hasAttribute('class') && !link.className.trim()) renderer.removeAttribute(link, 'class');
  };
  for (const link of links) if (link !== current) unmark(link);
  if (!current) return;
  if (marker && !current.classList.contains(marker)) renderer.addClass(current, marker);
  if (current.getAttribute('aria-current') !== 'page') renderer.setAttribute(current, 'aria-current', 'page');
};

/** Marks the link of page `pageId` in every navigation under `root` (the "current" class the page uses and `aria-current`). Links carry `data-page="<page folder>"`; without any, the nav link whose text is `name` is marked. */
export const markCurrentPage = (
  root: ParentNode,
  { pageId, name, renderer }: { pageId: string; name: string; renderer: LinkWriter },
) => {
  const links = [...root.querySelectorAll<HTMLElement>('[data-page]')];
  if (links.length) {
    const groups = new Map<Element | null, HTMLElement[]>();
    for (const link of links) {
      const group = link.closest('nav') ?? link.closest('[data-section]');
      groups.set(group, [...(groups.get(group) ?? []), link]);
    }
    const hasNav = [...groups.keys()].some((group) => group?.localName === 'nav');
    for (const [group, grouped] of groups) {
      if (hasNav && group?.localName !== 'nav' && !grouped.some(isMarked)) continue;
      markIn(grouped, { isCurrent: (link) => link.getAttribute('data-page') === pageId, renderer });
    }

    return;
  }
  const wanted = name.trim().toLowerCase();
  const matches = (link: Element) => link.textContent.trim().toLowerCase() === wanted;
  for (const nav of root.querySelectorAll('nav')) {
    const navLinks = [...nav.querySelectorAll<HTMLElement>(PAGE_LINKS)];
    if (navLinks.some((link) => currentClassOf([link])) && navLinks.some(matches))
      markIn(navLinks, { isCurrent: matches, renderer });
  }
};

/** The page a file of a product belongs to: `start` for `…/pages/start/page.component.ts`, else null. */
export const pageIdOfPath = (file: string) => /.*\/pages\/([a-z0-9-]+)\//u.exec(file)?.[1] ?? null;
