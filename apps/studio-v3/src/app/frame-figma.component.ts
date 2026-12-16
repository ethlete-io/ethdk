import { Component, computed, effect, signal, viewChild, ViewEncapsulation } from '@angular/core';
import {
  BUTTON_IMPORTS,
  FORM_FIELD_IMPORTS,
  ICON_IMPORTS,
  PLAY_ICON,
  provideIcons,
  SELECT_IMPORTS,
} from '@ethlete/components';
import { AutoSurfaceDirective } from '@ethlete/core';
import { FigmaCanvasComponent } from './figma-canvas.component';
import { FigmaPin, FigmaSelection, guideLayoutOf, nodeLayoutOf, sketchLayoutOf } from './figma-layout';
import { FigmaSectionComponent } from './figma-section.component';
import {
  DATASETS,
  kindLabel,
  LETTERS,
  NodeState,
  nodeById,
  nodeStateOf,
  Product,
  PRODUCTS,
  USAGE_TITLE,
} from './frames.data';
import { AUDIENCES, GUIDE_STEPS, GuideStep, MOOD_IDS, moodById, NO_FEELING, SAMPLE_BRAND } from './guide.data';
import { GuidePanelComponent } from './guide-panel.component';
import { NodeTreeComponent } from './node-tree.component';
import { PreviewBoxComponent } from './preview-box.component';

const NEW_PRODUCT: Product = { id: 'frischling', name: SAMPLE_BRAND.name };

const FIRST_GUIDE_STATE: NodeState = { current: false, rounds: [{ number: 1, note: 'Richtung', variants: MOOD_IDS }] };

@Component({
  selector: 'et-frame-figma',
  template: `
    <aside class="flex w-64 shrink-0 flex-col border-r border-et-surface-border bg-et-surface-background" etAutoSurface>
      <div class="flex flex-col gap-2 border-b border-et-surface-border px-4 py-3">
        @if (products().length > 1) {
          <et-form-field size="sm">
            <et-select [(value)]="productId" clearable="false" aria-label="Produkt">
              @for (product of products(); track product.id) {
                <et-select-option [value]="product.id" [label]="product.name">{{ product.name }}</et-select-option>
              }
            </et-select>
          </et-form-field>
        } @else {
          <span class="text-base font-semibold">{{ products()[0]!.name }}</span>
        }
        <button (click)="startProduct()" et-button type="button" size="sm" variant="outline">Neues Produkt</button>
      </div>
      @if (guided()) {
        <div class="flex flex-col gap-0.5 p-2">
          @for (item of STEPS; track item.id; let index = $index) {
            <button
              [variant]="item.id === step() ? 'tonal' : 'transparent'"
              [color]="item.id === step() ? 'brand' : 'surface'"
              [disabled]="index > reached()"
              (click)="step.set(item.id)"
              class="w-full justify-start"
              et-button
              type="button"
              size="sm"
            >
              {{ item.name }}
            </button>
          }
        </div>
      } @else {
        <et-node-tree [selected]="nodeId()" (choose)="nodeId.set($event)" class="min-h-0 flex-1" />
      }
    </aside>

    <section class="flex min-w-0 flex-1 flex-col">
      <div
        class="flex h-12 shrink-0 items-center border-b border-et-surface-border bg-et-surface-background px-3"
        etAutoSurface
      >
        <div class="w-1/3"></div>
        <div class="flex min-w-0 flex-1 items-center justify-center gap-1.5 text-sm">
          @if (guided()) {
            <span class="text-et-surface-text-muted">Neues Produkt /</span>
            <span class="font-semibold">{{ stepName() }}</span>
          } @else {
            <span class="text-et-surface-text-muted"
              >{{
                node().kind === 'baustein' ? 'Bausteine' : node().kind === 'seite' ? 'Seiten' : 'Grundlagen'
              }}
              /</span
            >
            <span class="truncate font-semibold">{{ node().name }}</span>
          }
          @if (selection(); as picked) {
            <span class="truncate text-et-surface-text-muted">/ {{ picked.label }}</span>
          }
        </div>
        <div class="flex w-1/3 justify-end">
          @if (!guided()) {
            <button (click)="previewing.set(true)" et-button type="button" size="sm" variant="outline">
              <i etIcon="et-play"></i>
              Vorschau
            </button>
          }
        </div>
      </div>
      <div class="relative flex min-h-0 flex-1">
        <et-figma-canvas
          [(tool)]="tool"
          [(expanded)]="expanded"
          [layout]="layout()"
          [fitKey]="fitKey()"
          [selection]="selection()"
          [pins]="pins()"
          (choose)="selection.set($event)"
          (pinAdd)="addPin($event)"
          (adopt)="adopt()"
          (continueWork)="continueWork()"
          (newRound)="addRound($event)"
        />
        @if (previewing()) {
          <div class="absolute inset-0 flex flex-col gap-3 bg-et-surface-background p-6" etAutoSurface>
            <div class="flex items-center gap-3">
              <span class="text-base font-semibold">{{ node().name }}</span>
              <span class="text-sm text-et-surface-text-muted">Vorschau</span>
              <button
                (click)="previewing.set(false)"
                class="ml-auto"
                et-button
                type="button"
                size="sm"
                variant="outline"
              >
                Schließen
              </button>
            </div>
            <et-preview-box [label]="node().name" class="min-h-0 flex-1" device="desktop" />
          </div>
        }
      </div>
    </section>

    <aside
      class="flex w-80 shrink-0 flex-col overflow-auto border-l border-et-surface-border bg-et-surface-background"
      etAutoSurface
    >
      @if (guided()) {
        <et-guide-panel
          [(audience)]="audience"
          [(feeling)]="feeling"
          [step]="step()"
          [recommended]="recommended()"
          [chosen]="chosenMood()"
          (next)="next()"
        />
      } @else {
        <div class="flex flex-col border-b border-et-surface-border px-4 py-3">
          <span class="text-xs text-et-surface-text-muted">{{ selection() ? 'Auswahl' : kind() }}</span>
          <span class="truncate text-base font-semibold">{{ selection()?.label ?? node().name }}</span>
        </div>
        <et-figma-section heading="Eigenschaften">
          @for (row of props(); track row[0]) {
            <div class="flex items-center gap-2">
              <span class="w-20 shrink-0 text-xs text-et-surface-text-muted">{{ row[0] }}</span>
              <span class="min-w-0 flex-1 truncate rounded-md bg-et-surface-next-background px-2 py-1 text-xs">{{
                row[1]
              }}</span>
            </div>
          }
        </et-figma-section>
        <et-figma-section heading="Daten">
          <et-form-field size="sm">
            <et-select [(value)]="dataset" clearable="false" aria-label="Datensatz">
              @for (option of DATASETS; track option) {
                <et-select-option [value]="option" [label]="option">{{ option }}</et-select-option>
              }
            </et-select>
          </et-form-field>
        </et-figma-section>
        <et-figma-section [heading]="usageTitle()">
          @for (usage of usages(); track usage.node.id) {
            <button
              (click)="nodeId.set(usage.node.id)"
              class="w-full justify-start"
              et-button
              type="button"
              size="sm"
              variant="transparent"
              color="surface"
            >
              <span>{{ usage.node.name }}</span>
              <span class="ml-auto text-et-surface-text-muted">{{ usage.count }}×</span>
            </button>
          }
        </et-figma-section>
        <et-figma-section heading="Kommentare">
          @for (pin of pins(); track $index) {
            <div class="flex gap-2 text-sm">
              <span
                class="flex size-5 shrink-0 items-center justify-center rounded-full bg-et-tone-brand-fill text-xs font-semibold text-et-tone-brand-on-fill"
                >{{ $index + 1 }}</span
              >
              <span>{{ pin.text }}</span>
            </div>
          } @empty {
            <span class="text-xs text-et-surface-text-muted">Keine Kommentare</span>
          }
        </et-figma-section>
      }
    </aside>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    BUTTON_IMPORTS,
    FORM_FIELD_IMPORTS,
    ICON_IMPORTS,
    SELECT_IMPORTS,
    AutoSurfaceDirective,
    FigmaCanvasComponent,
    FigmaSectionComponent,
    GuidePanelComponent,
    NodeTreeComponent,
    PreviewBoxComponent,
  ],
  providers: [provideIcons(PLAY_ICON)],
  host: { class: 'flex h-full', '(document:keydown)': 'handleKey($event)' },
})
export class FrameFigmaComponent {
  private canvas = viewChild.required(FigmaCanvasComponent);

  protected readonly DATASETS = DATASETS;
  protected readonly STEPS = GUIDE_STEPS;

  protected products = signal<Product[]>(PRODUCTS);
  protected productId = signal<unknown>('laufclub');
  protected guided = computed(() => this.productId() === NEW_PRODUCT.id);
  protected step = signal<GuideStep>('start');
  protected reached = signal(0);
  protected audience = signal<string | null>(null);
  protected feeling = signal<string | null>(null);
  private chosen = signal<string | null>(null);
  private guideState = signal<NodeState>(FIRST_GUIDE_STATE);
  protected stepName = computed(() => GUIDE_STEPS.find((item) => item.id === this.step())?.name ?? '');
  protected recommended = computed(() => {
    const feeling = this.feeling();
    if (feeling && feeling !== NO_FEELING) return moodById(feeling);

    return moodById(AUDIENCES.find((option) => option.id === this.audience())?.mood ?? 'frisch');
  });
  protected chosenMood = computed(() => {
    const id = this.chosen();

    return id ? moodById(id) : null;
  });

  protected nodeId = signal('knopf');
  protected tool = signal<'move' | 'comment'>('move');
  protected selection = signal<FigmaSelection | null>(null);
  protected previewing = signal(false);
  protected dataset = signal('Normal');
  public overrides = signal<Record<string, NodeState>>({});
  public allPins = signal<Record<string, FigmaPin[]>>({});

  protected node = computed(() => nodeById(this.nodeId()));
  protected kind = computed(() => kindLabel(this.node().kind));
  public state = computed(() =>
    this.guided() ? this.guideState() : (this.overrides()[this.nodeId()] ?? nodeStateOf(this.node())),
  );
  protected expanded = signal<ReadonlySet<number>>(new Set());
  protected layout = computed(() => {
    if (!this.guided()) return nodeLayoutOf({ node: this.node(), state: this.state(), expanded: this.expanded() });
    if (this.step() !== 'richtung') return sketchLayoutOf(SAMPLE_BRAND.name);

    return guideLayoutOf({
      state: this.guideState(),
      expanded: this.expanded(),
      chosen: this.chosen(),
      recommended: this.recommended().id,
      moodName: (id) => moodById(id).name,
    });
  });
  protected fitKey = computed(() =>
    this.guided()
      ? `guide:${this.step()}:${this.guideState().rounds.length}`
      : `${this.nodeId()}:${this.state().rounds.length}`,
  );
  private pinKey = computed(() => (this.guided() ? `guide:${this.step()}` : this.nodeId()));
  protected pins = computed(() => this.allPins()[this.pinKey()] ?? []);
  protected usageTitle = computed(() => USAGE_TITLE[this.node().kind]);
  protected usages = computed(() =>
    this.node().usage.map((usage) => ({ node: nodeById(usage.id), count: usage.count })),
  );
  protected props = computed<[string, string][]>(
    () =>
      this.selection()?.props ??
      (this.node().kind === 'baustein'
        ? [
            ['Variante', '3 Varianten'],
            ['Zustand', '4 Zustände'],
            ['Größe', 'M'],
          ]
        : [
            ['Bereich', this.kind()],
            ['Status', this.node().open ? 'Offen' : 'Fertig'],
          ]),
  );
  constructor() {
    effect(() => {
      this.nodeId();
      this.productId();
      this.step();
      this.selection.set(null);
      this.previewing.set(false);
    });
  }

  protected startProduct() {
    this.products.update((all) => (all.includes(NEW_PRODUCT) ? all : [...all, NEW_PRODUCT]));
    this.productId.set(NEW_PRODUCT.id);
    this.step.set('start');
    this.reached.set(0);
    this.audience.set(null);
    this.feeling.set(null);
    this.chosen.set(null);
    this.guideState.set(FIRST_GUIDE_STATE);
  }

  protected next() {
    const index = GUIDE_STEPS.findIndex((item) => item.id === this.step()) + 1;
    const following = GUIDE_STEPS[index];
    if (!following) return;

    this.reached.update((reached) => Math.max(reached, index));
    this.step.set(following.id);
  }

  protected adopt() {
    if (this.guided()) this.chosen.set(this.selection()?.variant?.name ?? null);
    this.setState({ current: true, rounds: [] });
  }

  protected continueWork() {
    const variant = this.selection()?.variant;
    if (variant) this.addRound(`Weiter an ${this.guided() ? variant.label : variant.name}`);
  }

  protected addRound(note: string) {
    const state = this.state();
    const number = (state.rounds.at(-1)?.number ?? 0) + 1;
    const variants = this.guided() ? MOOD_IDS : LETTERS;
    this.setState({ ...state, rounds: [...state.rounds, { number, note, variants }] });
  }

  protected addPin(position: { x: number; y: number }) {
    const id = this.pinKey();
    this.allPins.update((all) => ({
      ...all,
      [id]: [...(all[id] ?? []), { ...position, text: 'Neuer Kommentar' }],
    }));
    this.tool.set('move');
  }

  public handleKey(event: KeyboardEvent) {
    const target = event.target;
    const typing =
      target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA'].includes(target.tagName));
    if (event.metaKey || event.ctrlKey || typing) return;

    if (event.key === 'Escape') {
      this.previewing.set(false);
      this.selection.set(null);
    } else if (event.code === 'Digit1' && event.shiftKey) this.canvas().fit();
    else if (event.key === '+' || event.key === '=') this.canvas().zoomBy(1.25);
    else if (event.key === '-') this.canvas().zoomBy(1 / 1.25);
    else if (event.key === 'v' || event.key === 'V') this.tool.set('move');
    else if (event.key === 'c' || event.key === 'C') this.tool.set('comment');
  }

  private setState(state: NodeState) {
    if (this.guided()) {
      this.guideState.set(state);
    } else {
      const id = this.nodeId();
      this.overrides.update((all) => ({ ...all, [id]: state }));
    }
    this.selection.set(null);
  }
}
