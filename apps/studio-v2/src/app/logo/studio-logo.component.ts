import {
  afterRenderEffect,
  booleanAttribute,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { AutoSurfaceDirective } from '@ethlete/core';
import { fromEvent, merge, Subscription, switchMap, take, tap, timer } from 'rxjs';
import { BUSY_EXIT_S, studioBusyMark } from './busy-mark';
import { busyExitOf } from './busy-mark-exit';

const TILE =
  '[--accent:var(--et-surface-background)] [--on-accent:var(--et-surface-text)] group-hover:[--accent:color-mix(in_srgb,var(--et-surface-control-text-hover)_10%,var(--et-surface-background))]';

@Component({
  selector: 'et-studio-logo',
  template: `
    <span [attr.aria-busy]="busy() || null" class="group relative block size-10" role="img" aria-label="Studio">
      @if (animating()) {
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
        [class.motion-safe:hidden]="animating()"
        [class]="TILE"
        etAutoSurface
        width="40"
        height="40"
        viewBox="0 0 32 32"
        aria-hidden="true"
      >
        <rect width="32" height="32" rx="8" fill="var(--accent)" />
        <path
          fill="var(--on-accent)"
          fill-rule="evenodd"
          d="M11.5 5.5H24.1C26 5.5 27 6.9 26.4 8.7L22.8 20.9C22.5 22 21.8 22.9 20.8 23.4L8 28L9 21.6L5.9 17.4C5.2 16.5 5.2 15.2 5.9 14.2L9.4 6.8C9.8 6 10.6 5.5 11.5 5.5ZM12.8 11.5C12 11.3 11.2 11.8 11 12.6L10.2 15.7C10 16.5 10.5 17.3 11.3 17.5C12.1 17.7 12.9 17.2 13.1 16.4L13.9 13.3C14.1 12.5 13.6 11.7 12.8 11.5ZM20.1 10.6C19.3 10.4 18.5 10.9 18.3 11.7L17.5 14.8C17.3 15.6 17.8 16.4 18.6 16.6C19.4 16.8 20.2 16.3 20.4 15.5L21.2 12.4C21.4 11.6 20.9 10.8 20.1 10.6Z"
        />
      </svg>
    </span>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [AutoSurfaceDirective],
  host: { class: 'block' },
})
export class StudioLogoComponent {
  private sanitizer = inject(DomSanitizer);
  private destroyRef = inject(DestroyRef);

  public busy = input(false, { transform: booleanAttribute });

  private busyMarkElement = viewChild<ElementRef<HTMLElement>>('busyMark');
  private exitSubscription: Subscription | null = null;

  protected readonly TILE = TILE;
  protected animating = signal(false);
  protected busyMarkHtml = computed(() => this.sanitizer.bypassSecurityTrustHtml(studioBusyMark(40)));

  public constructor() {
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

    const mark = this.busyMarkElement()?.nativeElement;
    const { loop, exit } = mark ? busyExitOf(mark) : {};

    if (!loop || !exit || typeof exit.beginElement !== 'function') {
      this.animating.set(false);

      return;
    }

    this.exitSubscription = merge(fromEvent(loop, 'beginEvent'), fromEvent(loop, 'repeatEvent'))
      .pipe(
        take(1),
        tap(() => exit.beginElement()),
        switchMap(() => timer(BUSY_EXIT_S * 1000)),
        tap(() => {
          this.exitSubscription = null;
          this.animating.set(false);
        }),
      )
      .subscribe();
  }
}
