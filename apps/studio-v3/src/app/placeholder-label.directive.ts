/* eslint-disable ethlete/no-dom-query -- the tag is placed by measuring the section's rendered text boxes; no Angular query sees another section's text */
import { DOCUMENT } from '@angular/common';
import { afterRenderEffect, Directive, ElementRef, inject, input } from '@angular/core';
import { injectRenderer } from '@ethlete/core';

const LABEL_CLASSES =
  'absolute z-10 w-max max-w-[calc(100%-1.6rem)] truncate rounded-sm bg-black/55 px-1.5 py-0.5 font-sans text-xs leading-tight text-white';

const SLOTS = [
  ['top-2', 'right-2'],
  ['bottom-2', 'right-2'],
  ['top-1/2', 'left-1/2', '-translate-x-1/2', '-translate-y-1/2'],
  ['top-2', 'left-2'],
  ['bottom-2', 'left-2'],
] as const;

const overlapAreaOf = (a: DOMRect, b: DOMRect) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/**
 * Draws a placeholder image's label as a small readable tag inside the image's box, in the first corner
 * (or the centre) where it lies under no other text of the section.
 */
@Directive({ selector: 'et-picture[etPlaceholderLabel]' })
export class PlaceholderLabelDirective {
  private hostRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private renderer = injectRenderer();
  private document = inject(DOCUMENT);
  public label = input<string | null>(null, { alias: 'etPlaceholderLabel' });
  private host = this.hostRef.nativeElement;

  constructor() {
    afterRenderEffect((onCleanup) => {
      const text = this.label();
      const box = this.host.querySelector<HTMLElement>('.et-picture-picture');
      if (!text || !box) return;

      const tag = this.renderer.createElement('span') as HTMLElement;
      this.renderer.setAttribute(tag, 'data-placeholder-label', '');
      this.renderer.setAttribute(tag, 'aria-hidden', 'true');
      this.renderer.setTextContent(tag, text);
      this.renderer.addClass(tag, ...LABEL_CLASSES.split(' '));
      this.renderer.appendChild(box, tag);

      const place = () => {
        const scope = this.host.closest('[data-frame-id]') ?? this.host.getRootNode();
        const others = [...(scope as ParentNode).querySelectorAll<HTMLElement>('*')]
          .filter(
            (other) =>
              other.children.length === 0 &&
              (other.textContent ?? '').trim() !== '' &&
              !other.closest('et-picture') &&
              !other.closest('script, style'),
          )
          .map((other) => other.getBoundingClientRect())
          .filter((rect) => rect.width > 0 && rect.height > 0);
        const setSlot = (slot: readonly string[]) => {
          for (const other of SLOTS) this.renderer.removeClass(tag, ...other);
          this.renderer.addClass(tag, ...slot);
        };
        let best: { slot: readonly string[]; area: number } | null = null;
        for (const slot of SLOTS) {
          setSlot(slot);
          const tagRect = tag.getBoundingClientRect();
          const area = others.reduce((sum, rect) => sum + overlapAreaOf(tagRect, rect), 0);
          if (!best || area < best.area) best = { slot, area };
          if (area === 0) break;
        }
        setSlot(best?.slot ?? SLOTS[0]);
      };

      place();
      // eslint-disable-next-line ethlete/no-native-observers -- one observer covers the picture and its frame; signalElementDimensions watches a single element
      const observer = new ResizeObserver(place);
      observer.observe(this.host);
      const frame = this.host.closest('[data-frame-id]');
      if (frame) observer.observe(frame);
      void this.document.fonts.ready.then(place);

      onCleanup(() => {
        observer.disconnect();
        tag.remove();
      });
    });
  }
}
