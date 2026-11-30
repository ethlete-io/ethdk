import { Component, DestroyRef, effect, inject, untracked, ViewEncapsulation } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { injectRenderer } from '@ethlete/core';
import { EMPTY, fromEvent, switchMap, tap } from 'rxjs';
import { ScrollableDirective } from './scrollable.directive';

const MASK_HOLE_PROPERTIES = {
  image: '--_et-scrollable-mask-hole-image',
  size: '--_et-scrollable-mask-hole-size',
  position: '--_et-scrollable-mask-hole-position',
} as const;

@Component({
  selector: 'et-scrollable-masks, [et-scrollable-masks]',
  template: `
    <div class="et-scrollable-mask et-scrollable-mask--start"></div>
    <div class="et-scrollable-mask et-scrollable-mask--end"></div>
  `,
  styleUrl: './scrollable-masks.component.css',
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'et-scrollable-masks',
  },
})
export class ScrollableMasksComponent {
  private scrollable = inject(ScrollableDirective);
  private renderer = injectRenderer();

  constructor() {
    this.scrollable.masksDirective.set(this);
    inject(DestroyRef).onDestroy(() => this.scrollable.masksDirective.set(null));

    effect(() => {
      if (this.scrollable.canScroll()) {
        this.scrollable.activateChildIntersections();
      }
    });

    effect(() => {
      this.scrollable.scrollableDimensions();

      for (const hole of this.scrollable.maskHoles()) {
        hole.dimensions();
      }

      untracked(() => this.writeMaskHoles());
    });

    toObservable(this.scrollable.scrollContainerRef)
      .pipe(
        // eslint-disable-next-line ethlete/prefer-scroll-state
        switchMap((ref) => (ref ? fromEvent(ref.nativeElement, 'scroll', { passive: true }) : EMPTY)),
        tap(() => this.writeMaskHoles()),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  private writeMaskHoles() {
    const container = this.scrollable.scrollContainerRef()?.nativeElement;

    if (!container) return;

    const holes = this.scrollable.maskHoles();

    if (!holes.length) {
      this.renderer.setCssProperties(container, {
        [MASK_HOLE_PROPERTIES.image]: null,
        [MASK_HOLE_PROPERTIES.size]: null,
        [MASK_HOLE_PROPERTIES.position]: null,
      });

      return;
    }

    const containerRect = container.getBoundingClientRect();
    const holeRects = holes.map((hole) => hole.element.getBoundingClientRect());

    this.renderer.setCssProperties(container, {
      [MASK_HOLE_PROPERTIES.image]: holeRects.map(() => 'linear-gradient(#000 0 0)').join(', '),
      [MASK_HOLE_PROPERTIES.size]: holeRects.map((rect) => `${rect.width}px ${rect.height}px`).join(', '),
      [MASK_HOLE_PROPERTIES.position]: holeRects
        .map((rect) => `${rect.left - containerRect.left}px ${rect.top - containerRect.top}px`)
        .join(', '),
    });
  }
}
