import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  Component,
  ElementRef,
  ViewEncapsulation,
  computed,
  inject,
  input,
  untracked,
  viewChild,
} from '@angular/core';
import { outputFromObservable, takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  ProvideColorDirective,
  ScrollObserverDirective,
  ScrollObserverEndDirective,
  ScrollObserverStartDirective,
  createCanAnimateSignal,
  getFocusableElements,
  injectRenderer,
  signalClasses,
  signalElementMutations,
} from '@ethlete/core';
import { EMPTY, Observable, debounceTime, defer, filter, fromEvent, map, merge, switchMap, take, tap } from 'rxjs';
import { ScrollableIgnoreChildDirective } from './headless/scrollable-ignore-child.directive';
import { ScrollableMasksComponent } from './headless/scrollable-masks.component';
import { ScrollableDirective } from './headless/scrollable.directive';
import {
  ScrollableIntersectionChange,
  ScrollableLoadingTemplatePosition,
  ScrollableMaskVariant,
  ScrollableScrollState,
} from './headless/scrollable.types';

const FOCUSABILITY_ATTRIBUTES = [
  'class',
  'style',
  'hidden',
  'inert',
  'disabled',
  'tabindex',
  'href',
  'contenteditable',
];

const startOnListen = <T>(source: Observable<T>, start: () => void) =>
  defer(() => {
    untracked(start);

    return source;
  });

/**
 * A horizontal or vertical scroll area with edge masks, previous and next buttons and a loading
 * placeholder. Wrap overflowing content in `<et-scrollable>`.
 */
@Component({
  selector: 'et-scrollable',
  templateUrl: './scrollable.component.html',
  styleUrl: './scrollable.component.css',
  encapsulation: ViewEncapsulation.None,
  imports: [
    ScrollObserverDirective,
    ScrollObserverStartDirective,
    ScrollObserverEndDirective,
    ScrollableIgnoreChildDirective,
    ScrollableMasksComponent,
    NgComponentOutlet,
    NgTemplateOutlet,
  ],
  hostDirectives: [
    {
      directive: ScrollableDirective,
      inputs: ['itemSize', 'direction', 'scrollMode', 'scrollOrigin', 'scrollMargin', 'renderScrollbars'],
    },
    {
      directive: ProvideColorDirective,
      inputs: ['etProvideColor:color'],
    },
  ],
  host: {
    class: 'et-scrollable',
    '[class.et-scrollable--can-animate]': 'canAnimate.state()',
    '[attr.mask-variant]': 'maskVariant()',
  },
})
export class ScrollableComponent {
  public scrollableDir = inject(ScrollableDirective);
  private renderer = injectRenderer();

  public renderMasks = input(true, { transform: booleanAttribute });
  public maskVariant = input<ScrollableMaskVariant>('gradient');
  public showLoadingTemplate = input(false, { transform: booleanAttribute });
  public loadingTemplatePosition = input<ScrollableLoadingTemplatePosition>('end');
  public scrollableRole = input<string | null>(null);
  /**
   * Classes for the row that scrolls: padding set here scrolls along with the items up to the edge of `et-scrollable`,
   * while padding around `et-scrollable` cuts the items off at that padding.
   */
  public scrollableClass = input<string | null>(null);

  /**
   * Emits how much of each child is visible, debounced. The children are observed from the first listener on.
   */
  public intersectionChange = outputFromObservable<ScrollableIntersectionChange[]>(
    startOnListen(toObservable(this.scrollableDir.childIntersections), () =>
      this.scrollableDir.activateChildIntersections(),
    ).pipe(
      debounceTime(50),
      map((entries) =>
        entries.map((i, index) => ({
          index,
          element: i.target as HTMLElement,
          intersectionRatio: i.intersectionRatio,
          isIntersecting: i.isIntersecting,
        })),
      ),
      takeUntilDestroyed(),
    ),
  );

  public scrollStateChange = outputFromObservable<ScrollableScrollState>(
    toObservable(
      computed(() => ({
        canScroll: this.scrollableDir.canScroll(),
        isAtEnd: this.scrollableDir.isAtEnd(),
        isAtStart: this.scrollableDir.isAtStart(),
      })),
    ),
  );

  private scrollContainerEl = viewChild<ElementRef<HTMLElement>>('scrollable');
  private scrollObserver = viewChild.required(ScrollObserverDirective);

  private trackMutations = signalElementMutations(this.scrollContainerEl, {
    childList: true,
    subtree: true,
    attributeFilter: FOCUSABILITY_ATTRIBUTES,
  });

  protected trackTabIndex = computed(() => this.resolveTrackTabIndex());

  protected overlayChrome = computed(() => this.scrollableDir.activeChrome().filter((c) => c.slot === 'overlay'));
  protected footerChrome = computed(() => this.scrollableDir.activeChrome().filter((c) => c.slot === 'footer'));
  protected footerHasButtons = computed(() => this.footerChrome().some((c) => c.key === 'buttons'));
  protected footerHasNavigation = computed(() => this.footerChrome().some((c) => c.key === 'navigation'));

  public canAnimate = createCanAnimateSignal();

  constructor() {
    const scrollContainerEl$ = toObservable(this.scrollContainerEl);
    const scrollObserver$ = toObservable(this.scrollObserver);

    scrollContainerEl$
      .pipe(
        tap((el) => {
          if (el) this.scrollableDir.scrollContainerRef.set(el);
        }),
        takeUntilDestroyed(),
      )
      .subscribe();

    scrollContainerEl$
      .pipe(
        switchMap((el) => (el ? this.keepPressFromFocusing(el.nativeElement) : EMPTY)),
        takeUntilDestroyed(),
      )
      .subscribe();

    scrollObserver$
      .pipe(
        tap((obs) => {
          if (obs) this.scrollableDir.scrollObserverRef.set(obs);
        }),
        takeUntilDestroyed(),
      )
      .subscribe();

    signalClasses(this.scrollableDir.scrollableChildren, {
      'et-scrollable-item': computed(() => true),
    });
  }

  private keepPressFromFocusing(track: HTMLElement) {
    const document = track.ownerDocument;
    const pressEnd$ = merge(
      ...['mouseup', 'dragend', 'contextmenu'].map((type) => fromEvent(document, type, { capture: true })),
    ).pipe(take(1));

    return fromEvent(track, 'mousedown', { capture: true }).pipe(
      filter(() => untracked(this.trackTabIndex) === -1 && document.activeElement !== track),
      // Written past the template binding: the browser moves the focus right after this event, before Angular renders.
      tap(() => this.renderer.removeAttribute(track, 'tabindex')),
      switchMap(() => pressEnd$),
      tap(() => {
        const tabIndex = untracked(this.trackTabIndex);

        if (tabIndex !== null) this.renderer.setAttribute(track, 'tabindex', `${tabIndex}`);
      }),
    );
  }

  private resolveTrackTabIndex() {
    const canScroll = this.scrollableDir.canScroll();
    const role = this.scrollableRole();
    const track = this.scrollContainerEl()?.nativeElement;

    this.trackMutations();
    this.scrollableDir.scrollableDimensions();

    if (!track) return null;

    const isPresentational = role === 'presentation' || role === 'none';

    if (canScroll) {
      const isOnlyWayToScroll = !isPresentational && !getFocusableElements(track, track.ownerDocument).length;

      // Firefox makes every overflowing scroll container a tab stop unless it carries a negative tabindex.
      return isOnlyWayToScroll ? 0 : -1;
    }

    // Removing the attribute from the focused track would drop focus to the body.
    return track.ownerDocument.activeElement === track ? -1 : null;
  }
}
