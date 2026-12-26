import { isPlatformBrowser } from '@angular/common';
import { Component, DestroyRef, PLATFORM_ID, computed, inject, ViewEncapsulation } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { injectRenderer } from '@ethlete/core';
import { EMPTY, animationFrameScheduler, auditTime, fromEvent, merge, switchMap, tap } from 'rxjs';
import { renderedScale } from './internals/rendered-scale';
import { ScrollableDirective } from './scrollable.directive';

const MASK_HOLE_PROPERTIES = {
  image: '--_et-scrollable-mask-hole-image',
  size: '--_et-scrollable-mask-hole-size',
  position: '--_et-scrollable-mask-hole-position',
} as const;

/**
 * The fade masks at the scrollable edges that show more content lies beyond them.
 */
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

    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;

    const geometry = computed(() => ({
      container: this.scrollable.scrollableDimensions(),
      holes: this.scrollable.maskHoles().map((hole) => hole.dimensions()),
    }));
    const scroll$ = toObservable(this.scrollable.scrollContainerRef).pipe(
      // eslint-disable-next-line ethlete/prefer-scroll-state
      switchMap((ref) => (ref ? fromEvent(ref.nativeElement, 'scroll', { passive: true }) : EMPTY)),
    );

    merge(toObservable(geometry), scroll$)
      .pipe(
        auditTime(0, animationFrameScheduler),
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
    const scaleX = renderedScale(containerRect.width, container.offsetWidth);
    const scaleY = renderedScale(containerRect.height, container.offsetHeight);
    const holeRects = holes.map((hole) => {
      const rect = hole.element.getBoundingClientRect();

      return {
        left: (rect.left - containerRect.left) / scaleX,
        top: (rect.top - containerRect.top) / scaleY,
        width: rect.width / scaleX,
        height: rect.height / scaleY,
      };
    });

    this.renderer.setCssProperties(container, {
      [MASK_HOLE_PROPERTIES.image]: holeRects.map(() => 'linear-gradient(#000 0 0)').join(', '),
      [MASK_HOLE_PROPERTIES.size]: holeRects.map((rect) => `${rect.width}px ${rect.height}px`).join(', '),
      [MASK_HOLE_PROPERTIES.position]: holeRects.map((rect) => `${rect.left}px ${rect.top}px`).join(', '),
    });
  }
}
