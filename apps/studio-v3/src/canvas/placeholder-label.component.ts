/* eslint-disable ethlete/no-dom-query -- the tag is placed by measuring the section's rendered text boxes; no Angular query sees another section's text */
import { DOCUMENT } from '@angular/common';
import { afterRenderEffect, Component, ElementRef, inject, input, ViewEncapsulation } from '@angular/core';
import { injectRenderer } from '@ethlete/core';
import { NOT_KEPT } from './kept-page';

const SLOTS = ['top-right', 'bottom-right', 'center', 'top-left', 'bottom-left'] as const;
const MIN_WIDTH = 48;
const MIN_HEIGHT = 24;

const overlapAreaOf = (a: DOMRect, b: DOMRect) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/**
 * The readable tag inside a missing picture's area, in the first corner (or the centre) where it lies under no other
 * text of the section. An area too small for it shows none.
 */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- an own element name, so no `span` rule of a page reaches it
  selector: 'studio-media-label',
  template: '{{ text() }}',
  encapsulation: ViewEncapsulation.None,
  host: { 'data-placeholder-label': '', 'aria-hidden': 'true' },
})
export class PlaceholderLabelComponent {
  private hostRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private renderer = injectRenderer();
  private document = inject(DOCUMENT);
  public text = input.required<string>();
  private tag = this.hostRef.nativeElement;

  constructor() {
    afterRenderEffect((onCleanup) => {
      this.text();
      const host = this.tag.parentElement;
      if (!host) return;

      const place = () => {
        if (host.offsetWidth < MIN_WIDTH || host.offsetHeight < MIN_HEIGHT) {
          this.renderer.setAttribute(this.tag, 'hidden', '');

          return;
        }
        this.renderer.removeAttribute(this.tag, 'hidden');
        const scope = host.closest('[data-frame-id]') ?? host.getRootNode();
        const others = [...(scope as ParentNode).querySelectorAll<HTMLElement>(`*${NOT_KEPT}`)]
          .filter(
            (other) =>
              other.children.length === 0 &&
              (other.textContent ?? '').trim() !== '' &&
              !other.closest('studio-media, script, style'),
          )
          .map((other) => other.getBoundingClientRect())
          .filter((rect) => rect.width > 0 && rect.height > 0);
        let best: { slot: string; area: number } | null = null;
        for (const slot of SLOTS) {
          this.renderer.setAttribute(this.tag, 'data-slot', slot);
          const tagRect = this.tag.getBoundingClientRect();
          const area = others.reduce((sum, rect) => sum + overlapAreaOf(tagRect, rect), 0);
          if (!best || area < best.area) best = { slot, area };
          if (area === 0) break;
        }
        this.renderer.setAttribute(this.tag, 'data-slot', best?.slot ?? SLOTS[0]);
      };

      place();
      // eslint-disable-next-line ethlete/no-native-observers -- one observer covers the picture and its frame; signalElementDimensions watches a single element
      const observer = new ResizeObserver(place);
      observer.observe(host);
      const frame = host.closest('[data-frame-id]');
      if (frame) observer.observe(frame);
      void this.document.fonts.ready.then(place);

      onCleanup(() => observer.disconnect());
    });
  }
}
