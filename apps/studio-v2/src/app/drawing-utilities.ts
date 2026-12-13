/// <reference types="vite/client" />
import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';
import { fromEvent, take, tap } from 'rxjs';

const DRAWING_UTILITIES_EVENT = 'studio:drawing-utilities';
const LINK = 'link[data-drawing-utilities]';

/** Swaps the drawing utilities stylesheet the server links in the app shell for each newer build it announces. */
export const swapDrawingUtilitiesOnChange = () => {
  const document = inject(DOCUMENT);
  // eslint-disable-next-line ethlete/no-dom-query -- the link comes from the server's index.html; Angular has no handle on it.
  const linksOf = () => [...document.querySelectorAll<HTMLLinkElement>(LINK)];

  import.meta.hot?.on(DRAWING_UTILITIES_EVENT, ({ href }: { href: string }) => {
    const current = linksOf().at(-1);

    if (!current) return;

    const next = current.cloneNode() as HTMLLinkElement;

    next.href = href;
    fromEvent(next, 'load')
      .pipe(
        take(1),
        tap(() => linksOf().forEach((link) => link !== next && link.remove())),
      )
      .subscribe();
    current.after(next);
  });
};
