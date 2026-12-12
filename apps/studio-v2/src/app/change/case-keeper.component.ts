import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, filter, switchMap, tap } from 'rxjs';
import {
  Component,
  computed,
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
import { CaseRender, injectCaseFingerprint, injectCaseFingerprints } from './case-fingerprint';
import { changeCaseListOf } from './change-case-list.mjs';

/**
 * Renders every case of a ready or checking sketch's merging direction off screen and sends their fingerprints to
 * Studio: a ready sketch keeps them as its base, a checking sketch is compared against that base.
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
  private fingerprintsOf = injectCaseFingerprints();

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

  private fingerprints = computed(() => {
    const probe = this.probe().nativeElement;
    const widths = this.widthList();
    const failed = !!this.loaded.error();
    if (!failed && !this.loaded.hasValue()) return null;

    const loaded = failed ? null : this.loaded.value();

    return untracked(() => {
      const items = changeCaseListOf(switchCombinationsOf(loaded?.switches ?? {}), null, widths, null, (values) =>
        switchLabelOf(values, sampleCaseLabelOf),
      );
      if (!loaded) return Object.fromEntries(items.map(({ key }) => [key, null]));

      const scale = this.direction().scale;
      const renders = items.map(({ values, width }) => ({ probe, loaded, values, width, scale }));
      const prints = this.batchPrints(renders);

      return Object.fromEntries(
        renders.map((render, index) => [items[index]?.key, prints ? prints[index] : this.singlePrint(render)]),
      );
    });
  });

  constructor() {
    toObservable(this.fingerprints)
      .pipe(
        filter((fingerprints) => fingerprints !== null),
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

  private batchPrints(renders: CaseRender[]) {
    try {
      return this.fingerprintsOf(renders);
    } catch {
      return null;
    }
  }

  private singlePrint(render: CaseRender) {
    try {
      return this.fingerprintOf(render);
    } catch {
      return null;
    }
  }
}
