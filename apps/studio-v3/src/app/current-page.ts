/* eslint-disable ethlete/no-dom-query -- a page's links are placed by the agent's own markup; no Angular query sees them */

type LinkWriter = Pick<
  import('@ethlete/core').AngularRenderer,
  'addClass' | 'removeClass' | 'setAttribute' | 'removeAttribute'
>;

/**
 * Marks every `data-page="<page folder>"` link under `root` that points at `pageId`: `aria-current` and the class its
 * `data-current` names. Every other such link loses both; one to a place on that page keeps what it has.
 */
export const markCurrentPage = (root: ParentNode, { pageId, renderer }: { pageId: string; renderer: LinkWriter }) => {
  // Only real changes are written: an observer of these attributes calls this again after each write.
  for (const link of root.querySelectorAll<HTMLElement>('[data-page]')) {
    const place = link.getAttribute('href')?.split('#')[1];
    const isPlaceHere = Boolean(place) && place !== pageId && link.getAttribute('data-page') === pageId;
    if (isPlaceHere) continue;
    const marker = link.getAttribute('data-current');
    if (link.getAttribute('data-page') === pageId) {
      if (marker && !link.classList.contains(marker)) renderer.addClass(link, marker);
      if (link.getAttribute('aria-current') !== 'page') renderer.setAttribute(link, 'aria-current', 'page');
    } else {
      if (marker && link.classList.contains(marker)) renderer.removeClass(link, marker);
      if (link.hasAttribute('aria-current')) renderer.removeAttribute(link, 'aria-current');
      if (link.hasAttribute('class') && !link.className.trim()) renderer.removeAttribute(link, 'class');
    }
  }
};

/** The page a file of a product belongs to: `start` for `…/pages/start/page.component.ts`, else null. */
export const pageIdOfPath = (file: string) => /.*\/pages\/([a-z0-9-]+)\//u.exec(file)?.[1] ?? null;

/** The page a frame shows: `pageId` when its file lies in the folder of another page. */
export const shownPageIdOf = (component: { file: string; pageId?: string } | null | undefined) =>
  component?.pageId ?? pageIdOfPath(component?.file ?? '') ?? 'start';
