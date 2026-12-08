import { DestroyRef, Directive, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DEFAULT_OVERLAY_LAYER, injectHostElement, injectRenderer, matchesReducedMotion } from '@ethlete/core';
import { Subscription, animationFrameScheduler, take, tap, timer } from 'rxjs';
import { NOTIFICATION_STACK_CONTEXT_TOKEN } from '../notification-stack-context.token';

/**
 * The stacking level the notification stack paints at: one above the level app overlays mount at, so
 * a toast stays visible over a dialog, a sheet and their backdrops. Declared as the stack's
 * `data-et-overlay-layer` too, so a press on a toast does not read as a press outside an overlay
 * below it, and an overlay opened from a toast action mounts above the stack.
 */
export const NOTIFICATION_STACK_OVERLAY_LAYER = /* @__PURE__ */ (() => DEFAULT_OVERLAY_LAYER + 1)();

type PendingAnimation = {
  el: HTMLElement;
  innerEl?: HTMLElement;
  borderRadius?: string;
  dy?: number;
  oldHeight?: number;
  newHeight?: number;
  oldWidth?: number;
  newWidth?: number;
};

type RegisteredNotificationItem = { id: string; el: HTMLElement };

/**
 * Headless container that stacks and positions the notifications the notification manager shows.
 */
@Directive({
  selector: '[etNotificationStack]',
  exportAs: 'etNotificationStack',
  host: {
    '[attr.data-position]': 'context.position',
    '[attr.data-et-overlay-layer]': 'OVERLAY_LAYER',
    '[style.--_et-notification-stack-layer]': 'OVERLAY_LAYER',
  },
})
export class NotificationStackDirective {
  protected context = inject(NOTIFICATION_STACK_CONTEXT_TOKEN);
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);
  private renderer = injectRenderer();
  private hostElement = injectHostElement();

  protected readonly OVERLAY_LAYER = NOTIFICATION_STACK_OVERLAY_LAYER;

  /** @internal */
  public registeredItems = signal<RegisteredNotificationItem[]>([]);

  public displayRefs = computed(() => {
    const refs = this.context.visibleNotifications();
    return this.context.position.startsWith('top') ? [...refs].reverse() : refs;
  });

  constructor() {
    const capturedRects = new Map<string, DOMRect>();
    const resizedAwaitingReset = new Set<PendingAnimation>();
    let resetSubscription: Subscription | null = null;

    this.destroyRef.onDestroy(() => {
      this.context.captureBeforeState = null;
    });

    const resetResized = () => {
      for (const anim of resizedAwaitingReset) {
        this.renderer.setStyle(anim.el, { height: null, width: null, clipPath: null, transition: null });
        if (anim.innerEl !== undefined) {
          this.renderer.setStyle(anim.innerEl, { width: null });
        }
      }

      resizedAwaitingReset.clear();
    };

    const captureCurrentRects = () => {
      capturedRects.clear();
      for (const item of this.registeredItems()) {
        capturedRects.set(item.id, item.el.getBoundingClientRect());
      }
    };

    this.context.captureBeforeState = () => {
      if (matchesReducedMotion(this.hostElement)) return;

      captureCurrentRects();
      resetSubscription?.unsubscribe();
      resetResized();

      afterNextRender(
        {
          earlyRead: () => {
            const pending = new Map<string, PendingAnimation>();

            for (const { id, el } of this.registeredItems()) {
              const rect = el.getBoundingClientRect();
              const prev = capturedRects.get(id);
              if (!prev) continue;

              const dy = prev.top - rect.top;
              const dHeight = prev.height - rect.height;
              const dWidth = prev.width - rect.width;
              const hasResize = Math.abs(dHeight) > 0.5 || Math.abs(dWidth) > 0.5;
              const hasDy = !hasResize && Math.abs(dy) > 0.5;

              if (hasDy || hasResize) {
                const hasWidthChange = Math.abs(dWidth) > 0.5;
                const hasHeightChange = Math.abs(dHeight) > 0.5;
                const innerEl = hasResize ? ((el.firstElementChild as HTMLElement | null) ?? undefined) : undefined;
                const borderRadius = innerEl ? getComputedStyle(innerEl).borderTopLeftRadius : '0px';
                pending.set(id, {
                  el,
                  ...(innerEl ? { innerEl, borderRadius } : {}),
                  ...(hasDy ? { dy } : {}),
                  ...(hasHeightChange ? { oldHeight: prev.height, newHeight: rect.height } : {}),
                  ...(hasWidthChange ? { oldWidth: prev.width, newWidth: rect.width } : {}),
                });
              }
            }

            return pending;
          },
          write: (pending) => {
            if (!pending.size) return;

            const animations = Array.from(pending.values());

            for (const anim of animations) {
              const styles: Partial<Record<keyof CSSStyleDeclaration, string | null>> = { transition: 'none' };
              if (anim.dy !== undefined) styles.transform = `translateY(${anim.dy}px)`;
              if (anim.oldHeight !== undefined || anim.oldWidth !== undefined) {
                if (anim.oldHeight !== undefined) styles.height = `${anim.oldHeight}px`;
                if (anim.oldWidth !== undefined) styles.width = `${anim.oldWidth}px`;
                styles.clipPath = `inset(0 round ${anim.borderRadius ?? '0px'})`;
              }
              this.renderer.setStyle(anim.el, styles);
              if (anim.innerEl !== undefined && anim.newWidth !== undefined) {
                this.renderer.setStyle(anim.innerEl, { width: `${anim.newWidth}px` });
              }
            }

            timer(0, animationFrameScheduler)
              .pipe(
                take(1),
                tap(() => {
                  for (const anim of animations) {
                    const transitions: string[] = [];
                    const styles: Partial<Record<keyof CSSStyleDeclaration, string | null>> = {};

                    if (anim.dy !== undefined) {
                      transitions.push('transform 200ms ease');
                      styles.transform = null;
                    }
                    if (anim.newHeight !== undefined) {
                      transitions.push('height 200ms ease');
                      styles.height = `${anim.newHeight}px`;
                    }
                    if (anim.newWidth !== undefined) {
                      transitions.push('width 200ms ease');
                      styles.width = `${anim.newWidth}px`;
                    }

                    styles.transition = transitions.join(', ');
                    this.renderer.setStyle(anim.el, styles);
                  }
                }),
                takeUntilDestroyed(this.destroyRef),
              )
              .subscribe();

            for (const anim of animations) {
              if (anim.newHeight !== undefined || anim.newWidth !== undefined) resizedAwaitingReset.add(anim);
            }

            if (resizedAwaitingReset.size) {
              resetSubscription = timer(210).pipe(tap(resetResized), takeUntilDestroyed(this.destroyRef)).subscribe();
            }
          },
        },
        { injector: this.injector },
      );
    };
  }

  /** @internal */
  public registerItem(id: string, el: HTMLElement) {
    this.registeredItems.update((items) => [...items, { id, el }]);
  }

  /** @internal */
  public unregisterItem(id: string) {
    this.registeredItems.update((items) => items.filter((item) => item.id !== id));
  }
}
