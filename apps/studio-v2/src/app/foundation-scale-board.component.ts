import { Component, input, signal, ViewEncapsulation } from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { AVATAR_IMPORTS, ButtonComponent, CARD_IMPORTS, FORM_FIELD_IMPORTS, INPUT_IMPORTS } from '@ethlete/components';
import { scaleBoardOf } from './foundation-board.mjs';

export type ScaleBoard = ReturnType<typeof scaleBoardOf>;

@Component({
  selector: 'et-foundation-scale-board',
  template: `
    @if (board().spacing; as spacing) {
      <section class="flex flex-col gap-space-4" data-board-spacing>
        <h3 class="m-0 text-ui-lg font-ui-medium text-et-surface-text">
          Abstand · {{ spacing.value
          }}{{ spacing.unitPx && spacing.unitPx !== spacing.value ? ' = ' + spacing.unitPx : '' }}
        </h3>
        <div
          class="@container grid grid-cols-[repeat(auto-fill,minmax(min(100%,42rem),1fr))] gap-x-space-6 gap-y-space-4"
        >
          @for (bar of spacing.bars; track $index) {
            <figure
              class="m-0 flex min-w-0 flex-col items-start gap-x-space-4 gap-y-space-1 @min-[42rem]:flex-row @min-[42rem]:flex-wrap @min-[42rem]:items-center"
              data-board-spacing-step
            >
              <figcaption class="flex w-28 shrink-0 flex-col text-ui-xs text-et-surface-text-muted tabular-nums">
                <span>×{{ bar.factor }}</span>
                <span>{{ bar.px ?? bar.length }}</span>
                @if (uses()[bar.factor]; as count) {
                  <span data-board-spacing-uses>{{ count }}× im Teil genutzt</span>
                }
              </figcaption>
              <div class="flex max-w-full min-w-0 items-stretch">
                <button class="shrink-0" et-button size="sm" type="button">Abspielen</button>
                <span
                  [style.width]="bar.length"
                  class="min-w-0 shrink border-x border-dashed border-(--et-tone-fill-rest) bg-[color-mix(in_srgb,var(--et-tone-fill-rest)_20%,transparent)]"
                  data-board-spacing-gap
                ></span>
                <button class="shrink-0" et-button variant="outline" size="sm" type="button">Merken</button>
              </div>
            </figure>
          }
        </div>
      </section>
    }
    @if (board().radius.length) {
      <section class="flex flex-col gap-space-4" data-board-radius>
        <h3 class="m-0 text-ui-lg font-ui-medium text-et-surface-text">Radius</h3>
        <div class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] items-start gap-space-6">
          @for (radius of board().radius; track radius.step) {
            <figure [style]="radius.vars" class="m-0 flex min-w-0 flex-col gap-space-3" data-board-radius-step>
              <figcaption class="text-ui-sm text-et-surface-text-muted tabular-nums">
                {{ radius.step }} · {{ radius.label }}
              </figcaption>
              <span class="flex">
                <button et-button type="button" data-board-radius-part="button">Speichern</button>
              </span>
              <et-form-field labelMode="static" data-board-radius-part="field">
                <et-label>Name</et-label>
                <et-input [formField]="exampleForm.name" />
              </et-form-field>
              <et-card data-board-radius-part="card">
                <p class="m-0 text-ui-sm">Erster Eintrag</p>
              </et-card>
              <span class="flex gap-space-2" data-board-radius-part="avatar">
                <et-avatar name="Ada Lovelace" size="lg" />
                <et-avatar name="Ada Lovelace" size="lg" shape="square" />
              </span>
            </figure>
          }
        </div>
      </section>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [AVATAR_IMPORTS, ButtonComponent, CARD_IMPORTS, FORM_FIELD_IMPORTS, FormField, INPUT_IMPORTS],
  host: {
    class:
      'flex flex-col gap-space-7 [--et-tone-fill-rest:var(--et-theme-color-primary-solid,var(--board-tone))] [--et-tone-text-rest:var(--et-theme-color-ink-solid,var(--board-text-tone))] [--et-tone-text:var(--et-theme-color-ink-solid,var(--board-text-tone))] [--et-tone-on-fill:var(--et-theme-color-on-primary-solid,var(--board-on-tone))]',
  },
})
export class FoundationScaleBoardComponent {
  public board = input.required<ScaleBoard>();
  public uses = input<Record<number, number>>({});

  protected exampleForm = form(signal({ name: '' }));
}
