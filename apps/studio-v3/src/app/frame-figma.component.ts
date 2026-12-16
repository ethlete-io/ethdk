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
import { FigmaPin, FigmaSelection } from './figma-layout';
import { FigmaSectionComponent } from './figma-section.component';
import {
  DATASETS,
  kindLabel,
  LETTERS,
  NodeState,
  NODES,
  nodeById,
  nodeStateOf,
  PRODUCTS,
  USAGE_TITLE,
} from './frames.data';
import { NodeTreeComponent } from './node-tree.component';
import { PreviewBoxComponent } from './preview-box.component';

@Component({
  selector: 'et-frame-figma',
  template: `
    <aside class="flex w-64 shrink-0 flex-col border-r border-et-surface-border bg-et-surface-background" etAutoSurface>
      <div class="flex flex-col gap-1 border-b border-et-surface-border px-4 py-3">
        <span class="text-base font-semibold">{{ PRODUCTS[0]!.name }}</span>
        @if (suggestion(); as next) {
          <button
            (click)="nodeId.set(next.id)"
            class="w-fit text-left text-xs text-et-surface-text-muted hover:text-et-surface-text"
            type="button"
          >
            Nächster Schritt: {{ next.name }}
          </button>
        }
      </div>
      <et-node-tree [selected]="nodeId()" (choose)="nodeId.set($event)" class="min-h-0 flex-1" />
    </aside>

    <section class="flex min-w-0 flex-1 flex-col">
      <div
        class="flex h-12 shrink-0 items-center border-b border-et-surface-border bg-et-surface-background px-3"
        etAutoSurface
      >
        <div class="w-1/3"></div>
        <div class="flex min-w-0 flex-1 items-center justify-center gap-1.5 text-sm">
          <span class="text-et-surface-text-muted"
            >{{ node().kind === 'baustein' ? 'Bausteine' : node().kind === 'seite' ? 'Seiten' : 'Grundlagen' }} /</span
          >
          <span class="truncate font-semibold">{{ node().name }}</span>
          @if (selection(); as picked) {
            <span class="truncate text-et-surface-text-muted">/ {{ picked.label }}</span>
          }
        </div>
        <div class="flex w-1/3 justify-end">
          <button (click)="previewing.set(true)" et-button type="button" size="sm" variant="outline">
            <i etIcon="et-play"></i>
            Vorschau
          </button>
        </div>
      </div>
      <div class="relative flex min-h-0 flex-1">
        <et-figma-canvas
          [(tool)]="tool"
          [node]="node()"
          [state]="state()"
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
    NodeTreeComponent,
    PreviewBoxComponent,
  ],
  providers: [provideIcons(PLAY_ICON)],
  host: { class: 'flex h-full', '(document:keydown)': 'handleKey($event)' },
})
export class FrameFigmaComponent {
  private canvas = viewChild.required(FigmaCanvasComponent);

  protected readonly PRODUCTS = PRODUCTS;
  protected readonly DATASETS = DATASETS;

  protected nodeId = signal('knopf');
  protected tool = signal<'move' | 'comment'>('move');
  protected selection = signal<FigmaSelection | null>(null);
  protected previewing = signal(false);
  protected dataset = signal('Normal');
  public overrides = signal<Record<string, NodeState>>({});
  public allPins = signal<Record<string, FigmaPin[]>>({});
  public dismissed = signal<string | null>(null);

  protected node = computed(() => nodeById(this.nodeId()));
  protected kind = computed(() => kindLabel(this.node().kind));
  protected state = computed(() => this.overrides()[this.nodeId()] ?? nodeStateOf(this.node()));
  protected pins = computed(() => this.allPins()[this.nodeId()] ?? []);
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
  protected suggestion = computed(() =>
    NODES.find(
      (item) => item.open && item.kind === 'grundlage' && item.id !== this.nodeId() && item.id !== this.dismissed(),
    ),
  );

  constructor() {
    effect(() => {
      this.nodeId();
      this.selection.set(null);
      this.previewing.set(false);
    });
  }

  protected adopt() {
    this.setState({ current: true, rounds: [] });
  }

  protected continueWork() {
    const name = this.selection()?.variant?.name;
    if (name) this.addRound(`Weiter an ${name}`);
  }

  protected addRound(note: string) {
    const state = this.state();
    const number = (state.rounds.at(-1)?.number ?? 0) + 1;
    this.setState({ ...state, rounds: [...state.rounds, { number, note, variants: LETTERS }] });
  }

  protected addPin(position: { x: number; y: number }) {
    const id = this.nodeId();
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
    const id = this.nodeId();
    this.overrides.update((all) => ({ ...all, [id]: state }));
    this.selection.set(null);
  }
}
