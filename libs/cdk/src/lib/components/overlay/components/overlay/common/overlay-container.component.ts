import { CdkDialogContainer } from '@angular/cdk/dialog';
import { OverlayRef as CdkOverlayRef } from '@angular/cdk/overlay';
import { CdkPortalOutlet } from '@angular/cdk/portal';
import { Component, DestroyRef, Injector, ViewEncapsulation, afterNextRender, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ANIMATED_LIFECYCLE_TOKEN,
  AnimatedLifecycleDirective,
  COLOR_PROVIDER,
  ProvideColorDirective,
  ProvideSurfaceDirective,
  SURFACE_PROVIDER,
  injectBoundaryElement,
  injectSurfaceContextTracker,
  injectSurfaceThemes,
  nextFrame,
  provideBoundaryElement,
  resolveSurfaceByElevation,
  setInputSignal,
} from '@ethlete/core';
import { BehaviorSubject, filter, take, tap } from 'rxjs';
import { OverlayConfig } from '../overlay-config';
import { OverlayRef } from '../overlay-ref';

/**
 * @deprecated `@ethlete/cdk` is in maintenance mode. Use the `@ethlete/components` equivalent instead - see https://ethlete-sdk-docs.web.app/cdk/migration, and run `nx g @ethlete/cdk:migrate-from-cdk` to rewrite the mechanical parts. Intent to remove in v6.
 */
@Component({
  selector: 'et-overlay-container',
  styleUrls: ['./overlay-container.component.scss'],
  template: `
    <div class="et-overlay-container-drag-handle"></div>
    <ng-template cdkPortalOutlet />
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'et-overlay et-legacy',
    tabindex: '-1',
    '[attr.aria-modal]': '_config.ariaModal',
    '[id]': '_config.id',
    '[attr.role]': '_config.role',
    '[attr.aria-labelledby]': '_config.ariaLabel ? null : _ariaLabelledByQueue[0]',
    '[attr.aria-label]': '_config.ariaLabel',
    '[attr.aria-describedby]': '_config.ariaDescribedBy || null',
    '[class.et-with-default-animation]': '!_config.customAnimated',
  },
  imports: [CdkPortalOutlet],
  hostDirectives: [AnimatedLifecycleDirective, ProvideColorDirective, ProvideSurfaceDirective],
  providers: [provideBoundaryElement()],
})
export class OverlayContainerComponent extends CdkDialogContainer<OverlayConfig> {
  private parentColorProvider = inject(COLOR_PROVIDER, { optional: true, skipSelf: true });
  private parentSurfaceProvider = inject(SURFACE_PROVIDER, { optional: true, skipSelf: true });
  private surfaceThemes = injectSurfaceThemes({ optional: true });
  private surfaceContextTracker = injectSurfaceContextTracker();
  private destroyRef = inject(DestroyRef);

  colorProvider = inject(COLOR_PROVIDER);
  surfaceProvider = inject(SURFACE_PROVIDER);
  rootBoundary = injectBoundaryElement();
  animatedLifecycle = inject(ANIMATED_LIFECYCLE_TOKEN);
  cdkOverlayRef = inject(CdkOverlayRef);
  elementRef = this._elementRef;

  private resolvedSurfaceElevation = computed(() => {
    const parent = this.parentSurfaceProvider;
    if (!parent) return 1;

    const hasBackdrop = this._config.hasBackdrop !== false;
    if (hasBackdrop) return 1;

    return parent.elevation() + 1;
  });

  private injector = inject(Injector);

  overlayRef: OverlayRef | null = null;

  isContentAttached$ = new BehaviorSubject(false);

  constructor() {
    super();

    if (this.parentColorProvider) {
      this.colorProvider.syncWithProvider(this.parentColorProvider);
    }

    if (this.surfaceThemes) {
      const parentType = this.parentSurfaceProvider?.surfaceType() ?? 'dark';
      const elevation = this.resolvedSurfaceElevation();
      const resolved = resolveSurfaceByElevation(this.surfaceThemes, parentType, elevation);

      if (resolved) {
        setInputSignal(this.surfaceProvider.surface as any, resolved.name);
      }

      const unregister = this.surfaceContextTracker.register(parentType, elevation, this._elementRef.nativeElement);
      this.destroyRef.onDestroy(unregister);
    }

    this.animatedLifecycle.state$
      .pipe(
        filter((s) => s === 'entered'),
        tap(() => this._trapFocus()),
        take(1),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  protected override _trapFocus(options?: FocusOptions): void {
    const tracks: HTMLElement[] = [];

    // The CDK picks the first tabbable element in its own render hook, so the tracks leave the tab order
    // in the hook before it and return in the hook after it.
    afterNextRender(
      () => {
        tracks.push(
          ...this._elementRef.nativeElement.querySelectorAll<HTMLElement>('[data-et-scroll-tab-stop][tabindex="0"]'),
        );
        tracks.forEach((track) => (track.tabIndex = -1));
      },
      { injector: this.injector },
    );
    super._trapFocus(options);
    afterNextRender(() => tracks.forEach((track) => (track.tabIndex = 0)), { injector: this.injector });
  }

  protected override _contentAttached(): void {
    // @ts-expect-error Accessing private member
    super._initializeFocusTrap();

    this.rootBoundary.override.set(this._elementRef.nativeElement);

    nextFrame(() => {
      if (this.destroyRef.destroyed) return;

      this.isContentAttached$.next(true);
    });
  }
}
