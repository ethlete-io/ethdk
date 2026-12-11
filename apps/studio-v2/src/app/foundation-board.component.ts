import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, resource, ViewEncapsulation } from '@angular/core';
import {
  CloseSurfaceLevels,
  closeSurfaceLevelsOf,
  SURFACE_LEVEL_MIN_DELTA_E,
  SurfaceLevel,
} from '@ethlete/studio/surface-levels';
import {
  BOARD_ROLE_LABELS,
  colourBoardOf,
  ContrastFinding,
  contrastFindingsOf,
  ContrastThemes,
} from '@ethlete/studio/theme-contrast';
import { loadPartThemes } from './direction-themes';
import { scaleBoardOf } from './foundation-board.mjs';
import { PartSummary } from './sketch.types';

const isFontVar = (name: string) => name.startsWith('--et-font-family');

/** The part's own `--et-spacing` and `--et-radius-*` values; fonts stay in its drawing, which shows the sizes too. */
export const ownBoardScaleOf = (part: PartSummary) =>
  Object.fromEntries(Object.entries(part.ownScale ?? {}).filter(([name]) => !isFontVar(name)));

/** True when a foundations part has tokens for a board: its own theme export or its own scale values. */
export const hasFoundationBoard = (part: PartSummary) =>
  part.part.startsWith('foundations/') && (!!ownThemeEntryOf(part) || !!Object.keys(ownBoardScaleOf(part)).length);

export const ownThemeEntryOf = (part: PartSummary) =>
  part.themes.find((entry) => entry.split('?')[0] === part.entry) ?? null;

@Component({
  selector: 'et-foundation-board',
  template: `
    <ng-template #pairRow let-pair>
      <div class="flex items-center gap-space-3" data-board-pair>
        <div
          [style.background-color]="pair.background"
          [style.color]="pair.text"
          class="flex h-12 w-56 items-center rounded-sm px-space-3 text-ui-md shadow-[0_0_0_1px_var(--et-surface-border)]"
        >
          {{ pair.label }}
        </div>
        <span class="w-28 shrink-0 text-ui-xs text-et-surface-text-muted tabular-nums" data-board-ratio>
          @if (pair.ratio === null) {
            keine Kontrastzahl
          } @else {
            {{ pair.ratio }} : 1{{ pair.note ? ' · ' + pair.note : '' }}
          }
        </span>
      </div>
    </ng-template>

    @if (closeLevels().length) {
      <section class="col-span-full flex flex-col gap-space-2" role="status" data-board-surface-levels>
        <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Flächenstufen zu ähnlich</h3>
        @for (close of closeLevels(); track close.lower.name) {
          <p class="m-0 text-ui-sm text-et-surface-text-muted" data-board-surface-level>{{ close.line }}</p>
        }
      </section>
    }
    @if (contrast().length) {
      <section class="col-span-full flex flex-col gap-space-2" role="status" data-board-contrast>
        <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Kontrast unter WCAG AA</h3>
        @for (finding of contrast(); track finding.line) {
          <p class="m-0 text-ui-sm text-et-surface-text-muted" data-board-contrast-finding>{{ finding.line }}</p>
        }
      </section>
    }
    @if (colours(); as board) {
      @for (surface of board.surfaces; track surface.name) {
        <section class="flex shrink-0 flex-col gap-space-2" data-board-surface>
          <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">{{ surface.name }}</h3>
          @for (pair of surface.pairs; track pair.label) {
            <ng-container *ngTemplateOutlet="pairRow; context: { $implicit: pair }" />
          }
        </section>
      }
      @for (accent of board.accents; track accent.name) {
        <section class="flex shrink-0 flex-col gap-space-2" data-board-accent>
          <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Akzent {{ accent.name }}</h3>
          <ng-container *ngTemplateOutlet="pairRow; context: { $implicit: accent.fill }" />
          @for (pair of accent.asText; track pair.label) {
            <ng-container *ngTemplateOutlet="pairRow; context: { $implicit: pair }" />
          }
        </section>
      }
    }
    @if (scale(); as board) {
      @if (board.spacing; as spacing) {
        <section class="flex shrink-0 flex-col gap-space-2" data-board-spacing>
          <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Abstand · {{ spacing.value }}</h3>
          @for (bar of spacing.bars; track $index) {
            <div class="flex items-center gap-space-3">
              <span class="w-8 text-ui-xs text-et-surface-text-muted tabular-nums">×{{ bar.factor }}</span>
              <div [style.width]="bar.length" class="h-2 shrink-0 rounded-full bg-et-surface-text-muted"></div>
              <span class="text-ui-xs text-et-surface-text-muted tabular-nums">{{ bar.px ?? bar.length }}</span>
            </div>
          }
        </section>
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [NgTemplateOutlet],
  host: {
    class: 'mb-space-4 grid grid-cols-[repeat(3,max-content)] items-start gap-x-space-8 gap-y-space-6',
    'data-foundation-board': '',
  },
})
export class FoundationBoardComponent {
  private document = inject(DOCUMENT);

  public part = input.required<PartSummary>();

  private themes = resource({
    params: () => {
      const entry = ownThemeEntryOf(this.part());

      return entry ? [entry] : undefined;
    },
    loader: ({ params }) => loadPartThemes(params),
  });

  protected colours = computed(() => {
    const themes = this.themes.hasValue() ? this.themes.value() : null;

    return themes ? colourBoardOf(themes as ContrastThemes) : null;
  });

  protected contrast = computed(() => {
    const themes = this.themes.hasValue() ? this.themes.value() : null;

    return themes
      ? contrastFindingsOf(themes as ContrastThemes, { placed: this.part().placedColorPairs ?? [] }).map((finding) => ({
          ...finding,
          line: contrastLineOf(finding),
        }))
      : [];
  });

  protected closeLevels = computed(() => {
    const themes = this.themes.hasValue() ? this.themes.value() : null;

    return closeSurfaceLevelsOf((themes as { surfaceThemes?: SurfaceLevel[] } | null)?.surfaceThemes ?? []).map(
      (close) => ({ ...close, line: closeLevelLineOf(close) }),
    );
  });

  protected scale = computed(() => {
    const part = this.part();
    const own = ownBoardScaleOf(part);

    return Object.keys(own).length
      ? scaleBoardOf(
          own,
          Number.parseFloat(getComputedStyle(this.document.documentElement).fontSize) || 16,
          part.spacingFactors,
        )
      : null;
  });
}

const deltaOf = (deltaE: number) => deltaE.toFixed(2).replace('.', ',');

const closeLevelLineOf = ({ type, lower, upper, deltaE, borderDeltaE }: CloseSurfaceLevels) =>
  `${upper.name} (Stufe ${upper.elevation}) auf ${lower.name} (Stufe ${lower.elevation}, ${type}): Hintergrund ` +
  (deltaE === 0 ? 'gleich (ΔE 0)' : `ΔE ${deltaOf(deltaE)}`) +
  (borderDeltaE === null
    ? ''
    : borderDeltaE === 0
      ? ', Rahmen gleich'
      : `, Rahmen eigen (ΔE ${deltaOf(borderDeltaE)})`) +
  `, unter ${SURFACE_LEVEL_MIN_DELTA_E}. Hintergründe weiter auseinander legen oder Rahmen/Text von ${upper.name} ` +
  'überschreiben.';

const ratioOf = (ratio: number) => `${ratio.toFixed(1).replace('.', ',')} : 1`;

const STATE_LABELS = { rest: 'Ruhe', hover: 'Hover', focus: 'Fokus', active: 'gedrückt' } as const;

const statesOf = (states: { state: keyof typeof STATE_LABELS; ratio: number }[]) =>
  states.map(({ state, ratio }) => `${STATE_LABELS[state]} ${ratioOf(ratio)}`).join(', ');

const contrastLineOf = (finding: ContrastFinding) => {
  if (finding.kind === 'surface-text') {
    const levels = finding.levels.map(({ surface, ratio }) => `${surface} ${ratioOf(ratio)}`).join(', ');

    return `${BOARD_ROLE_LABELS[finding.role]} unter ${ratioOf(finding.threshold)} auf: ${levels}. ${finding.role} dieser Stufen anpassen.`;
  }

  if (finding.kind === 'on-fill') {
    return (
      `Akzent ${finding.theme}: Text auf Füllung unter ${ratioOf(finding.threshold)}: ${statesOf(finding.states)}. ` +
      'Für Füllungen ein anderes Farbthema des Produkts nutzen, dessen Text darauf lesbar ist.'
    );
  }

  const surfaces = [...new Set(finding.places.map(({ surface }) => surface))].map((surface) => {
    const places = finding.places.filter((place) => place.surface === surface);
    const drawn = places[0]?.drawn;
    const readable = places[0]?.readable ?? [];
    const fix = readable.length
      ? `colorThemeVariants { ${finding.theme}: '${readable[0]}' } auf ${surface} oder dort ${readable.join(' / ')} nutzen`
      : `ein auf ${surface} lesbares Farbthema anlegen und dort per colorThemeVariants einsetzen`;

    return `${surface}${drawn === finding.theme ? '' : ` (als ${drawn})`} ${statesOf(places)} (Abhilfe: ${fix})`;
  });

  const owner = finding.placed ? `Akzent ${finding.theme} (gesetzt)` : `Standard-Akzent ${finding.theme}`;

  return `${owner}: Tönungstext unter ${ratioOf(finding.threshold)} auf ${surfaces.join('; ')}.`;
};
