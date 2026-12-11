import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, input, resource, ViewEncapsulation } from '@angular/core';
import {
  AdjacentSurfaceLevels,
  adjacentSurfaceLevelsOf,
  SurfaceLevel,
  surfaceLevelMinDeltaEOf,
} from '@ethlete/studio/surface-levels';
import {
  ContrastColorTheme,
  ContrastFinding,
  contrastFindingsOf,
  contrastOf,
  ContrastSurfaceTheme,
  ContrastThemes,
  BOARD_ROLE_LABELS,
  colourBoardOf,
  cssColorOf,
  MARK_RATIO,
  TEXT_RATIO,
  toneOf,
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

/** The tokens of a colours direction that is not merged yet, for its board in a sketch cell. */
export type FoundationBoardDirection = { kind: 'colours'; themes: ContrastThemes | null };

@Component({
  selector: 'et-foundation-board',
  template: `
    @if (colours(); as board) {
      <section class="flex flex-col gap-space-4" data-board-surfaces>
        <h3 class="m-0 text-ui-lg font-ui-medium text-et-surface-text">Flächen</h3>
        @if (surfaceContrast().length) {
          <div class="flex max-w-[96rem] flex-col gap-space-1" role="status" data-board-contrast>
            <h4 class="m-0 text-ui-md font-ui-medium text-et-surface-text">Text unter WCAG AA</h4>
            @for (finding of surfaceContrast(); track finding.line) {
              <p class="m-0 text-ui-sm text-et-surface-text-muted" data-board-contrast-finding>{{ finding.line }}</p>
            }
          </div>
        }
        @for (group of board.surfaces; track group.type) {
          <div class="flex flex-col gap-space-2" data-board-levels>
            @if (group.type) {
              <span class="text-ui-sm text-et-surface-text-muted">
                Stufen {{ group.type }} · Schwelle ΔE {{ minDeltaLabel() }}
              </span>
            }
            <div class="flex flex-wrap items-stretch gap-y-space-4">
              @for (step of group.steps; track step.name; let first = $first) {
                @if (!first) {
                  <span
                    [class.text-et-surface-text]="step.delta?.fix"
                    [class.font-ui-medium]="step.delta?.fix"
                    [attr.title]="step.delta?.fix"
                    [attr.role]="step.delta?.fix ? 'status' : null"
                    class="flex w-24 shrink-0 flex-col items-center justify-center text-center text-ui-xs text-et-surface-text-muted tabular-nums"
                    data-board-level-delta
                  >
                    @if (step.delta; as delta) {
                      <span>ΔE {{ delta.value }}</span>
                      @if (delta.fix) {
                        <span>zu ähnlich</span>
                      }
                    }
                  </span>
                }
                <div
                  [style.background-color]="step.background"
                  [style.border-color]="step.border"
                  class="flex w-56 shrink-0 flex-col gap-space-2 rounded-control-md border border-solid border-transparent p-space-4"
                  data-board-surface
                >
                  <span [style.color]="step.pairs[0]?.text" class="text-ui-md font-ui-medium">{{ step.name }}</span>
                  @if (step.elevation !== null) {
                    <span [style.color]="step.pairs[1]?.text" class="text-ui-xs">Stufe {{ step.elevation }}</span>
                  }
                  <span [style.color]="step.pairs[0]?.text" class="text-[3.2rem] leading-none font-ui-medium">Aa</span>
                  @for (pair of step.pairs; track pair.label) {
                    <span
                      [style.color]="pair.text"
                      class="flex justify-between gap-space-2 text-ui-sm tabular-nums"
                      data-board-pair
                    >
                      <span>{{ pair.label }}</span>
                      <span data-board-ratio>{{ pair.ratio }}{{ pair.note ? ' · ' + pair.note : '' }}</span>
                    </span>
                  }
                </div>
              }
            </div>
          </div>
        }
      </section>
      @if (board.accents.length) {
        <section class="flex flex-col gap-space-4" data-board-accents>
          <h3 class="m-0 text-ui-lg font-ui-medium text-et-surface-text">Akzente</h3>
          @if (accentContrast().length) {
            <div class="flex max-w-[96rem] flex-col gap-space-1" role="status" data-board-accent-contrast>
              <h4 class="m-0 text-ui-md font-ui-medium text-et-surface-text">Akzente unter WCAG AA</h4>
              @for (finding of accentContrast(); track finding.line) {
                <p class="m-0 text-ui-sm text-et-surface-text-muted" data-board-contrast-finding>{{ finding.line }}</p>
              }
            </div>
          }
          <div class="max-w-full overflow-x-auto">
            <table class="border-separate border-spacing-space-2 text-left">
              <thead>
                <tr>
                  <th class="p-0 text-ui-xs font-ui-regular text-et-surface-text-muted">Ton</th>
                  @for (surface of board.surfaceNames; track surface) {
                    <th class="p-0 text-ui-xs font-ui-regular text-et-surface-text-muted">auf {{ surface }}</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (accent of board.accents; track accent.name) {
                  <tr data-board-accent>
                    <th class="p-0 align-top">
                      <div
                        [style.background-color]="accent.fill.background"
                        [style.color]="accent.fill.text"
                        class="flex w-44 flex-col gap-space-1 rounded-control-md p-space-3"
                        data-board-accent-fill
                      >
                        <span class="text-ui-md font-ui-medium">{{ accent.name }}</span>
                        <span class="text-ui-sm tabular-nums" data-board-ratio>
                          Text {{ accent.fill.ratio }}{{ accent.fill.note ? ' · ' + accent.fill.note : '' }}
                        </span>
                      </div>
                    </th>
                    @for (place of accent.places; track place.surface) {
                      <td class="p-0 align-top">
                        <div
                          [style.background-color]="place.background"
                          [style.border-color]="place.border"
                          class="flex w-44 flex-col gap-space-2 rounded-control-md border border-solid border-transparent p-space-3"
                          data-board-accent-place
                        >
                          <span class="flex items-center gap-space-2">
                            <span
                              [style.background-color]="accent.fill.background"
                              class="block size-6 shrink-0 rounded-full"
                            ></span>
                            <span [style.color]="place.muted" class="text-ui-xs tabular-nums">
                              Fläche {{ place.fill.ratio }}{{ place.fill.note ? ' · ' + place.fill.note : '' }}
                            </span>
                          </span>
                          <span [style.color]="place.tone.text" class="text-ui-md font-ui-medium">{{
                            accent.name
                          }}</span>
                          <span [style.color]="place.tone.text" class="text-ui-xs tabular-nums" data-board-ratio>
                            Text {{ place.tone.ratio }}{{ place.tone.note ? ' · ' + place.tone.note : '' }}
                          </span>
                        </div>
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
    }
    @if (scale(); as board) {
      @if (board.spacing; as spacing) {
        <section class="flex flex-col gap-space-4" data-board-spacing>
          <h3 class="m-0 text-ui-lg font-ui-medium text-et-surface-text">
            Abstand · {{ spacing.value
            }}{{ spacing.unitPx && spacing.unitPx !== spacing.value ? ' = ' + spacing.unitPx : '' }}
          </h3>
          <div class="flex flex-wrap items-end gap-x-space-6 gap-y-space-4">
            @for (bar of spacing.bars; track $index) {
              <figure class="m-0 flex flex-col items-center gap-space-2" data-board-spacing-step>
                <div
                  [style.width]="bar.length"
                  [style.height]="bar.length"
                  class="shrink-0 rounded-[0.2rem] bg-et-tone-fill"
                  data-board-spacing-square
                ></div>
                <figcaption class="flex flex-col items-center text-ui-xs text-et-surface-text-muted tabular-nums">
                  <span>×{{ bar.factor }}</span>
                  <span>{{ bar.px ?? bar.length }}</span>
                </figcaption>
              </figure>
            }
          </div>
        </section>
      }
      @if (board.radius.length) {
        <section class="flex flex-col gap-space-4" data-board-radius>
          <h3 class="m-0 text-ui-lg font-ui-medium text-et-surface-text">Radius</h3>
          <div class="flex flex-wrap items-start gap-space-6">
            @for (radius of board.radius; track radius.step) {
              <figure class="m-0 flex flex-col gap-space-2" data-board-radius-step>
                <div
                  [style.border-radius]="radius.value"
                  class="h-32 w-48 border-2 border-solid border-et-surface-text-muted bg-et-surface-background"
                  data-board-radius-tile
                ></div>
                <figcaption class="text-ui-sm text-et-surface-text-muted tabular-nums">
                  {{ radius.step }} · {{ radius.px ?? radius.value }}
                </figcaption>
              </figure>
            }
          </div>
        </section>
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'mb-space-4 flex flex-col gap-space-7 [contain:inline-size]',
    'data-foundation-board': '',
  },
})
export class FoundationBoardComponent {
  private document = inject(DOCUMENT);

  public part = input<PartSummary | null>(null);
  public direction = input<FoundationBoardDirection | null>(null);

  private partThemes = resource({
    params: () => {
      const part = this.part();
      const entry = part && !this.direction() ? ownThemeEntryOf(part) : null;

      return entry ? [entry] : undefined;
    },
    loader: ({ params }) => loadPartThemes(params),
  });

  private themes = computed<ContrastThemes | null>(() => {
    const direction = this.direction();

    if (direction) return direction.themes;

    return this.partThemes.hasValue() ? (this.partThemes.value() as ContrastThemes) : null;
  });

  private minDeltaE = computed(() => surfaceLevelMinDeltaEOf(this.part()?.surfaceLevelMinDeltaE));
  protected minDeltaLabel = computed(() => String(this.minDeltaE()).replace('.', ','));

  private onSdk = computed(() => !!this.direction() || (this.part()?.base ?? null) !== null);

  protected colours = computed(() => {
    const themes = this.themes();

    return themes?.surfaceThemes?.length ? colourSectionsOf(themes, this.onSdk() ? this.minDeltaE() : null) : null;
  });

  private contrast = computed(() => {
    const themes = this.themes();

    return themes && this.onSdk()
      ? contrastFindingsOf(themes, { placed: this.part()?.placedColorPairs ?? [] }).map((finding) => ({
          ...finding,
          line: contrastLineOf(finding),
        }))
      : [];
  });

  protected surfaceContrast = computed(() => this.contrast().filter(({ kind }) => kind === 'surface-text'));
  protected accentContrast = computed(() => this.contrast().filter(({ kind }) => kind !== 'surface-text'));

  protected scale = computed(() => {
    const part = this.part();
    const own = part && !this.direction() ? ownBoardScaleOf(part) : {};

    return part && Object.keys(own).length
      ? scaleBoardOf(
          own,
          Number.parseFloat(getComputedStyle(this.document.documentElement).fontSize) || 16,
          part.spacingFactors,
        )
      : null;
  });
}

const deltaOf = (deltaE: number) => deltaE.toFixed(2).replace('.', ',');

const ratioOf = (ratio: number) => `${ratio.toFixed(1).replace('.', ',')} : 1`;

type BoardSurfaceLevel = ContrastSurfaceTheme & { border?: string };

type Tone = ContrastColorTheme['primary'];

type BoardColorTheme = ContrastColorTheme & { secondary?: Tone; tertiary?: Tone };

const TONES = ['primary', 'secondary', 'tertiary'] as const;

const tonesOf = (theme: BoardColorTheme) =>
  TONES.flatMap((tone) => {
    const swatch = theme[tone];

    return swatch ? [{ name: tone === 'primary' ? theme.name : `${theme.name} · ${tone}`, swatch }] : [];
  });

const labelledPairOf = (colours: { text: string | undefined; background: string; threshold: number; note: string }) => {
  const ratio = contrastOf(colours.text, colours.background);

  return {
    text: colours.text === undefined ? null : cssColorOf(colours.text),
    background: cssColorOf(colours.background),
    ratio: ratio === null ? 'keine Kontrastzahl' : ratioOf(ratio),
    note: ratio !== null && ratio < colours.threshold ? colours.note : null,
  };
};

const closeFixOf = ({ lower, upper }: AdjacentSurfaceLevels, minDeltaE: number) =>
  `${upper.name} liegt unter ΔE ${String(minDeltaE).replace('.', ',')} zu ${lower.name}: Hintergründe weiter ` +
  `auseinander legen oder Rahmen/Text von ${upper.name} überschreiben.`;

/** Surfaces grouped by type in elevation order, each with its text roles and its ΔE to the step below; every declared accent tone as fill and on each surface. A null `minDeltaE` flags no step as too close. */
const colourSectionsOf = (themes: ContrastThemes, minDeltaE: number | null) => {
  const surfaces = (themes.surfaceThemes ?? []) as BoardSurfaceLevel[];
  const colorThemes = (themes.colorThemes ?? []) as BoardColorTheme[];
  const roles = colourBoardOf(themes).surfaces;
  const adjacent = adjacentSurfaceLevelsOf(
    surfaces.filter((surface): surface is BoardSurfaceLevel & SurfaceLevel => surface.type !== undefined),
  );
  const types = [...new Set(surfaces.map(({ type }) => type ?? ''))];

  return {
    surfaces: types.map((type) => ({
      type,
      steps: surfaces
        .filter((surface) => (surface.type ?? '') === type)
        .sort((a, b) => (a.elevation ?? 0) - (b.elevation ?? 0))
        .map((surface) => {
          const below = adjacent.find(({ upper }) => upper.name === surface.name);

          return {
            name: surface.name,
            elevation: surface.elevation ?? null,
            background: cssColorOf(surface.background),
            border: surface.border === undefined ? null : cssColorOf(surface.border),
            pairs: (roles.find(({ name }) => name === surface.name)?.pairs ?? []).map((pair) => ({
              label: pair.label,
              text: pair.text,
              ratio: pair.ratio === null ? 'keine Kontrastzahl' : ratioOf(pair.ratio),
              note: pair.note,
            })),
            delta: below
              ? {
                  value: deltaOf(below.deltaE),
                  fix: minDeltaE !== null && below.deltaE < minDeltaE ? closeFixOf(below, minDeltaE) : null,
                }
              : null,
          };
        }),
    })),
    surfaceNames: surfaces.map(({ name }) => name),
    accents: colorThemes.flatMap(tonesOf).map(({ name, swatch }) => {
      const { fill, onFill, text } = toneOf(swatch);

      return {
        name,
        fill: labelledPairOf({ text: onFill.rest, background: fill.rest, threshold: TEXT_RATIO, note: 'unter AA' }),
        places: surfaces.map((surface) => ({
          surface: surface.name,
          background: cssColorOf(surface.background),
          border: surface.border === undefined ? null : cssColorOf(surface.border),
          muted: cssColorOf(surface.colorMuted),
          fill: labelledPairOf({
            text: fill.rest,
            background: surface.background,
            threshold: MARK_RATIO,
            note: 'hebt sich kaum ab',
          }),
          tone: labelledPairOf({
            text: text.rest,
            background: surface.background,
            threshold: TEXT_RATIO,
            note: 'hier nicht nutzbar',
          }),
        })),
      };
    }),
  };
};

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
