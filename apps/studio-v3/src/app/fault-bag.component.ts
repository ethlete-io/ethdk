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
import { defineRootProvider, toInjectFn } from '@ethlete/core';
import { merge, Observable, Subject, switchMap, tap, timer } from 'rxjs';
import { injectStudioBridge } from './studio-bridge';
import { FaultPlace } from './studio-state';

const SAID_MS = 2500;

const FLAG_ICON: IconDefinition = {
  name: 'studio-flag',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M5 21V4M5 4.5c4-2 8 2 14 0v10c-6 2-10-2-14 0" /></svg>`,
};

const STOP_ICON: IconDefinition = {
  name: 'studio-stop',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" /></svg>`,
};

// The button stands in more than one view, a recording and its sentence outlive the one they started in.
const FAULT_DRAFT_DEF = /* @__PURE__ */ defineRootProvider(
  () => ({
    text: signal(''),
    fault: signal<Promise<string> | null>(null),
    recording: signal<Promise<void> | null>(null),
    isTraced: signal(false),
  }),
  { name: 'fault draft' },
);
const injectFaultDraft = /* @__PURE__ */ toInjectFn(FAULT_DRAFT_DEF);

@Component({
  selector: 'et-fault-bag',
  template: `
    <button
      [etTooltip]="draft.recording() ? STOP_TOOLTIP : TOOLTIP"
      [size]="size()"
      [attr.aria-label]="draft.recording() ? 'Aufnahme beenden' : 'Fehler melden'"
      (click)="pressed$.next()"
      et-icon-button
      type="button"
      variant="transparent"
      color="surface"
      placement="bottom"
    >
      <i [etIcon]="draft.recording() ? 'studio-stop' : 'studio-flag'"></i>
    </button>
    <span
      class="pointer-events-none absolute top-1/2 right-full -translate-y-1/2 rounded bg-et-surface-background px-2 text-sm whitespace-nowrap empty:hidden"
      aria-live="polite"
      >{{ said() }}</span
    >
    <span
      [etToggletip]="field"
      [etToggletipOpen]="draft.fault() !== null"
      (etToggletipOpenChange)="$event || keep()"
      class="pointer-events-none absolute inset-0"
      etToggletipAriaLabel="Fehler melden"
      placement="bottom"
    ></span>
    <ng-template #field>
      <div class="flex items-end gap-2">
        <et-form-field class="min-w-59.5 grow" size="sm">
          <et-label>Was ist passiert?</et-label>
          <et-input
            [(value)]="draft.text"
            (keydown.enter)="keepOnEnter($event)"
            (keydown.escape)="$event.stopPropagation(); drop()"
          />
        </et-form-field>
        @if (!draft.isTraced()) {
          <button
            (click)="record()"
            (keydown.escape)="$event.stopPropagation(); drop()"
            et-button
            type="button"
            size="sm"
            variant="transparent"
            color="surface"
          >
            Aufnehmen
          </button>
        }
      </div>
    </ng-template>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, FORM_FIELD_IMPORTS, ICON_IMPORTS, INPUT_IMPORTS, TOGGLETIP_IMPORTS, TOOLTIP_IMPORTS],
  providers: [provideIcons(FLAG_ICON, STOP_ICON)],
  host: { class: 'relative inline-flex' },
})
export class FaultBagComponent {
  private bridge = injectStudioBridge();
  private platform = inject(KBD_PLATFORM);
  protected draft = injectFaultDraft();
  public where = input.required<() => FaultPlace>();
  public size = input<'xs' | 'sm'>('sm');

  private readonly KEYS = parseKbdKeys('mod+shift+f')
    .map((key) => kbdKeyLabel(key, this.platform))
    .join(this.platform === 'apple' ? '' : '+');
  protected readonly TOOLTIP = `Fehler melden (${this.KEYS})`;
  protected readonly STOP_TOOLTIP = `Aufnahme beenden (${this.KEYS})`;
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
    const fault = this.draft.fault();
    if (!fault) return;
    const text = this.draft.text();
    this.draft.fault.set(null);
    this.draft.text.set('');
    fault.then(
      (id) =>
        this.bridge.fault?.keep(id, text.trim()).then(
          () => this.say$.next('Festgehalten'),
          () => {
            this.draft.fault.set(fault);
            this.draft.text.set(text);
            this.say$.next('Nicht gespeichert');
          },
        ),
      () => this.draft.text.set(text),
    );
  }

  protected drop() {
    const fault = this.draft.fault();
    this.draft.fault.set(null);
    this.draft.text.set('');
    fault?.then(
      (id) => this.bridge.fault?.drop(id),
      () => undefined,
    );
  }

  protected record() {
    const pressed = this.draft.fault();
    const bridge = this.bridge.fault;
    if (!pressed || !bridge) return;
    this.draft.fault.set(null);
    const recording = pressed.then((id) => bridge.record(id, this.draft.text().trim()));
    this.draft.recording.set(recording);
    recording.catch((error) => {
      console.error(error);
      if (this.draft.recording() !== recording) return;
      this.draft.recording.set(null);
      this.draft.fault.set(pressed);
      this.say$.next('Keine Aufnahme');
    });
  }

  private press() {
    if (this.draft.fault()) return;
    const recording = this.draft.recording();
    const bridge = this.bridge.fault;
    const place = this.place();
    const fault =
      (recording ? bridge && recording.then(() => bridge.stop(place)) : bridge?.press(place)) ??
      Promise.reject(new Error('no Studio app'));
    this.draft.recording.set(null);
    this.draft.isTraced.set(recording !== null);
    this.draft.fault.set(fault);
    fault.catch((error) => {
      console.error(error);
      if (this.draft.fault() === fault) this.draft.fault.set(null);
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
