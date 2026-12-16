import { Component, input, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { ProvideColorDirective, ProvideSurfaceDirective } from '@ethlete/core';
import { Mood, SAMPLE_BRAND } from './guide.data';

@Component({
  selector: 'et-mood-site',
  template: `
    <div
      [etProvideSurface]="mood()?.surface ?? null"
      [etProvideColor]="mood()?.id"
      [class]="mood()?.bodyFont ?? ''"
      [class.grayscale]="!mood()"
      [class.opacity-60]="!mood()"
      [class.px-8]="device() === 'desktop'"
      [class.px-5]="device() === 'phone'"
      class="flex h-full flex-col gap-6 bg-et-surface-background py-6 text-et-surface-text"
    >
      <div class="flex items-center justify-between">
        <span [class]="mood()?.headingFont ?? ''" class="text-xl font-extrabold text-et-tone-text">{{
          BRAND.name
        }}</span>
        @if (device() === 'desktop') {
          <div class="flex gap-5 text-sm text-et-surface-text-muted">
            @for (item of BRAND.nav; track item) {
              <span>{{ item }}</span>
            }
          </div>
        } @else {
          <span class="flex w-5 flex-col gap-1">
            @for (item of BRAND.nav; track item) {
              <span class="h-0.5 rounded-full bg-et-surface-text-muted"></span>
            }
          </span>
        }
      </div>
      <div [class]="device() === 'desktop' ? 'grid grid-cols-[3fr_2fr] items-center gap-8' : 'flex flex-col gap-5'">
        <div class="flex flex-col items-start gap-3">
          <span [class]="mood()?.headingFont ?? ''" class="text-2xl font-extrabold">{{ BRAND.headline }}</span>
          <span class="text-sm">{{ BRAND.lead }}</span>
          <button et-button type="button" size="sm" tabindex="-1">{{ BRAND.action }}</button>
        </div>
        <div
          [class]="device() === 'desktop' ? 'aspect-[4/3]' : 'aspect-video'"
          class="rounded-2xl bg-et-tone-fill"
        ></div>
      </div>
      <div [class.grid-cols-3]="device() === 'desktop'" class="grid gap-4">
        @for (card of BRAND.cards; track card.title) {
          <div
            [etProvideSurface]="mood()?.cardSurface ?? 'dark-elevated'"
            class="flex flex-col gap-1 rounded-xl border border-et-surface-border bg-et-surface-background p-4 text-et-surface-text"
          >
            <span [class]="mood()?.headingFont ?? ''" class="text-base font-bold text-et-tone-text">{{
              card.title
            }}</span>
            <span class="text-xs text-et-surface-text-muted">{{ card.text }}</span>
          </div>
        }
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, ProvideColorDirective, ProvideSurfaceDirective],
  host: { class: 'block h-full' },
})
export class MoodSiteComponent {
  public mood = input<Mood | null>(null);
  public device = input<'desktop' | 'phone'>('desktop');

  protected readonly BRAND = SAMPLE_BRAND;
}
