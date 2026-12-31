import { Component, DestroyRef, inject, input, signal, ViewEncapsulation } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  BUTTON_IMPORTS,
  FORM_FIELD_IMPORTS,
  ICON_IMPORTS,
  IconDefinition,
  INPUT_IMPORTS,
  KBD_PLATFORM,
  kbdKeyLabel,
  parseKbdKeys,
  provideIcons,
  TOGGLETIP_IMPORTS,
  TOOLTIP_IMPORTS,
} from '@ethlete/components';
import { merge, Observable, Subject, switchMap, tap, timer } from 'rxjs';
import { injectStudioBridge } from './studio-bridge';
import { FaultPlace } from './studio-state';

const SAID_MS = 2500;

const FLAG_ICON: IconDefinition = {
  name: 'studio-flag',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M5 21V4M5 4.5c4-2 8 2 14 0v10c-6 2-10-2-14 0" /></svg>`,
};

@Component({
  selector: 'et-fault-bag',
  template: `
    <button
      [etTooltip]="TOOLTIP"
      [size]="size()"
      (click)="pressed$.next()"
      et-icon-button
      type="button"
      aria-label="Fehler melden"
      variant="transparent"
      color="surface"
      placement="bottom"
    >
      <i etIcon="studio-flag"></i>
    </button>
    <span
      class="pointer-events-none absolute top-1/2 right-full -translate-y-1/2 rounded bg-et-surface-background px-2 text-sm whitespace-nowrap empty:hidden"
      aria-live="polite"
      >{{ said() }}</span
    >
    <span
      [etToggletip]="field"
      [etToggletipOpen]="fault() !== null"
      (etToggletipOpenChange)="$event || keep()"
      class="pointer-events-none absolute inset-0"
      etToggletipAriaLabel="Fehler melden"
      placement="bottom"
    ></span>
    <ng-template #field>
      <et-form-field size="sm">
        <et-label>Was ist passiert?</et-label>
        <et-input
          [(value)]="text"
          (keydown.enter)="keepOnEnter($event)"
          (keydown.escape)="$event.stopPropagation(); drop()"
        />
      </et-form-field>
    </ng-template>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, FORM_FIELD_IMPORTS, ICON_IMPORTS, INPUT_IMPORTS, TOGGLETIP_IMPORTS, TOOLTIP_IMPORTS],
  providers: [provideIcons(FLAG_ICON)],
  host: { class: 'relative inline-flex' },
})
export class FaultBagComponent {
  private bridge = injectStudioBridge();
  private platform = inject(KBD_PLATFORM);
  public where = input.required<() => FaultPlace>();
  public size = input<'xs' | 'sm'>('sm');

  protected readonly TOOLTIP = `Fehler melden (${parseKbdKeys('mod+shift+f')
    .map((key) => kbdKeyLabel(key, this.platform))
    .join(this.platform === 'apple' ? '' : '+')})`;
  protected text = signal('');
  protected fault = signal<Promise<string> | null>(null);
  protected said = signal<string | null>(null);
  protected pressed$ = new Subject<void>();
  private say$ = new Subject<string>();

  constructor() {
    const key$ = new Observable<void>((subscriber) => this.bridge.fault?.onKey(() => subscriber.next()));
    merge(this.pressed$, key$)
      .pipe(
        tap(() => this.press()),
        takeUntilDestroyed(),
      )
      .subscribe();
    this.say$
      .pipe(
        tap((words) => this.said.set(words)),
        switchMap(() => timer(SAID_MS)),
        tap(() => this.said.set(null)),
        takeUntilDestroyed(),
      )
      .subscribe();
    inject(DestroyRef).onDestroy(() => this.keep());
  }

  protected keepOnEnter(event: Event) {
    if (event instanceof KeyboardEvent && !event.isComposing) this.keep();
  }

  protected keep() {
    const fault = this.fault();
    if (!fault) return;
    const text = this.text();
    this.fault.set(null);
    this.text.set('');
    fault.then(
      (id) =>
        this.bridge.fault?.keep(id, text.trim()).then(
          () => this.say$.next('Festgehalten'),
          () => {
            this.fault.set(fault);
            this.text.set(text);
            this.say$.next('Nicht gespeichert');
          },
        ),
      () => this.text.set(text),
    );
  }

  protected drop() {
    const fault = this.fault();
    this.fault.set(null);
    this.text.set('');
    fault?.then(
      (id) => this.bridge.fault?.drop(id),
      () => undefined,
    );
  }

  private press() {
    if (this.fault()) return;
    const fault = this.bridge.fault?.press(this.place()) ?? Promise.reject(new Error('no Studio app'));
    this.fault.set(fault);
    fault.catch((error) => {
      console.error(error);
      if (this.fault() === fault) this.fault.set(null);
      this.say$.next('Nicht festgehalten');
    });
  }

  private place(): FaultPlace {
    try {
      return this.where()();
    } catch (error) {
      return { productId: null, unread: String(error) };
    }
  }
}
