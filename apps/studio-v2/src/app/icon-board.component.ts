import { Component, computed, inject, input, ViewEncapsulation } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import * as sdk from '@ethlete/components';
import { BoardIcon, iconBoardOf, strokePxOf } from './icon-board.mjs';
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
const ALIGNMENT_ICONS = ['et-check', 'et-chevron', 'et-calendar', 'et-circle-info'];

const linesOf = (grid: number) => {
  const step = grid > 48 ? grid / 16 : 1;

  return Array.from({ length: Math.round(grid / step) - 1 }, (_, index) => (index + 1) * step);
};

type ShownIcon = BoardIcon & { html: SafeHtml; strokePx: number | null; lines: number[] };

@Component({
  selector: 'et-icon-board',
  template: `
    <section class="flex flex-col gap-space-2" data-icon-sizes>
      <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Größen</h3>
      <div class="grid grid-cols-[max-content_repeat(3,3.2rem)_max-content] items-center gap-x-space-4 gap-y-space-2">
        <span></span>
        @for (size of SIZES; track size) {
          <span class="text-ui-xs text-et-surface-text-muted tabular-nums">{{ size }}</span>
        }
        <span></span>
        @for (icon of icons(); track icon.name) {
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
      @if (board().unmatched.length) {
        <p class="m-0 max-w-120 text-ui-xs text-et-surface-text-muted" data-icon-unmatched>
          Ersetzt kein SDK-Icon: {{ unmatchedFiles() }}
        </p>
      }
    </section>

    <section class="flex flex-col gap-space-2" data-icon-construction>
      <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Konstruktion</h3>
      <div class="flex max-w-240 flex-wrap gap-space-5">
        @for (icon of icons(); track icon.name) {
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
      <p class="m-0 text-ui-xs text-et-surface-text-muted">
        @if (board().commonStroke === null) {
          Kein Icon hat einen Strich.
        } @else {
          Üblich: {{ board().commonStroke }} px bei 24 px
        }
      </p>
      @for (icon of outliers(); track icon.name) {
        <p class="m-0 text-ui-xs text-et-surface-text" data-icon-stroke-outlier>
          {{ icon.name }}: {{ icon.strokePx }} px
        </p>
      }
      @if (board().filled.length) {
        <p class="m-0 max-w-120 text-ui-xs text-et-surface-text-muted" data-icon-filled>
          Gefüllt, ohne Strich: {{ board().filled.length }} von {{ icons().length }}
        </p>
      }
    </section>

    <section class="flex flex-col gap-space-2" data-icon-text>
      <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Ausrichtung zum Text</h3>
      @for (size of TEXT_SIZES; track size) {
        <div [class]="size" class="flex items-center gap-space-3 text-et-surface-text">
          @for (icon of alignmentIcons(); track icon.name) {
            <span class="inline-flex items-center gap-space-1">
              <span [innerHTML]="icon.html" class="flex size-[1em] outline outline-et-surface-border"></span>
              <span class="outline outline-et-surface-border [text-box:trim-both_cap_alphabetic]">Text</span>
            </span>
          }
          <span class="text-ui-xs text-et-surface-text-muted">{{ size }}</span>
        </div>
      }
    </section>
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

  protected outliers = computed(() => {
    const names = new Set(this.board().strokeOutliers.map(({ name }) => name));

    return this.icons().filter(({ name }) => names.has(name));
  });

  protected alignmentIcons = computed(() => this.icons().filter(({ name }) => ALIGNMENT_ICONS.includes(name)));

  protected unmatchedFiles = computed(() =>
    this.board()
      .unmatched.map((name) => `${name}.svg`)
      .join(', '),
  );
}

export const isIconFoundation = (part: Pick<PartSummary, 'part'>) => part.part === 'foundations/icons';
