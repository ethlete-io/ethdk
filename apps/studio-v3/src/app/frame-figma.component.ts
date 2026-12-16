import { Component, computed, effect, signal, untracked, viewChild, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS, FORM_FIELD_IMPORTS, SELECT_IMPORTS } from '@ethlete/components';
import { AutoSurfaceDirective } from '@ethlete/core';
import { ChatPanelComponent, ChatReplies } from './chat-panel.component';
import { CommentEvent, FigmaCanvasComponent, ViewTarget } from './figma-canvas.component';
import { CanvasOption, CanvasRound, FigmaSelection, roundsLayoutOf, shownRoundsOf } from './figma-layout';
import { Chat, GUIDE_STEPS, GuideStep, injectStudioBridge, Product, ViewZoom, zoomKeyOf } from './studio-bridge';

const NEW_PRODUCT_LABEL = 'Neues Produkt';

const STEP_WORDS: Partial<Record<GuideStep, { adopted: string; option: string }>> = {
  richtung: { adopted: 'Richtung', option: 'Richtung' },
  farben: { adopted: 'Farben', option: 'Palette' },
  schrift: { adopted: 'Schrift', option: 'Schriftpaar' },
  abstaende: { adopted: 'Abstände', option: 'Abstandsskala' },
  icons: { adopted: 'Icons', option: 'Iconset' },
  logo: { adopted: 'Logo', option: 'Logo' },
};

const canvasOf = (
  chat: Chat | null,
): { rounds: CanvasRound[]; current: CanvasOption | null; adoptedRound: number | null } => {
  const adopted = chat?.adopted ?? null;
  if (!chat) return { rounds: [], current: null, adoptedRound: null };

  if (chat.step === 'logo' && adopted && chat.colors && chat.typography && chat.icons) {
    const icons = { svgs: chat.iconSvgs[chat.icons.set] ?? {}, cardIcons: chat.icons.cardIcons };
    const site = {
      direction: adopted,
      palette: chat.colors.colors,
      typography: chat.typography,
      spacing: chat.spacing,
      icons,
    };
    const logo = chat.logo;

    return {
      rounds: chat.logoRounds.map((round) => ({
        number: round.number,
        note: round.note,
        replies: round.replies,
        title: 'Logo',
        plural: 'Logos',
        options: round.logos.map((choice) => ({
          ...choice,
          ...site,
          logo: chat.logoSvgs[[round.number, choice.id].join(':')] ?? null,
        })),
      })),
      current: logo
        ? { ...logo, recommended: false, ...site, logo: chat.logoSvgs['adopted'] ?? null }
        : { ...chat.icons, recommended: false, ...site },
      adoptedRound: logo?.round ?? null,
    };
  }

  if (chat.step === 'icons' && adopted && chat.colors && chat.typography) {
    const palette = chat.colors.colors;
    const typography = chat.typography;
    const spacing = chat.spacing;
    const icons = chat.icons;
    const site = { direction: adopted, palette, typography, spacing };

    return {
      rounds: chat.iconRounds.map((round) => ({
        number: round.number,
        note: round.note,
        replies: round.replies,
        title: 'Icons',
        plural: 'Iconsets',
        options: round.sets.map((choice) => ({
          ...choice,
          ...site,
          icons: { svgs: chat.iconSvgs[choice.set] ?? {}, cardIcons: round.cardIcons },
        })),
      })),
      current: icons
        ? {
            ...icons,
            recommended: false,
            ...site,
            icons: { svgs: chat.iconSvgs[icons.set] ?? {}, cardIcons: icons.cardIcons },
          }
        : { ...(spacing ?? typography), recommended: false, ...site, icons: null },
      adoptedRound: icons?.round ?? null,
    };
  }

  if (chat.step === 'abstaende' && adopted && chat.colors && chat.typography) {
    const palette = chat.colors.colors;
    const typography = chat.typography;
    const spacing = chat.spacing;

    return {
      rounds: chat.spacingRounds.map((round) => ({
        number: round.number,
        note: round.note,
        replies: round.replies,
        title: 'Abstände',
        plural: 'Abstandsskalen',
        options: round.scales.map((scale) => ({
          ...scale,
          direction: adopted,
          palette,
          typography,
          spacing: scale,
          icons: null,
        })),
      })),
      current: spacing
        ? { ...spacing, recommended: false, direction: adopted, palette, typography, spacing, icons: null }
        : { ...typography, recommended: false, direction: adopted, palette, typography, spacing: null, icons: null },
      adoptedRound: spacing?.round ?? null,
    };
  }

  if (chat.step === 'schrift' && adopted && chat.colors) {
    const palette = chat.colors.colors;
    const typography = chat.typography;

    return {
      rounds: chat.typographyRounds.map((round) => ({
        number: round.number,
        note: round.note,
        replies: round.replies,
        title: 'Schrift',
        plural: 'Schriftpaare',
        options: round.pairings.map((pairing) => ({
          ...pairing,
          direction: adopted,
          palette,
          typography: pairing,
          spacing: null,
          icons: null,
        })),
      })),
      current: typography
        ? { ...typography, recommended: false, direction: adopted, palette, typography, spacing: null, icons: null }
        : {
            ...chat.colors,
            recommended: false,
            direction: adopted,
            palette,
            typography: null,
            spacing: null,
            icons: null,
          },
      adoptedRound: typography?.round ?? null,
    };
  }

  if (chat.step === 'farben' && adopted) {
    const colors = chat.colors;

    return {
      rounds: chat.colorRounds.map((round) => ({
        number: round.number,
        note: round.note,
        replies: round.replies,
        title: 'Farben',
        plural: 'Paletten',
        options: round.palettes.map((palette) => ({
          ...palette,
          direction: adopted,
          palette: palette.colors,
          typography: null,
          spacing: null,
          icons: null,
        })),
      })),
      current: colors
        ? {
            ...colors,
            recommended: false,
            direction: adopted,
            palette: colors.colors,
            typography: null,
            spacing: null,
            icons: null,
          }
        : {
            ...adopted,
            recommended: false,
            direction: adopted,
            palette: null,
            typography: null,
            spacing: null,
            icons: null,
          },
      adoptedRound: colors?.round ?? null,
    };
  }

  return {
    rounds: chat.rounds.map((round) => ({
      number: round.number,
      note: round.note,
      replies: round.replies,
      title: 'Richtung',
      plural: 'Richtungen',
      options: round.directions.map((direction) => ({
        ...direction,
        direction,
        palette: null,
        typography: null,
        spacing: null,
        icons: null,
      })),
    })),
    current: adopted
      ? {
          ...adopted,
          recommended: false,
          direction: adopted,
          palette: null,
          typography: null,
          spacing: null,
          icons: null,
        }
      : null,
    adoptedRound: adopted?.round ?? null,
  };
};

@Component({
  selector: 'et-frame-figma',
  template: `
    <aside class="flex w-64 shrink-0 flex-col border-r border-et-surface-border bg-et-surface-background" etAutoSurface>
      <div class="flex flex-col gap-2 border-b border-et-surface-border px-4 py-3">
        @if (project(); as current) {
          <div class="flex items-center gap-2">
            <span [title]="current.path" class="min-w-0 flex-1 truncate text-xs text-et-surface-text-muted">{{
              current.name
            }}</span>
            <button
              (click)="bridge.openProject()"
              et-button
              type="button"
              size="xs"
              variant="transparent"
              color="surface"
            >
              Wechseln
            </button>
          </div>
          @if (entries().length) {
            <et-form-field size="sm">
              <et-select [value]="selected()" (valueChange)="select($event)" clearable="false" aria-label="Produkt">
                @for (entry of entries(); track entry.key) {
                  <et-select-option [value]="entry.key" [label]="entry.name">{{ entry.name }}</et-select-option>
                }
              </et-select>
            </et-form-field>
          }
          <button (click)="startProduct()" et-button type="button" size="sm" variant="outline">Neues Produkt</button>
        } @else if (bridge.loaded()) {
          <button [disabled]="!bridge.available" (click)="bridge.openProject()" et-button type="button" size="sm">
            Projekt öffnen
          </button>
          @if (!bridge.available) {
            <span class="text-xs text-et-surface-text-muted">Projekte öffnen geht nur in der Studio-App.</span>
          }
        }
      </div>
      @if (guided()) {
        <ol class="flex flex-col gap-0.5 p-2">
          @for (item of STEPS; track item.id; let index = $index) {
            <li
              [class.bg-et-tone-brand-fill]="item.id === step()"
              [class.text-et-tone-brand-on-fill]="item.id === step()"
              [class.text-et-surface-text-muted]="index > stepIndex()"
              class="rounded-md px-3 py-1.5 text-sm"
            >
              {{ item.name }}
            </li>
          }
        </ol>
      }
    </aside>

    <section class="flex min-w-0 flex-1 flex-col">
      @if (chat(); as current) {
        <div
          class="flex h-12 shrink-0 items-center justify-center gap-1.5 border-b border-et-surface-border bg-et-surface-background px-3 text-sm whitespace-nowrap"
          etAutoSurface
        >
          <span class="text-et-surface-text-muted">{{ productName() }} /</span>
          <span class="font-semibold">{{ guided() ? stepName() : 'Übersicht' }}</span>
          @if (selection(); as picked) {
            <span class="truncate text-et-surface-text-muted">/ {{ picked.label }}</span>
          }
        </div>
        <div class="relative flex min-h-0 flex-1">
          <et-figma-canvas
            [(tool)]="tool"
            [(expanded)]="expanded"
            [layoutAt]="layoutAt()"
            [step]="step()"
            [fitKey]="fitKey()"
            [focusRow]="focusRow()"
            [viewTarget]="viewTarget()"
            [savedView]="savedView()"
            [selection]="selection()"
            [pins]="stepComments()"
            [nextPin]="nextPin()"
            [busy]="current.busy"
            (viewChange)="rememberZoom($event)"
            (choose)="selection.set($event)"
            (commentAdd)="addComment(current, $event)"
            (adopt)="adopt(current)"
            (continueWork)="continueWork(current)"
            (heights)="measured($event)"
          />
        </div>
      }
    </section>

    @if (chat(); as current) {
      <aside
        class="flex w-96 shrink-0 flex-col border-l border-et-surface-border bg-et-surface-background"
        etAutoSurface
      >
        <et-chat-panel
          [chat]="current"
          [replies]="replies()"
          (send)="bridge.send(current, $event)"
          (answer)="bridge.answer(current, $event)"
        />
      </aside>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    BUTTON_IMPORTS,
    FORM_FIELD_IMPORTS,
    SELECT_IMPORTS,
    AutoSurfaceDirective,
    ChatPanelComponent,
    FigmaCanvasComponent,
  ],
  host: { class: 'flex h-full', '(document:keydown)': 'handleKey($event)' },
})
export class FrameFigmaComponent {
  protected bridge = injectStudioBridge();
  private canvas = viewChild(FigmaCanvasComponent);

  protected readonly STEPS = GUIDE_STEPS;

  protected project = computed(() => this.bridge.project());
  protected selected = signal<string | null>(null);
  protected tool = signal<'move' | 'comment'>('move');
  protected selection = signal<FigmaSelection | null>(null);
  protected expanded = signal<ReadonlySet<number>>(new Set());
  private heights = signal<Record<string, number>>({}, { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) });

  protected entries = computed(() => {
    const chats = Object.values(this.bridge.chats());
    const products = this.project()?.products ?? [];

    return products.map((product) => ({
      key: chats.find((chat) => chat.productId === product.id)?.key ?? product.id,
      name: product.name,
    }));
  });
  protected chat = computed<Chat | null>(() => {
    const key = this.selected();

    return key ? (this.bridge.chats()[key] ?? null) : null;
  });
  private product = computed<Product | null>(() => {
    const id = this.chat()?.productId;

    return this.project()?.products.find((product) => product.id === id) ?? null;
  });
  protected productName = computed(() => this.product()?.name ?? NEW_PRODUCT_LABEL);
  protected guided = computed(() => !!this.chat() && (!this.product() || this.product()?.step !== null));
  protected step = computed<GuideStep>(() => this.chat()?.step ?? 'start');
  protected stepIndex = computed(() => GUIDE_STEPS.findIndex((item) => item.id === this.step()));
  protected stepName = computed(() => GUIDE_STEPS[this.stepIndex()]?.name ?? '');
  private canvasState = computed(() => canvasOf(this.chat()));
  private adoptedUpTo = computed(() => {
    const { adoptedRound } = this.canvasState();
    if (adoptedRound === null) return null;

    return this.chat()?.adoptedUpTo[this.step()] ?? adoptedRound;
  });
  private shownRounds = computed(() => shownRoundsOf(this.canvasState().rounds, this.adoptedUpTo()));
  protected layoutAt = computed(() => {
    const input = {
      rounds: this.canvasState().rounds,
      current: this.canvasState().current,
      adoptedUpTo: this.adoptedUpTo(),
      expanded: this.expanded(),
      heights: this.heights(),
    };

    return (zoom: number) => roundsLayoutOf({ ...input, zoom });
  });
  protected fitKey = computed(
    () =>
      `${this.selected()}:${this.step()}:${this.shownRounds().length}:${this.canvasState().current?.id ?? ''}:${this.canvasState().adoptedRound ?? ''}`,
  );
  protected viewTarget = computed<ViewTarget | null>(() => {
    const productId = this.chat()?.productId;

    return productId ? { productId, step: this.step() } : null;
  });
  protected savedView = computed(() => {
    const target = this.viewTarget();

    return target ? (this.bridge.remembered()?.zooms[zoomKeyOf(target.productId, target.step)] ?? null) : null;
  });
  protected focusRow = computed(() => {
    const newest = this.shownRounds().at(-1);
    if (newest) return `round-${newest.number}`;

    return this.adoptedUpTo() === null ? null : 'current';
  });
  protected replies = computed<ChatReplies | null>(() => {
    const key = this.chat()?.key;
    const newest = this.shownRounds().at(-1);
    if (!key || !newest) return null;

    return { key: `${key}:${this.step()}:${newest.number}`, texts: newest.replies };
  });
  protected stepComments = computed(() =>
    (this.chat()?.comments ?? []).filter((comment) => comment.step === this.step()),
  );
  protected nextPin = computed(() => this.stepComments().length + 1);

  private restoredProject: string | null = null;

  constructor() {
    effect(() => {
      const project = this.project();
      if (!project || this.restoredProject === project.path) return;

      this.restoredProject = project.path;
      untracked(() => {
        const product = project.products.find((candidate) => candidate.id === project.view.productId);
        if (product) this.select(product.id);
      });
    });

    effect(() => {
      const productId = this.chat()?.productId;
      const step = this.step();
      if (productId) untracked(() => this.bridge.remember({ productId, step }));
    });
  }

  protected rememberZoom({ target, zoom }: { target: ViewTarget; zoom: ViewZoom }) {
    this.bridge.remember({ ...target, zoom });
  }

  protected startProduct() {
    this.selected.set(this.bridge.startProduct());
    this.selection.set(null);
  }

  protected select(key: unknown) {
    if (typeof key !== 'string') return;

    const product = this.project()?.products.find((candidate) => candidate.id === key);
    if (product) this.bridge.openProduct(product);
    this.selected.set(key);
    this.selection.set(null);
  }

  protected adopt(chat: Chat) {
    const variant = this.selection()?.variant;
    if (!variant) return;

    const step = this.step();
    const words = STEP_WORDS[step];
    if (!words) return;

    this.bridge.adopt(chat, {
      step,
      round: variant.round,
      id: variant.id,
      text: `${words.adopted} „${variant.label}“ übernommen.`,
    });
    this.selection.set(null);
  }

  protected continueWork(chat: Chat) {
    const variant = this.selection()?.variant;
    if (!variant) return;

    const option = STEP_WORDS[this.step()]?.option ?? 'Variante';
    this.bridge.send(chat, `Daran weiterarbeiten: ${option} „${variant.label}“ aus Runde ${variant.round}.`);
    this.selection.set(null);
  }

  protected measured(heights: Record<string, number>) {
    this.heights.update((current) => ({ ...current, ...heights }));
  }

  protected addComment(chat: Chat, { frame, x, y, section, text }: CommentEvent) {
    const option = STEP_WORDS[this.step()]?.option ?? 'Variante';
    const subject = frame.round
      ? `Kommentar zu ${option} „${frame.label}“ aus Runde ${frame.round}`
      : `Kommentar zum aktuellen Stand „${frame.label}“`;
    this.bridge.comment(chat, {
      comment: {
        step: this.step(),
        round: frame.round,
        option: frame.optionId,
        optionName: frame.label,
        section,
        x,
        y,
        text,
      },
      text: `${subject}${section ? ` (${section})` : ''}: ${text}`,
    });
    this.tool.set('move');
  }

  public handleKey(event: KeyboardEvent) {
    const target = event.target;
    const typing =
      target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA'].includes(target.tagName));
    if (event.metaKey || event.ctrlKey || typing) return;

    if (event.key === 'Escape') {
      this.selection.set(null);
    } else if (event.code === 'Digit1' && event.shiftKey) this.canvas()?.fit();
    else if (event.key === '+' || event.key === '=') this.canvas()?.zoomBy(1.25);
    else if (event.key === '-') this.canvas()?.zoomBy(1 / 1.25);
    else if (event.key === 'v' || event.key === 'V') this.tool.set('move');
    else if (event.key === 'c' || event.key === 'C') this.tool.set('comment');
  }
}
