import {
  afterRenderEffect,
  booleanAttribute,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Renderer2,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { AutoSurfaceDirective } from '@ethlete/core';
import { fromEvent, merge, Subscription, switchMap, take, tap, timer } from 'rxjs';
import { BUSY_CYCLE_BUILD_S, BUSY_EXIT_S, studioBusyMark } from './busy-mark';
import { busyEnterOf, busyExitOf } from './busy-mark-exit';
import { studioSnowBusyBody } from './snow-busy-body';
import { isStudioSnowSeason, studioSnowTracksOf } from './snow-mark';

const TILE =
  '[--accent:var(--et-surface-background)] [--on-accent:var(--et-surface-text)] group-hover:[--accent:color-mix(in_srgb,var(--et-surface-control-text-hover)_10%,var(--et-surface-background))]';

@Component({
  selector: 'et-studio-logo',
  template: `
    <span [attr.aria-busy]="busy() || null" class="group relative block size-10" role="img" aria-label="Studio">
      @if (animating() && !winter) {
        <span
          #busyMark
          [innerHTML]="busyMarkHtml()"
          [class]="TILE"
          class="block size-10 motion-reduce:hidden [--st-on-tile:var(--on-accent)] [--st-tile:var(--accent)]"
          data-studio-busy-morph
          etAutoSurface
        ></span>
      }
      <svg
        [class.motion-safe:hidden]="animating() && !winter"
        [class]="TILE"
        etAutoSurface
        width="40"
        height="40"
        viewBox="0 0 32 32"
        aria-hidden="true"
      >
        <rect width="32" height="32" rx="8" fill="var(--accent)" />
        @if (winter) {
          <g data-studio-snow-flakes>
            @for (flake of SNOW.flakes; track $index) {
              <circle
                [attr.cx]="flake.cx"
                [attr.cy]="flake.still.cy"
                [attr.opacity]="flake.still.opacity"
                class="motion-safe:hidden"
                r="0.85"
                fill="var(--st-snow, #fff)"
              />
              <circle
                [attr.cx]="flake.cx"
                class="motion-reduce:hidden"
                r="0.85"
                fill="var(--st-snow, #fff)"
                opacity="0"
              >
                <animate
                  [attr.dur]="flake.dur"
                  [attr.begin]="flake.begin"
                  [attr.values]="flake.cy"
                  attributeName="cy"
                  repeatCount="indefinite"
                />
                <animate
                  [attr.dur]="flake.dur"
                  [attr.begin]="flake.begin"
                  [attr.values]="flake.opacity"
                  attributeName="opacity"
                  repeatCount="indefinite"
                />
              </circle>
            }
          </g>
        }
        <g
          [class.motion-safe:hidden]="winter && animating()"
          [class]="winter ? 'origin-center scale-[0.72] transform-view' : ''"
          color="var(--on-accent)"
        >
          <path
            fill="currentColor"
            fill-rule="evenodd"
            d="M11.5 5.5H24.1C26 5.5 27 6.9 26.4 8.7L22.8 20.9C22.5 22 21.8 22.9 20.8 23.4L8 28L9 21.6L5.9 17.4C5.2 16.5 5.2 15.2 5.9 14.2L9.4 6.8C9.8 6 10.6 5.5 11.5 5.5ZM12.8 11.5C12 11.3 11.2 11.8 11 12.6L10.2 15.7C10 16.5 10.5 17.3 11.3 17.5C12.1 17.7 12.9 17.2 13.1 16.4L13.9 13.3C14.1 12.5 13.6 11.7 12.8 11.5ZM20.1 10.6C19.3 10.4 18.5 10.9 18.3 11.7L17.5 14.8C17.3 15.6 17.8 16.4 18.6 16.6C19.4 16.8 20.2 16.3 20.4 15.5L21.2 12.4C21.4 11.6 20.9 10.8 20.1 10.6Z"
          />
          @if (winter) {
            <path
              [attr.d]="SNOW.cap"
              fill="var(--st-snow, #fff)"
              stroke="var(--accent)"
              stroke-width="1.1"
              paint-order="stroke"
              data-studio-snow-cap
            />
          }
        </g>
        @if (winter && animating()) {
          <g
            #winterBusyMark
            [innerHTML]="winterBusyMarkHtml()"
            class="motion-reduce:hidden [--st-on-tile:var(--on-accent)] [--st-tile:var(--accent)]"
            color="var(--st-on-tile)"
            data-studio-busy-morph
          ></g>
        }
      </svg>
    </span>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [AutoSurfaceDirective],
  host: { class: 'block' },
})
export class StudioLogoComponent {
  private sanitizer = inject(DomSanitizer);
  private renderer = inject(Renderer2);
  private destroyRef = inject(DestroyRef);

  public busy = input(false, { transform: booleanAttribute });

  private busyMarkElement = viewChild<ElementRef<HTMLElement>>('busyMark');
  private winterBusyMarkElement = viewChild<ElementRef<SVGGElement>>('winterBusyMark');
  private exitSubscription: Subscription | null = null;

  protected readonly TILE = TILE;
  protected animating = signal(false);
  protected busyMarkHtml = computed(() => this.sanitizer.bypassSecurityTrustHtml(studioBusyMark(40)));
  protected winterBusyMarkHtml = computed(() =>
    this.sanitizer.bypassSecurityTrustHtml(studioSnowBusyBody(this.renderer)),
  );
  protected readonly winter = isStudioSnowSeason(new Date());
  protected readonly SNOW = studioSnowTracksOf(0.3);

  public constructor() {
    afterRenderEffect({
      write: () => {
        const mark = this.winterBusyMarkElement()?.nativeElement;
        if (mark) busyEnterOf(mark)?.beginElement?.();
      },
    });

    afterRenderEffect({
      read: () => {
        if (this.busy()) this.startBusy();
        else if (this.animating()) this.endBusy();
      },
    });

    this.destroyRef.onDestroy(() => this.exitSubscription?.unsubscribe());
  }

  private startBusy() {
    this.exitSubscription?.unsubscribe();
    this.exitSubscription = null;
    this.animating.set(true);
  }

  private endBusy() {
    if (this.exitSubscription) return;

    const mark = this.winterBusyMarkElement()?.nativeElement ?? this.busyMarkElement()?.nativeElement;
    const { loop, exit } = mark ? busyExitOf(mark) : {};

    if (!loop || !exit || typeof exit.beginElement !== 'function') {
      this.animating.set(false);

      return;
    }

    this.exitSubscription = merge(fromEvent(loop, 'beginEvent'), fromEvent(loop, 'repeatEvent'))
      .pipe(
        take(1),
        tap(() => exit.beginElement()),
        switchMap(() => timer((BUSY_EXIT_S + (this.winter ? BUSY_CYCLE_BUILD_S : 0)) * 1000)),
        tap(() => {
          this.exitSubscription = null;
          this.animating.set(false);
        }),
      )
      .subscribe();
  }
}
