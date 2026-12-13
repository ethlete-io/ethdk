import { ICONS_PART } from './foundations.mjs';
import { Component, computed, inject, input, ViewEncapsulation } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import * as sdk from '@ethlete/components';
import { BoardIcon, iconBoardOf, shownIconsOf, strokePxOf, strokeSummaryOf } from './icon-board.mjs';
import { PartSummary } from './sketch.types';

const BUILT_IN = new Set<string>(sdk.ET_BUILT_IN_ICON_NAMES);

const sdkIcons = Object.values(sdk as Record<string, unknown>).filter(
  (value): value is { name: string; data: string } =>
    !!value &&
    typeof value === 'object' &&
    typeof (value as { name?: unknown }).name === 'string' &&
    typeof (value as { data?: unknown }).data === 'string' &&
    BUILT_IN.has((value as { name: string }).name),
);

const uniqueByName = <T extends { name: string }>(icons: T[]) => [
  ...new Map(icons.map((icon) => [icon.name, icon])).values(),
];

const SIZES = [16, 20, 24];
const CONSTRUCTION_PX = 96;
const TEXT_SIZES = ['text-ui-sm', 'text-ui-md', 'text-ui-lg', 'text-ui-xl'];
const TEXT_ICON = 'et-calendar';

const linesOf = (grid: number) => {
  const step = grid > 48 ? grid / 16 : 1;

  return Array.from({ length: Math.round(grid / step) - 1 }, (_, index) => (index + 1) * step);
};

type ShownIcon = BoardIcon & { html: SafeHtml; strokePx: number | null; lines: number[] };

@Component({
  selector: 'et-icon-board',
  template: `
    @if (shown().length) {
      <section class="flex flex-col gap-space-2" data-icon-sizes>
        <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Größen</h3>
        <div class="grid grid-cols-[max-content_repeat(3,3.2rem)_max-content] items-center gap-x-space-4 gap-y-space-2">
          <span></span>
          @for (size of SIZES; track size) {
            <span class="text-ui-xs text-et-surface-text-muted tabular-nums">{{ size }}</span>
          }
          <span></span>
          @for (icon of shown(); track icon.name) {
            <span [attr.data-icon]="icon.name" class="font-code text-ui-xs text-et-surface-text-muted">
              {{ icon.name }}
            </span>
            @for (size of SIZES; track size) {
              <span
                [style.width.px]="size"
                [style.height.px]="size"
                [innerHTML]="icon.html"
                class="flex text-et-surface-text"
              ></span>
            }
            <span class="text-ui-xs text-et-surface-text-muted">
              @if (icon.own) {
                <span class="text-et-surface-text" data-icon-own>eigen</span>
              }
            </span>
          }
        </div>
      </section>
    }

    @if (board().unmatched.length) {
      <p class="m-0 max-w-120 text-ui-xs text-et-surface-text-muted" data-icon-unmatched>
        Ersetzt kein SDK-Icon: {{ unmatchedFiles() }}
      </p>
    }

    @if (drawn().length) {
      <section class="flex flex-col gap-space-2" data-icon-construction>
        <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Konstruktion</h3>
        <div class="flex max-w-240 flex-wrap gap-space-5">
          @for (icon of drawn(); track icon.name) {
            <div class="flex flex-col items-center gap-space-1">
              <div
                [style.width.px]="CONSTRUCTION_PX"
                [style.height.px]="CONSTRUCTION_PX"
                class="relative flex border border-et-surface-border"
              >
                <span [innerHTML]="icon.html" class="flex size-full text-et-surface-text"></span>
                <svg
                  [attr.viewBox]="'0 0 ' + icon.grid + ' ' + icon.grid"
                  class="pointer-events-none absolute inset-0 size-full text-et-surface-text-muted"
                  fill="none"
                  stroke="currentColor"
                  aria-hidden="true"
                >
                  <g class="opacity-20">
                    @for (at of icon.lines; track at) {
                      <path
                        [attr.d]="'M' + at + ' 0V' + icon.grid + 'M0 ' + at + 'H' + icon.grid"
                        vector-effect="non-scaling-stroke"
                      />
                    }
                  </g>
                  <g class="opacity-70" stroke-dasharray="4 3">
                    <path
                      [attr.d]="'M' + icon.grid / 2 + ' 0V' + icon.grid + 'M0 ' + icon.grid / 2 + 'H' + icon.grid"
                      vector-effect="non-scaling-stroke"
                    />
                    <rect
                      [attr.x]="icon.grid / 8"
                      [attr.y]="icon.grid / 8"
                      [attr.width]="(icon.grid * 3) / 4"
                      [attr.height]="(icon.grid * 3) / 4"
                      vector-effect="non-scaling-stroke"
                    />
                  </g>
                </svg>
              </div>
              <span class="font-code text-ui-xs text-et-surface-text-muted">{{ icon.name }}</span>
            </div>
          }
        </div>
      </section>

      <section class="flex flex-col gap-space-2" data-icon-stroke>
        <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Strichstärke</h3>
        @if (commonIcon(); as common) {
          <p class="m-0 text-ui-xs text-et-surface-text-muted">
            Jeder Strich viermal so dick wie bei 24 px. Oben der übliche, darunter jede Abweichung.
          </p>
          <div class="grid grid-cols-[max-content_10rem_max-content] items-center gap-x-space-4 gap-y-space-3">
            <span [innerHTML]="common.html" class="flex size-12 text-et-surface-text-muted"></span>
            <span [style.height.px]="(common.strokePx ?? 0) * 4" class="block bg-et-surface-text-muted"></span>
            <span class="text-ui-xs text-et-surface-text-muted tabular-nums">üblich · {{ common.strokePx }} px</span>
            @for (icon of outliers(); track icon.name) {
              <span [innerHTML]="icon.html" class="flex size-12 text-et-surface-text"></span>
              <span class="relative block">
                <span
                  [style.height.px]="(common.strokePx ?? 0) * 4"
                  class="absolute inset-x-0 top-1/2 block -translate-y-1/2 bg-et-surface-text-muted"
                ></span>
                <span
                  [style.height.px]="(icon.strokePx ?? 0) * 4"
                  class="relative block w-1/2 bg-et-surface-text"
                ></span>
              </span>
              <span class="text-ui-xs text-et-surface-text-muted tabular-nums" data-icon-stroke-outlier>
                <span class="font-code">{{ icon.name }}</span> · {{ icon.strokePx }} px
              </span>
            }
          </div>
        } @else {
          <p class="m-0 text-ui-xs text-et-surface-text-muted">Kein Icon hat einen Strich.</p>
        }
        @if (summary().filled.length) {
          <p class="m-0 max-w-120 text-ui-xs text-et-surface-text-muted" data-icon-filled>
            Gefüllt, ohne Strich: {{ summary().filled.length }} von {{ drawn().length }}
          </p>
        }
      </section>
    }

    @if (shown().length) {
      <section class="flex flex-col gap-space-2" data-icon-text>
        <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Ausrichtung zum Text</h3>
        <p class="m-0 text-ui-xs text-et-surface-text-muted">
          Linien: Versalhöhe und Grundlinie, gestrichelt die Icon-Box.
        </p>
        @if (textIcon(); as icon) {
          @for (size of TEXT_SIZES; track size) {
            <div [class]="size" class="flex items-center gap-space-4 py-space-1 text-et-surface-text [zoom:2.5]">
              <span class="isolate inline-flex items-center gap-[0.4em]">
                <span
                  [innerHTML]="icon.html"
                  class="flex size-[1em] outline-1 outline-offset-0 outline-et-surface-text-muted outline-dashed"
                ></span>
                <span
                  class="relative [text-box:trim-both_cap_alphabetic] before:absolute before:-right-[0.4em] before:-left-[1.8em] before:inset-y-0 before:-z-10 before:border-y before:border-et-surface-text-muted before:opacity-60"
                  >Termin buchen</span
                >
              </span>
              <span class="text-ui-xs text-et-surface-text-muted [zoom:0.4]">{{ size }}</span>
            </div>
          }
        }
      </section>
    }

    <details data-icon-lookup>
      <summary class="cursor-pointer text-ui-sm text-et-surface-text-muted">
        Alle SDK-Icons zum Nachschlagen ({{ icons().length }})
      </summary>
      <div class="mt-space-3 flex max-w-240 flex-wrap gap-space-4">
        @for (icon of icons(); track icon.name) {
          <div [attr.data-icon-lookup-name]="icon.name" class="flex w-24 flex-col items-center gap-space-1">
            <span [innerHTML]="icon.html" class="flex size-6 text-et-surface-text"></span>
            <span class="font-code text-ui-xs break-all text-center text-et-surface-text-muted">{{ icon.name }}</span>
          </div>
        }
      </div>
    </details>
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'mb-space-4 flex flex-col gap-space-6',
    'data-icon-board': '',
  },
})
export class IconBoardComponent {
  private sanitizer = inject(DomSanitizer);

  public part = input.required<PartSummary>();

  protected readonly SIZES = SIZES;
  protected readonly CONSTRUCTION_PX = CONSTRUCTION_PX;
  protected readonly TEXT_SIZES = TEXT_SIZES;

  protected board = computed(() => iconBoardOf(uniqueByName(sdkIcons), this.part().iconOverrides ?? []));

  protected icons = computed<ShownIcon[]>(() =>
    this.board().icons.map((icon) => ({
      ...icon,
      html: this.sanitizer.bypassSecurityTrustHtml(icon.svg),
      strokePx: strokePxOf(icon),
      lines: linesOf(icon.grid),
    })),
  );

  private split = computed(() => shownIconsOf(this.board().icons, this.part().iconUse ?? []));

  protected summary = computed(() => strokeSummaryOf(this.split().drawn));

  protected shown = computed(() => {
    const names = new Set(this.split().shown.map(({ name }) => name));

    return this.icons().filter(({ name }) => names.has(name));
  });

  protected drawn = computed(() => {
    const names = new Set(this.split().drawn.map(({ name }) => name));

    return this.icons().filter(({ name }) => names.has(name));
  });

  protected outliers = computed(() => {
    const names = new Set(this.summary().strokeOutliers.map(({ name }) => name));

    return this.drawn().filter(({ name }) => names.has(name));
  });

  protected textIcon = computed(() => this.shown().find(({ name }) => name === TEXT_ICON) ?? this.shown()[0] ?? null);

  protected commonIcon = computed(() => {
    const common = this.summary().commonStroke;

    return common === null ? null : (this.drawn().find(({ strokePx }) => strokePx === common) ?? null);
  });

  protected unmatchedFiles = computed(() =>
    this.board()
      .unmatched.map((name) => `${name}.svg`)
      .join(', '),
  );
}

export const isIconFoundation = (part: Pick<PartSummary, 'part'>) => part.part === ICONS_PART;
