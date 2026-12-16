import { Component, computed, effect, signal, viewChild, ViewEncapsulation } from '@angular/core';
import {
  BUTTON_IMPORTS,
  ICON_IMPORTS,
  IconDefinition,
  PLAY_ICON,
  provideIcons,
  SELECT_IMPORTS,
  FORM_FIELD_IMPORTS,
} from '@ethlete/components';
import { AutoSurfaceDirective } from '@ethlete/core';
import { FigmaCanvasComponent } from './figma-canvas.component';
import { FigmaPin, FigmaSelection } from './figma-layout';
import { FigmaSectionComponent } from './figma-section.component';
import {
  DATASETS,
  kindLabel,
  NODE_GROUPS,
  NODES,
  nodeById,
  nodesOfKind,
  NodeKind,
  PRODUCTS,
  roundsOfNode,
  USAGE_TITLE,
} from './frames.data';
import { PreviewBoxComponent } from './preview-box.component';

const CURSOR_ICON: IconDefinition = {
  name: 'studio-cursor',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M5 3.5a.5.5 0 0 1 .83-.38l13 10.5a.5.5 0 0 1-.28.88l-5.6.5 3.1 5.7a.5.5 0 0 1-.2.68l-1.7.93a.5.5 0 0 1-.68-.2l-3.1-5.7-3.9 4.1A.5.5 0 0 1 6 20.5z" /></svg>`,
};

const COMMENT_ICON: IconDefinition = {
  name: 'studio-comment',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M12 3a9 9 0 1 1-4.4 16.9L3 21l1.2-4.4A9 9 0 0 1 12 3z" /></svg>`,
};

const GLYPH: Record<NodeKind, string> = { grundlage: '●', baustein: '◆', seite: '▭' };

@Component({
  selector: 'et-frame-figma',
  template: `
    <aside class="flex w-64 shrink-0 flex-col border-r border-et-surface-border bg-et-surface-background" etAutoSurface>
      <div class="flex flex-col gap-1 border-b border-et-surface-border px-4 py-3">
        <span class="text-base font-semibold">{{ PRODUCTS[0]!.name }}</span>
        @if (suggestion(); as next) {
          <button
            (click)="open(next.id)"
            class="w-fit text-left text-xs text-et-surface-text-muted hover:text-et-surface-text"
            type="button"
          >
            Nächster Schritt: {{ next.name }}
          </button>
        }
      </div>
      <div class="flex flex-col gap-0.5 border-b border-et-surface-border p-2">
        <span class="px-2 py-1 text-xs font-semibold text-et-surface-text-muted">Bereiche</span>
        @for (group of GROUPS; track group.kind) {
          <button
            [variant]="group.kind === area() ? 'tonal' : 'transparent'"
            [color]="group.kind === area() ? 'brand' : 'surface'"
            (click)="area.set(group.kind)"
            class="w-full justify-start"
            et-button
            type="button"
            size="sm"
          >
            <span>{{ group.label }}</span>
            <span class="ml-auto text-et-surface-text-muted">{{ countOf(group.kind) }}</span>
          </button>
        }
      </div>
      <div class="flex min-h-0 flex-1 flex-col gap-0.5 overflow-auto p-2">
        <span class="px-2 py-1 text-xs font-semibold text-et-surface-text-muted">Ebenen</span>
        @for (item of items(); track item.id) {
          <button
            [variant]="item.id === nodeId() ? 'tonal' : 'transparent'"
            [color]="item.id === nodeId() ? 'brand' : 'surface'"
            (click)="open(item.id)"
            class="w-full justify-start"
            et-button
            type="button"
            size="sm"
          >
            <span class="w-4 text-et-surface-text-muted">{{ GLYPH[item.kind] }}</span>
            <span>{{ item.name }}</span>
            @if (item.open) {
              <span class="ml-auto size-2 shrink-0 rounded-full bg-et-tone-warning-fill"></span>
            }
          </button>
        }
      </div>
    </aside>

    <section class="flex min-w-0 flex-1 flex-col">
      <div
        class="flex h-12 shrink-0 items-center border-b border-et-surface-border bg-et-surface-background px-3"
        etAutoSurface
      >
        <div class="flex w-1/3 items-center gap-1">
          <button
            [pressed]="tool() === 'move'"
            (click)="tool.set('move')"
            et-button
            type="button"
            size="sm"
            variant="transparent"
            color="surface"
            aria-label="Bewegen (V)"
          >
            <i etIcon="studio-cursor"></i>
          </button>
          <button
            [pressed]="tool() === 'comment'"
            (click)="tool.set('comment')"
            et-button
            type="button"
            size="sm"
            variant="transparent"
            color="surface"
            aria-label="Kommentar (C)"
          >
            <i etIcon="studio-comment"></i>
          </button>
        </div>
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
          [node]="node()"
          [tool]="tool()"
          [selection]="selection()"
          [pins]="pins()"
          (choose)="selection.set($event)"
          (pinAdd)="addPin($event)"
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
      <et-figma-section heading="Varianten">
        @for (round of rounds(); track round.label) {
          <span class="text-xs text-et-surface-text-muted">{{ round.label }}</span>
          <div class="flex flex-wrap gap-2">
            @for (variant of round.variants; track variant) {
              <button
                [variant]="pick() === variant ? 'filled' : 'outline'"
                (click)="choose(variant)"
                et-button
                type="button"
                size="sm"
              >
                {{ variant }}
              </button>
            }
          </div>
        }
        <button [disabled]="!pick()" et-button type="button" size="sm">
          {{ pick() ? 'An ' + pick() + ' weiterarbeiten' : 'Variante wählen' }}
        </button>
        <button et-button type="button" size="sm" variant="transparent" color="surface">Gefällt mir alles nicht</button>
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
            (click)="open(usage.node.id)"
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
    PreviewBoxComponent,
  ],
  providers: [provideIcons(PLAY_ICON, CURSOR_ICON, COMMENT_ICON)],
  host: { class: 'flex h-full', '(document:keydown)': 'handleKey($event)' },
})
export class FrameFigmaComponent {
  private canvas = viewChild.required(FigmaCanvasComponent);

  protected readonly PRODUCTS = PRODUCTS;
  protected readonly GROUPS = NODE_GROUPS;
  protected readonly GLYPH = GLYPH;
  protected readonly DATASETS = DATASETS;

  protected nodeId = signal('knopf');
  protected area = signal<NodeKind>('baustein');
  protected tool = signal<'move' | 'comment'>('move');
  protected selection = signal<FigmaSelection | null>(null);
  protected previewing = signal(false);
  protected dataset = signal('Normal');
  public picks = signal<Record<string, string>>({});
  public allPins = signal<Record<string, FigmaPin[]>>({});
  public dismissed = signal<string | null>(null);

  protected node = computed(() => nodeById(this.nodeId()));
  protected kind = computed(() => kindLabel(this.node().kind));
  protected items = computed(() => nodesOfKind(this.area()));
  protected pins = computed(() => this.allPins()[this.nodeId()] ?? []);
  protected rounds = computed(() => roundsOfNode(this.node()));
  protected pick = computed(() => this.picks()[this.nodeId()] ?? null);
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

  protected countOf(kind: NodeKind) {
    return nodesOfKind(kind).length;
  }

  protected open(id: string) {
    this.area.set(nodeById(id).kind);
    this.nodeId.set(id);
  }

  protected choose(variant: string) {
    this.picks.update((picks) => ({ ...picks, [this.nodeId()]: variant }));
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

    if (event.key === 'Escape') this.previewing.set(false);
    else if (event.code === 'Digit1' && event.shiftKey) this.canvas().fit();
    else if (event.key === '+' || event.key === '=') this.canvas().zoomBy(1.25);
    else if (event.key === '-') this.canvas().zoomBy(1 / 1.25);
    else if (event.key === 'v' || event.key === 'V') this.tool.set('move');
    else if (event.key === 'c' || event.key === 'C') this.tool.set('comment');
  }
}
