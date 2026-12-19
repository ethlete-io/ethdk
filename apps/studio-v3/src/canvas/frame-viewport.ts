import { DOCUMENT } from '@angular/common';
import { DestroyRef, Directive, ElementRef, inject, Injector, StaticProvider } from '@angular/core';
import { provideBreakpointObserver } from '@ethlete/core';
import { observeBorderBoxes } from '../app/canvas-layout';

type WidthBound = { min: number } | { max: number };

const EM_PX = 16;

const boundsOf = (query: string): WidthBound[] | null => {
  const bounds = query.split(/\s+and\s+/u).map((part) => {
    const match = /^\((min|max)-width:\s*(\d*\.?\d+)(px|em|rem)\)$/u.exec(part.trim());
    if (!match) return null;
    const px = Number(match[2]) * (match[3] === 'px' ? 1 : EM_PX);

    return match[1] === 'min' ? { min: px } : { max: px };
  });

  return bounds.every((bound) => bound !== null) ? bounds : null;
};

const matchesWidth = (bounds: readonly WidthBound[], width: number) =>
  bounds.every((bound) => ('min' in bound ? width >= bound.min : width <= bound.max));

/** A `matchMedia` that answers min/max-width queries from one element's inner width and passes every other query to the window. */
export const frameMatchMediaOf = (element: HTMLElement, win: Window) => {
  const lists = new Set<{ bounds: WidthBound[]; list: MediaQueryList; matches: boolean }>();
  const disconnect = observeBorderBoxes([element], () => {
    for (const entry of lists) {
      const matches = matchesWidth(entry.bounds, element.clientWidth);
      if (matches === entry.matches) continue;
      entry.matches = matches;
      entry.list.dispatchEvent(Object.assign(new Event('change'), { matches, media: entry.list.media }));
    }
  });

  const matchMedia = (query: string): MediaQueryList => {
    const bounds = boundsOf(query);
    // eslint-disable-next-line ethlete/prefer-match-media -- this is the matchMedia the SDK breakpoint observer calls; a query that is not about width stays the window's
    if (!bounds) return win.matchMedia(query);
    const list = new EventTarget() as MediaQueryList;
    const entry = { bounds, matches: matchesWidth(bounds, element.clientWidth), list };
    Object.defineProperties(list, {
      media: { value: query },
      matches: { get: () => entry.matches },
      onchange: { value: null, writable: true },
    });
    lists.add(entry);

    return list;
  };

  return { matchMedia, disconnect };
};

const frameBreakpointObserverProviders = (): StaticProvider[] =>
  provideBreakpointObserver().flatMap((provider) =>
    'provide' in provider
      ? [
          {
            provide: provider.provide,
            useFactory: () => {
              const parent = inject(Injector);
              const document = inject(DOCUMENT);
              const host = inject<ElementRef<HTMLElement>>(ElementRef);
              const win = document.defaultView;
              if (!win) return parent.get(provider.provide, null, { skipSelf: true });
              const frame = frameMatchMediaOf(host.nativeElement, win);
              const injector = Injector.create({
                providers: [
                  provider,
                  { provide: DOCUMENT, useValue: { defaultView: { matchMedia: frame.matchMedia } } },
                ],
                parent,
              });
              inject(DestroyRef).onDestroy(() => {
                injector.destroy();
                frame.disconnect();
              });

              return injector.get(provider.provide);
            },
          },
        ]
      : [],
  );

/** Gives a canvas frame its own SDK breakpoint observer: width breakpoints answer from the frame's inner width, the frame being the page's viewport. */
@Directive({
  selector: '[etFrameViewport]',
  providers: [frameBreakpointObserverProviders()],
})
export class FrameViewportDirective {}
