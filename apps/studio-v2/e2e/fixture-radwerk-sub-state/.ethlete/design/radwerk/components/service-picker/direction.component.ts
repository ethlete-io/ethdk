import { Component, computed, input, model } from '@angular/core';
import { CheckboxComponent } from '@ethlete/components';
import type { Service } from '@samples';

@Component({
  selector: 'et-radwerk-service-picker',
  template: `
    <div class="flex flex-col gap-3 text-surface-text">
      <div class="grid gap-2 @[520px]:grid-cols-2">
        @for (s of services(); track s.name) {
          <div
            [class.border-surface-border]="!istGewaehlt(s)"
            [class.border-tone-fill]="istGewaehlt(s)"
            [class.option-on]="istGewaehlt(s)"
            (click)="umschalten(s)"
            class="tile flex cursor-pointer items-center gap-3 rounded-md border px-4 py-3 hover:border-tone-fill"
          >
            <et-checkbox [checked]="istGewaehlt(s)" [attr.aria-label]="s.name" />
            <span class="flex flex-1 flex-col">
              <span class="text-[16px] font-medium">{{ s.name }}</span>
              <span class="text-[13px] text-surface-text-muted">ca. {{ s.minutes }} Min.</span>
            </span>
            <span class="text-[16px] font-semibold tabular-nums">{{ s.price }}</span>
          </div>
        }
      </div>
      <p class="flex items-baseline justify-end gap-2 text-[15px] text-surface-text-muted">
        Summe <strong class="text-[18px] text-surface-text tabular-nums">{{ summe() }} €</strong>
      </p>
    </div>
  `,
  imports: [CheckboxComponent],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      font-family: var(--et-font-family), sans-serif;
    }
    .option-on {
      background: color-mix(in srgb, var(--et-tone-fill) 8%, var(--et-surface-next-background));
    }
    .tile:hover {
      background: color-mix(in srgb, var(--et-tone-fill) 5%, var(--et-surface-next-background));
    }
    .tile:has(:focus-visible) {
      outline: 2px solid var(--et-tone-fill);
      outline-offset: 2px;
    }
  `,
})
export class ServicePicker {
  /** Die Leistungen der Werkstatt mit Preis und Dauer. */
  readonly services = input.required<Service[]>();
  /** Namen der angekreuzten Leistungen. */
  readonly selected = model<string[]>(['Inspektion', 'Bremsen']);

  readonly summe = computed(() =>
    this.services()
      .filter((s) => this.selected().includes(s.name))
      .reduce((sum, s) => sum + Number.parseInt(s.price, 10), 0),
  );

  istGewaehlt(s: Service): boolean {
    return this.selected().includes(s.name);
  }

  umschalten(s: Service): void {
    this.selected.update((list) => (list.includes(s.name) ? list.filter((n) => n !== s.name) : [...list, s.name]));
  }
}

export const switches = {} as const;

@Component({
  selector: 'et-radwerk-service-picker-board',
  template: `
    <div class="bg-surface-next-background p-6">
      <et-radwerk-service-picker [services]="services()" />
    </div>
  `,
  imports: [ServicePicker],
})
export default class DirectionComponent {
  readonly services = input.required<Service[]>();
}
