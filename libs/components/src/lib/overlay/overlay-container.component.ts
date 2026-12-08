import {
  ApplicationRef,
  Binding,
  Component,
  ComponentRef,
  DestroyRef,
  ElementRef,
  Type,
  ViewContainerRef,
  ViewEncapsulation,
  DOCUMENT,
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ANIMATED_LIFECYCLE_TOKEN,
  AnimatedLifecycleDirective,
  COLOR_PROVIDER,
  ProvideColorDirective,
  ProvideSurfaceDirective,
  SURFACE_PROVIDER,
  SurfaceTheme,
  SurfaceType,
  createCssSurfaceName,
  injectBoundaryElement,
  injectDefaultSurfaceTheme,
  injectRenderer,
  injectRootSurfaceTheme,
  injectSurfaceContextTracker,
  injectSurfaceThemes,
  injectSurfaceThemesPrefix,
  provideBoundaryElement,
  resolveAppRootColorProvider,
  resolveSurfaceByElevation,
} from '@ethlete/core';
import { tap } from 'rxjs';
import { OverlayConfig } from './overlay-config';
import { OVERLAY_HAS_BACKDROP, resolveOverlayHasBackdrop } from './overlay-has-backdrop';
import { OVERLAY_REF } from './overlay-ref';

const PAINTED_PANE_MAX_DEPTH = 4;

/**
 * The container the overlay system renders an overlay component into, with its arrow and drag
 * handle. Not placed in templates by hand.
 */
@Component({
  selector: 'et-overlay-container',
  templateUrl: './overlay-container.component.html',
  styleUrl: './overlay-container.component.css',
  encapsulation: ViewEncapsulation.None,
  providers: [provideBoundaryElement()],
  hostDirectives: [AnimatedLifecycleDirective, ProvideColorDirective, ProvideSurfaceDirective],
  host: {
    class: 'et-overlay',
    '[class.et-with-default-animation]': '!overlayRef.config.customAnimated',
  },
})
export class OverlayContainerComponent {
  private ownColorProvider = inject(ProvideColorDirective);
  private ownSurfaceProvider = inject(ProvideSurfaceDirective);
  private parentColorProvider = inject(COLOR_PROVIDER, { optional: true, skipSelf: true });
  private parentSurfaceProvider = inject(SURFACE_PROVIDER, { optional: true, skipSelf: true });
  private destroyRef = inject(DestroyRef);
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private appRef = inject(ApplicationRef);
  private mountedHasBackdrop = inject(OVERLAY_HAS_BACKDROP, { optional: true });

  protected overlayRef = inject(OVERLAY_REF);
  private surfaceThemes = injectSurfaceThemes({ optional: true });
  private surfacePrefix = injectSurfaceThemesPrefix({ optional: true });
  private surfaceContextTracker = injectSurfaceContextTracker();
  private document = inject(DOCUMENT);
  private renderer = injectRenderer();

  public rootBoundary = injectBoundaryElement();
  private rootSurfaceTheme = injectRootSurfaceTheme();

  public component = input.required<Type<object>>();
  public componentBindings = input<Binding[] | undefined>(undefined);
  public componentDirectives = input<OverlayConfig['directives'] | undefined>(undefined);
  public renderArrow = input(false, { transform: booleanAttribute });
  public renderDragHandle = input(false, { transform: booleanAttribute });

  private contentOutlet = viewChild.required('contentOutlet', { read: ViewContainerRef });
  public animatedLifecycle = signal(inject(ANIMATED_LIFECYCLE_TOKEN));

  public contentComponentRef = signal<ComponentRef<object> | null>(null);
  private defaultSurfaceType = injectDefaultSurfaceTheme()?.type ?? null;

  constructor() {
    const contextColorProvider = this.parentColorProvider ?? resolveAppRootColorProvider(this.appRef);

    if (contextColorProvider) {
      this.ownColorProvider.syncWithProvider(contextColorProvider);
    }

    if (this.surfaceThemes) {
      const readParentSurface = () => {
        const surface = this.resolveOriginSurface() ?? this.parentDiSurface();

        return { type: surface?.type ?? this.rootSurfaceType(), elevation: surface?.elevation ?? null };
      };
      const parentSurface = signal(readParentSurface(), {
        equal: (a, b) => a.type === b.type && a.elevation === b.elevation,
      });
      const surfaceThemes = this.surfaceThemes;
      const hasBackdrop = computed(
        () => this.mountedHasBackdrop?.() ?? resolveOverlayHasBackdrop(this.overlayRef.config),
      );
      const placement = computed(() => {
        const { type, elevation } = parentSurface();

        return { type, level: hasBackdrop() || elevation === null ? 1 : elevation + 1 };
      });
      let unregister: (() => void) | null = null;

      const applyPlacement = ({ type, level }: { type: SurfaceType; level: number }) => {
        const resolved = resolveSurfaceByElevation(surfaceThemes, type, level);

        if (resolved) {
          this.ownSurfaceProvider.forceSurface(resolved.name);
        }

        unregister?.();
        unregister = this.surfaceContextTracker.register(type, level, this.elementRef.nativeElement);
      };

      let applied = untracked(placement);

      applyPlacement(applied);

      effect(() => {
        const next = placement();

        if (next.type === applied.type && next.level === applied.level) return;

        applied = next;
        untracked(() => applyPlacement(next));
      });

      const originClassChanges = signal(0);
      const originSurfaceElement = this.resolveOriginSurface()?.element;

      if (originSurfaceElement) {
        // eslint-disable-next-line ethlete/no-native-observers -- signalElementMutations adds ~0.9 kB gz to every overlay bundle
        const observer = new MutationObserver(() => originClassChanges.update((count) => count + 1));

        observer.observe(originSurfaceElement, { attributes: true, attributeFilter: ['class'] });
        this.destroyRef.onDestroy(() => observer.disconnect());
      }

      // The origin surface is read from DOM classes, which only reflect a provider change after the render.
      afterRenderEffect(() => {
        this.parentSurfaceProvider?.activeTheme();
        this.rootSurfaceTheme();
        originClassChanges();

        untracked(() => parentSurface.set(readParentSurface()));
      });

      this.destroyRef.onDestroy(() => unregister?.());
    }

    this.rootBoundary.override.set(this.elementRef.nativeElement);

    afterNextRender(() => {
      const host = this.elementRef.nativeElement;

      if (host.classList.contains('et-with-default-animation') && this.isSheetHost(host)) {
        const sheetPane = this.resolvePaintedPaneElement(host);
        const sheetBackground = getComputedStyle(sheetPane).backgroundColor;
        const sheetPaints =
          !!sheetBackground && sheetBackground !== 'transparent' && sheetBackground !== 'rgba(0, 0, 0, 0)';

        if (sheetPaints) {
          this.renderer.setCssProperties(host, { '--_et-overlay-overshoot-fill': sheetBackground });
        }
      }
    });

    afterRenderEffect(() => {
      this.ownSurfaceProvider.activeTheme();

      if (!this.renderArrow()) return;

      const host = this.elementRef.nativeElement;
      const pane = this.resolvePaintedPaneElement(host);
      const style = getComputedStyle(pane);
      const borderWidth = parseFloat(style.borderTopWidth) || 0;

      const background = style.backgroundColor;
      const panePaints = !!background && background !== 'transparent' && background !== 'rgba(0, 0, 0, 0)';

      this.renderer.setCssProperties(host, {
        '--_et-overlay-arrow-pane-background': panePaints ? background : null,
        '--_et-overlay-arrow-pane-border-width': panePaints || borderWidth ? `${borderWidth}px` : null,
        '--_et-overlay-arrow-pane-border-color': borderWidth ? style.borderTopColor : panePaints ? 'transparent' : null,
      });
    });

    this.animatedLifecycle()
      .state$.pipe(
        tap((state) => {
          const backdrop = this.overlayRef.elements?.backdropElement();
          if (!backdrop) return;

          if (state === 'entering' || state === 'entered') {
            this.renderer.addClass(backdrop, 'et-overlay-backdrop--visible');
          } else if (state === 'leaving' || state === 'left') {
            this.renderer.removeClass(backdrop, 'et-overlay-backdrop--visible');
          }
        }),
        takeUntilDestroyed(),
      )
      .subscribe();

    effect(() => {
      const outlet = this.contentOutlet();
      const component = this.component();

      untracked(() => {
        this.contentComponentRef()?.destroy();

        const componentRef = outlet.createComponent(component, {
          bindings: this.componentBindings() ?? [],
          directives: this.componentDirectives() ?? [],
        });

        this.contentComponentRef.set(componentRef);
      });
    });

    this.destroyRef.onDestroy(() => this.contentComponentRef()?.destroy());
  }

  private parentDiSurface(): { elevation: number; type: SurfaceType } | null {
    const provider = this.parentSurfaceProvider;

    if (!provider) return null;

    return { elevation: provider.elevation(), type: provider.surfaceType() ?? this.rootSurfaceType() };
  }

  private rootSurfaceType(): SurfaceType {
    const painted = this.document.defaultView
      ?.getComputedStyle(this.document.documentElement)
      .getPropertyValue('--et-surface-type')
      .trim();

    if (painted === 'light' || painted === 'dark') return painted;

    return this.defaultSurfaceType ?? 'dark';
  }

  private resolveOriginSurface(): { elevation: number; type: SurfaceType; element: HTMLElement } | null {
    const themes = this.surfaceThemes;

    if (!themes) return null;

    const origin = this.resolveOriginElement();

    if (!origin) return null;

    const prefix = this.surfacePrefix || 'et';
    const themeByClass = new Map<string, SurfaceTheme>();

    for (const theme of themes) {
      themeByClass.set(`${prefix}-surface--${createCssSurfaceName(theme.name)}`, theme);
    }

    let fillFallback: { elevation: number; type: SurfaceType; element: HTMLElement } | null = null;

    for (
      let el: HTMLElement | null = origin instanceof HTMLElement ? origin : origin.parentElement;
      el;
      el = el.parentElement
    ) {
      for (const cls of Array.from(el.classList)) {
        const theme = themeByClass.get(cls);

        if (!theme) continue;

        // A `data-et-surface-fill` element paints one level above its own context (a filled form
        // field), so an overlay opened from inside it stacks on that context, not on the fill.
        if (el.hasAttribute('data-et-surface-fill')) {
          fillFallback ??= { elevation: Math.max(theme.elevation - 1, 0), type: theme.type, element: el };
          break;
        }

        return { elevation: theme.elevation, type: theme.type, element: el };
      }
    }

    return fillFallback;
  }

  private resolveOriginElement(): Element | null {
    const origin = this.overlayRef.config.origin;

    if (origin instanceof Element) return origin;

    if (origin instanceof Event) {
      const target = origin.target ?? origin.currentTarget;

      return target instanceof Element ? target : null;
    }

    return null;
  }

  private isSheetHost(host: HTMLElement) {
    return (
      host.classList.contains('et-overlay--bottom-sheet') ||
      host.classList.contains('et-overlay--top-sheet') ||
      host.classList.contains('et-overlay--left-sheet') ||
      host.classList.contains('et-overlay--right-sheet')
    );
  }

  private resolvePaintedPaneElement(host: HTMLElement): HTMLElement {
    const isPainted = (el: HTMLElement) => {
      const background = getComputedStyle(el).backgroundColor;
      return !!background && background !== 'transparent' && background !== 'rgba(0, 0, 0, 0)';
    };

    if (isPainted(host)) return host;

    const content = this.contentComponentRef()?.location.nativeElement as HTMLElement | undefined;
    if (!content) return host;
    if (isPainted(content)) return content;

    const findPainted = (parent: Element, depth: number): HTMLElement | null => {
      if (depth > PAINTED_PANE_MAX_DEPTH) return null;

      for (const child of Array.from(parent.children)) {
        if (child instanceof HTMLElement && isPainted(child)) return child;

        const painted = findPainted(child, depth + 1);

        if (painted) return painted;
      }

      return null;
    };

    return findPainted(content, 1) ?? host;
  }
}
