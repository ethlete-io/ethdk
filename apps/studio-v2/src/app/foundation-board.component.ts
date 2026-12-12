import { DOCUMENT, NgComponentOutlet } from '@angular/common';
import {
  Component,
  computed,
  CSP_NONCE,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  resource,
  signal,
  Type,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { AVATAR_IMPORTS, ButtonComponent, CARD_IMPORTS, FORM_FIELD_IMPORTS, INPUT_IMPORTS } from '@ethlete/components';
import { injectRenderer, SurfaceTheme } from '@ethlete/core';
import { cssThemeName } from '@ethlete/core/design/theme-css';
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
import { lastChangeOf } from './direction-changes';
import {
  directionThemeInjector,
  directionThemeStyles,
  DirectionThemes,
  loadCellThemes,
  loadPartThemes,
  productThemesOf,
  timeOf,
} from './direction-themes';
import { fontBoardOf, scaleBoardOf, spacingUseCountsOf } from './foundation-board.mjs';
import { TypeScale } from './foundation-example.mjs';
import { componentTypesOf } from './hosted-switches';
import { PartSummary } from './sketch.types';

const isFontVar = (name: string) => name.startsWith('--et-font-family');

/** The part's own `--et-spacing` and `--et-radius-*` values; fonts stay in its drawing, which shows the sizes too. */
export const ownBoardScaleOf = (part: PartSummary) =>
  Object.fromEntries(Object.entries(part.ownScale ?? {}).filter(([name]) => !isFontVar(name)));

const LOGO_PART = 'foundations/logo';

/** True when a foundations part has tokens for a board (its own theme export, scale values or fonts), and for the logo. */
export const hasFoundationBoard = (part: PartSummary) =>
  part.part.startsWith('foundations/') &&
  (part.part === LOGO_PART || !!ownThemeEntryOf(part) || !!Object.keys(part.ownScale ?? {}).length);

export const ownThemeEntryOf = (part: PartSummary) =>
  part.themes.find((entry) => entry.split('?')[0] === part.entry) ?? null;

/** The tokens of a foundations direction that is not merged yet, for its board in a sketch cell. */
export type FoundationBoardDirection =
  | { kind: 'colours'; themes: ContrastThemes | null }
  | { kind: 'scale'; ownScale: Record<string, string>; spacingFactors?: number[] }
  | { kind: 'type'; fonts: Record<string, string>; typeScale: TypeScale | null }
  | { kind: 'logo'; entry: string; themes: string[]; changedAt?: string | null };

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
          <div class="flex flex-col gap-space-4">
            @for (accent of board.accents; track accent.name) {
              <div class="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-space-2" data-board-accent>
                <div
                  [style.background-color]="accent.fill.background"
                  [style.color]="accent.fill.text"
                  class="flex flex-col gap-space-1 rounded-control-md p-space-3"
                  data-board-accent-fill
                >
                  <span class="text-ui-md font-ui-medium">{{ accent.name }}</span>
                  <span class="text-ui-sm tabular-nums" data-board-ratio>
                    Text {{ accent.fill.ratio }}{{ accent.fill.note ? ' · ' + accent.fill.note : '' }}
                  </span>
                </div>
                @for (place of accent.places; track place.surface) {
                  <div
                    [style.background-color]="place.background"
                    [style.border-color]="place.border"
                    class="flex flex-col gap-space-2 rounded-control-md border border-solid border-transparent p-space-3"
                    data-board-accent-place
                  >
                    <span [style.color]="place.muted" class="text-ui-xs">auf {{ place.surface }}</span>
                    <span class="flex items-center gap-space-2">
                      <span
                        [style.background-color]="accent.fill.background"
                        class="block size-6 shrink-0 rounded-full"
                      ></span>
                      <span [style.color]="place.muted" class="text-ui-xs tabular-nums">
                        Fläche {{ place.fill.ratio }}{{ place.fill.note ? ' · ' + place.fill.note : '' }}
                      </span>
                    </span>
                    <span [style.color]="place.tone.text" class="text-ui-md font-ui-medium">{{ accent.name }}</span>
                    <span [style.color]="place.tone.text" class="text-ui-xs tabular-nums" data-board-ratio>
                      Text {{ place.tone.ratio }}{{ place.tone.note ? ' · ' + place.tone.note : '' }}
                    </span>
                  </div>
                }
              </div>
            }
          </div>
        </section>
      }
    }
    @if (scale(); as board) {
      <div [style]="scaleVars()" class="flex flex-col gap-space-7" data-board-scale>
        @if (board.spacing; as spacing) {
          <section class="flex flex-col gap-space-4" data-board-spacing>
            <h3 class="m-0 text-ui-lg font-ui-medium text-et-surface-text">
              Abstand · {{ spacing.value
              }}{{ spacing.unitPx && spacing.unitPx !== spacing.value ? ' = ' + spacing.unitPx : '' }}
            </h3>
            <div class="grid grid-cols-[repeat(auto-fill,minmax(42rem,1fr))] gap-x-space-6 gap-y-space-4">
              @for (bar of spacing.bars; track $index) {
                <figure class="m-0 flex items-center gap-space-4" data-board-spacing-step>
                  <figcaption class="flex w-28 shrink-0 flex-col text-ui-xs text-et-surface-text-muted tabular-nums">
                    <span>×{{ bar.factor }}</span>
                    <span>{{ bar.px ?? bar.length }}</span>
                    @if (spacingUses()[bar.factor]; as uses) {
                      <span data-board-spacing-uses>{{ uses }}× im Teil genutzt</span>
                    }
                  </figcaption>
                  <div class="flex items-stretch">
                    <button et-button size="sm" type="button">Abspielen</button>
                    <span
                      [style.width]="bar.length"
                      class="shrink-0 border-x border-dashed border-et-tone-fill bg-et-tone-fill/20"
                      data-board-spacing-gap
                    ></span>
                    <button et-button variant="outline" size="sm" type="button">Merken</button>
                  </div>
                </figure>
              }
            </div>
          </section>
        }
        @if (board.radius.length) {
          <section class="flex flex-col gap-space-4" data-board-radius>
            <h3 class="m-0 text-ui-lg font-ui-medium text-et-surface-text">Radius</h3>
            <div class="grid grid-cols-[repeat(auto-fill,minmax(22rem,1fr))] items-start gap-space-6">
              @for (radius of board.radius; track radius.step) {
                <figure [style]="radius.vars" class="m-0 flex flex-col gap-space-3" data-board-radius-step>
                  <figcaption class="text-ui-sm text-et-surface-text-muted tabular-nums">
                    {{ radius.step }} · {{ radius.label }}
                  </figcaption>
                  <span class="flex">
                    <button
                      [style]="{ 'border-radius': 'var(--et-radius-md)' }"
                      et-button
                      type="button"
                      data-board-radius-part="button"
                    >
                      Speichern
                    </button>
                  </span>
                  <et-form-field data-board-radius-part="field">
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
      </div>
    }
    @if (fonts().length) {
      <section class="flex flex-col gap-space-4" data-board-fonts>
        <h3 class="m-0 text-ui-lg font-ui-medium text-et-surface-text">Schriften</h3>
        <div class="flex flex-wrap items-start gap-space-7">
          @for (font of fonts(); track font.name) {
            <figure
              [attr.data-board-font]="font.name"
              [style.font-family]="font.stack"
              class="m-0 flex max-w-[56rem] min-w-0 flex-col gap-space-3 text-et-surface-text"
            >
              <figcaption class="flex flex-col font-ui text-ui-sm text-et-surface-text-muted">
                <span class="text-ui-md font-ui-medium text-et-surface-text" data-board-font-name
                  >{{ font.role }} · {{ font.family }}</span
                >
                <span class="font-code text-ui-xs">{{ font.name }}: {{ font.stack }}</span>
              </figcaption>
              <span class="text-[9.6rem] leading-none" data-board-font-specimen>Aa</span>
              <span class="text-[2rem] leading-snug wrap-break-word">
                ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 äöüß &amp;?!
              </span>
              @for (weight of font.weights; track weight) {
                <span [style.font-weight]="weight" class="flex items-baseline gap-space-3" data-board-font-weight>
                  <span class="w-12 shrink-0 font-ui text-ui-xs text-et-surface-text-muted tabular-nums">{{
                    weight
                  }}</span>
                  <span class="text-[2.8rem] leading-tight">{{ FONT_SAMPLE }}</span>
                </span>
              }
            </figure>
          }
        </div>
      </section>
    }
    @if (logo(); as logo) {
      <section #logoScope class="flex flex-col gap-space-4" data-board-logo>
        <h3 class="m-0 text-ui-lg font-ui-medium text-et-surface-text">Logo</h3>
        <div class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,56rem),1fr))] gap-space-4">
          @for (surface of logo.surfaces; track surface.name) {
            <div
              [class]="surface.className"
              [style.background-color]="surface.background"
              [style.color]="surface.text"
              [attr.data-board-logo-surface]="surface.type"
              class="flex flex-col gap-space-3 rounded-control-md p-space-5"
            >
              @if (surface.label) {
                <span [style.color]="surface.muted" class="text-ui-sm">{{ surface.label }}</span>
              }
              @for (piece of logo.pieces; track piece.name) {
                <div class="flex flex-wrap items-end gap-space-7" data-board-logo-piece>
                  @for (size of LOGO_SIZES; track size) {
                    <figure class="m-0 flex flex-col items-start gap-space-2" data-board-logo-size>
                      <div [style.font-size.px]="size" [style.line-height]="1" data-board-logo-render>
                        <ng-container *ngComponentOutlet="piece.type; injector: logo.injector" />
                      </div>
                      <figcaption [style.color]="surface.muted" class="text-ui-xs whitespace-nowrap tabular-nums">
                        {{ piece.name }} · {{ size }}px
                      </figcaption>
                    </figure>
                  }
                </div>
              }
            </div>
          }
        </div>
      </section>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    AVATAR_IMPORTS,
    ButtonComponent,
    CARD_IMPORTS,
    FORM_FIELD_IMPORTS,
    FormField,
    INPUT_IMPORTS,
    NgComponentOutlet,
  ],
  host: {
    class: 'mb-space-4 flex flex-col gap-space-7 [contain:inline-size]',
    'data-foundation-board': '',
  },
})
export class FoundationBoardComponent {
  private document = inject(DOCUMENT);
  private parentInjector = inject(Injector);
  private renderer = injectRenderer();
  private nonce = inject(CSP_NONCE, { optional: true });

  public part = input<PartSummary | null>(null);
  public direction = input<FoundationBoardDirection | null>(null);
  public hideRadius = input(false);
  private logoScope = viewChild<ElementRef<HTMLElement>>('logoScope');

  protected exampleForm = form(signal({ name: '' }));
  protected readonly FONT_SAMPLE = 'Gute Schrift wird gelesen';

  protected readonly LOGO_SIZES = [16, 32, 64, 128];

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

    if (direction) return direction.kind === 'colours' ? direction.themes : null;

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

  private scaleSource = computed(() => {
    const direction = this.direction();
    const part = this.part();

    if (direction?.kind === 'scale') return { own: direction.ownScale, factors: direction.spacingFactors };
    if (direction || !part) return null;

    return { own: ownBoardScaleOf(part), factors: part.spacingFactors };
  });

  protected scale = computed(() => {
    const source = this.scaleSource();

    if (!source || !Object.keys(source.own).length) return null;

    const board = scaleBoardOf(
      source.own,
      Number.parseFloat(getComputedStyle(this.document.documentElement).fontSize) || 16,
      source.factors,
    );
    const radius = this.hideRadius() ? [] : board.radius;

    return !board.spacing && !radius.length ? null : { spacing: board.spacing, radius };
  });

  protected scaleVars = computed(() => this.scaleSource()?.own ?? null);

  private spacingCss = resource({
    params: () => {
      const part = this.part();

      return part && !this.direction() && part.ownScale?.['--et-spacing'] !== undefined ? part.entry : undefined;
    },
    loader: ({ params }) =>
      (import(/* @vite-ignore */ `/@fs${params}`) as Promise<Record<string, unknown>>).then((module) =>
        ((module['default'] as { ɵcmp?: { styles?: string[] } } | undefined)?.ɵcmp?.styles ?? []).join('\n'),
      ),
  });

  protected spacingUses = computed(() =>
    this.spacingCss.hasValue() ? spacingUseCountsOf(this.spacingCss.value()) : {},
  );

  protected fonts = computed(() => {
    const direction = this.direction();
    const part = this.part();

    if (direction?.kind === 'type') return fontBoardOf(direction.fonts, direction.typeScale);

    return part && !direction ? fontBoardOf(part.ownScale ?? {}, part.typeScale) : [];
  });

  private logoModule = resource({
    params: () => {
      const direction = this.direction();
      const part = this.part();

      if (direction?.kind === 'logo') return direction;

      return part?.part === LOGO_PART && !direction ? part : undefined;
    },
    loader: ({ params }) => {
      const version = Math.max(timeOf(params.changedAt), lastChangeOf(params.entry));

      return Promise.all([
        import(/* @vite-ignore */ `/@fs${params.entry}${version ? `?t=${version}` : ''}`) as Promise<
          Record<string, unknown>
        >,
        loadCellThemes(params.themes),
      ]).then(([module, themes]) => {
        const own = productThemesOf(themes)?.surfaceThemes ?? [];

        return {
          module,
          themes: own.length ? withInvertedSurface(themes, own) : themes,
          own: new Set(own.map(({ name }) => name)),
          entry: params.entry,
        };
      });
    },
  });

  protected logo = computed(() => {
    if (!this.logoModule.hasValue()) return null;

    const { module, themes, own, entry } = this.logoModule.value();
    const components: unknown[] = componentTypesOf(module);

    return {
      pieces: Object.entries(module)
        .filter(([name, value]) => name !== 'default' && value !== module['default'] && components.includes(value))
        .map(([name, type]) => ({ name, type: type as Type<unknown> })),
      surfaces: (themes.surfaceThemes ?? []).map((surface) => logoSurfaceOf(surface, own)),
      injector: directionThemeInjector(themes, this.parentInjector),
      styles: directionThemeStyles(themes, entry),
    };
  });

  constructor() {
    effect((onCleanup) => {
      const element = this.logoScope()?.nativeElement;
      const css = this.logo()?.styles;

      if (!element || !css) return;

      const style = this.renderer.createElement('style');

      if (this.nonce) this.renderer.setAttribute(style, 'nonce', this.nonce);
      this.renderer.setTextContent(style, css);
      this.renderer.insertBefore(element, style, element.firstChild);
      onCleanup(() => this.renderer.removeChild(element, style));
    });
  }
}

const SURFACE_TYPE_LABELS: Record<string, string> = { light: 'hell', dark: 'dunkel' };

const INVERTED_SUFFIX = '-invertiert';

/** The product's surfaces plus, when they are all light or all dark, its default surface with text and background swapped. */
const withInvertedSurface = (themes: DirectionThemes, surfaces: SurfaceTheme[]): DirectionThemes => {
  const base = surfaces.find(({ isDefault }) => isDefault) ?? surfaces[0];

  if (!base || new Set(surfaces.map(({ type }) => type)).size > 1) return themes;

  const inverted: SurfaceTheme = {
    name: `${base.name}${INVERTED_SUFFIX}`,
    type: base.type === 'dark' ? 'light' : 'dark',
    elevation: base.elevation,
    background: base.color,
    color: base.background,
    colorMuted: base.colorSubtle,
    colorSubtle: base.colorSubtle,
    border: base.border,
  };

  return { ...themes, surfaceThemes: [...(themes.surfaceThemes ?? []), inverted] };
};

const logoSurfaceOf = (surface: SurfaceTheme, own: Set<string>) => ({
  name: surface.name,
  type: surface.type,
  className: `et-surface--${cssThemeName(surface.name)}`,
  background: cssColorOf(surface.background),
  text: cssColorOf(surface.color),
  muted: cssColorOf(surface.colorMuted),
  label: surface.name.endsWith(INVERTED_SUFFIX)
    ? `${surface.name.slice(0, -INVERTED_SUFFIX.length)} invertiert · ${SURFACE_TYPE_LABELS[surface.type] ?? surface.type}`
    : own.has(surface.name)
      ? `${surface.name} · ${SURFACE_TYPE_LABELS[surface.type] ?? surface.type}`
      : '',
});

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

  if (finding.kind === 'tonal-text') {
    const places = finding.places.map(({ surface, drawn, ratio }) => {
      const fix = `${finding.theme}-Text abdunkeln oder ein eigenes ${finding.theme}-Farbthema anlegen, das auf ${surface} lesbar ist, und dort per colorThemeVariants einsetzen`;

      return `${surface}${drawn === finding.theme ? '' : ` (als ${drawn})`} ${ratioOf(ratio)} (Abhilfe: ${fix})`;
    });

    return (
      `Akzent ${finding.theme}: Text auf der eigenen Tönung (geerbte SDK-Teile wie Badge) unter ` +
      `${ratioOf(finding.threshold)} auf ${places.join('; ')}.`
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
