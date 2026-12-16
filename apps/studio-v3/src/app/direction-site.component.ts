import { Component, computed, input, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { directionStyleOf, headingFontOf } from './direction-theme';
import { Direction } from './studio-bridge';

@Component({
  selector: 'et-direction-site',
  template: `
    <div
      [style]="themeStyle()"
      class="et-color--inherited et-surface--direction flex h-full flex-col gap-10 bg-et-surface-background px-14 py-10 text-et-surface-text"
    >
      <div class="flex items-center gap-6">
        <span [style.font-family]="headingFont()" class="text-xl font-bold text-et-tone-text">{{
          direction().sample.brand
        }}</span>
        <span class="ml-auto text-sm text-et-surface-text-muted">Angebot</span>
        <span class="text-sm text-et-surface-text-muted">Über uns</span>
        <span class="text-sm text-et-surface-text-muted">Kontakt</span>
      </div>
      <div class="flex max-w-2xl flex-col items-start gap-4">
        <span [style.font-family]="headingFont()" class="text-[4.4rem] leading-[1.1] font-bold">{{
          direction().sample.headline
        }}</span>
        <span class="text-lg text-et-surface-text-muted">{{ direction().sample.subline }}</span>
        <button class="pointer-events-none mt-2" et-button type="button" tabindex="-1">
          {{ direction().sample.button }}
        </button>
      </div>
      <div class="mt-auto grid grid-cols-3 gap-5">
        @for (card of direction().sample.cards; track $index) {
          <div
            [style.border-radius.px]="direction().radius"
            class="flex flex-col gap-1.5 border border-et-surface-border bg-et-surface-next-background p-5"
          >
            <span [style.font-family]="headingFont()" class="text-lg font-semibold">{{ card.title }}</span>
            <span class="text-sm text-et-surface-text-muted">{{ card.text }}</span>
          </div>
        }
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
  host: { class: 'block h-full' },
})
export class DirectionSiteComponent {
  public direction = input.required<Direction>();

  protected themeStyle = computed(() => directionStyleOf(this.direction()));
  protected headingFont = computed(() => headingFontOf(this.direction()));
}
