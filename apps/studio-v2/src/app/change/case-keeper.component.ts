import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, filter, map, of, reduce, switchMap, tap } from 'rxjs';
import {
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  resource,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { sampleCaseLabelOf } from '../axis-rows.mjs';
import { switchCombinationsOf } from '../direction-switches';
import { loadDirection, timeOf } from '../direction-themes';
import { sameLoadParams } from '../same-load-params.mjs';
import { DirectionSummary } from '../sketch.types';
import { switchLabelOf } from '../switch-failures.mjs';
import { CaseRender, injectCaseFingerprint } from './case-fingerprint';
import { changeCaseListOf } from './change-case-list.mjs';
import { printedAfterFontsSettle } from './fonts-settled.mjs';
import { timeSliced } from './time-sliced.mjs';

/**
 * Renders every case of a ready or checking sketch's merging direction off screen, in time slices, and sends their
 * fingerprints to Studio: a ready sketch keeps them as its base, a checking sketch is compared against that base.
 */
@Component({
  selector: 'et-case-keeper',
  template: `<div #probe class="pointer-events-none invisible absolute top-0 -left-[100000px] w-max"></div>`,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'contents', 'aria-hidden': 'true', 'data-case-keeper': '' },
})
export class CaseKeeperComponent {
  private http = inject(HttpClient);
  private parentInjector = inject(Injector);
  private fingerprintOf = injectCaseFingerprint();
  private document = inject(DOCUMENT);

  public product = input.required<string>();
  public sketch = input.required<string>();
  public status = input.required<string>();
  public direction = input.required<DirectionSummary>();
  public widths = input<readonly number[]>([]);
  public taken = output<void>();
  private probe = viewChild.required<ElementRef<HTMLElement>>('probe');

  private widthList = computed(() => this.widths(), {
    equal: (a, b) => a.length === b.length && a.every((width, index) => width === b[index]),
  });

  private loadParams = computed(
    () => {
      const { entry, changedAt, themes } = this.direction();

      return entry ? { entry, changedAt: timeOf(changedAt), productThemes: themes, status: this.status() } : undefined;
    },
    { equal: sameLoadParams },
  );
  private loaded = resource({
    params: () => this.loadParams(),
    loader: ({ params }) => loadDirection(params, this.parentInjector),
  });

  private cases = computed(() => {
    const probe = this.probe().nativeElement;
    const widths = this.widthList();
    const failed = !!this.loaded.error();
    if (!failed && !this.loaded.hasValue()) return null;

    const loaded = failed ? null : this.loaded.value();

    return untracked(() => {
      const items = changeCaseListOf(switchCombinationsOf(loaded?.switches ?? {}), null, widths, null, (values) =>
        switchLabelOf(values, sampleCaseLabelOf),
      );
      const scale = this.direction().scale;

      return {
        keys: items.map(({ key }) => key),
        renders: loaded
          ? items.map(({ values, width }): CaseRender => ({ probe, loaded, values, width, scale }))
          : null,
      };
    });
  });

  constructor() {
    toObservable(this.cases)
      .pipe(
        filter((cases) => cases !== null),
        switchMap(({ keys, renders }) =>
          (renders
            ? printedAfterFontsSettle({
                fonts: this.document.fonts,
                warm: () => renders.slice(0, 1).forEach((render) => this.singlePrint(render)),
                run: () =>
                  timeSliced(renders, (render) => this.singlePrint(render)).pipe(
                    reduce((prints, slice) => [...prints, ...slice], [] as (string | null)[]),
                  ),
              })
            : of([])
          ).pipe(map((prints) => Object.fromEntries(keys.map((key, index) => [key, prints[index] ?? null])))),
        ),
        switchMap((fingerprints) =>
          this.http
            .post('/api/sketch-cases', { product: this.product(), sketch: this.sketch(), fingerprints })
            .pipe(catchError(() => EMPTY)),
        ),
        tap(() => this.taken.emit()),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  private singlePrint(render: CaseRender) {
    try {
      return this.fingerprintOf(render);
    } catch {
      return null;
    }
  }
}
