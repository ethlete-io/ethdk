import { afterNextRender, Component, computed, ElementRef, signal, viewChild, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { AutoSurfaceDirective } from '@ethlete/core';
import { InspectorComponent } from './inspector.component';
import { NodeTreeComponent } from './node-tree.component';
import { NodeViewComponent } from './node-view.component';
import { NODE_GROUPS, NODES, nodesOfKind, NodeKind, PRODUCTS } from './frames.data';
import { PreviewBoxComponent } from './preview-box.component';

const GAP = 24;
const ORIGIN_X = 40;

const TILE: Record<NodeKind, { w: number; h: number; y: number }> = {
  grundlage: { w: 200, h: 140, y: 60 },
  baustein: { w: 200, h: 140, y: 300 },
  seite: { w: 320, h: 200, y: 540 },
};

const MIN_SCALE = 0.2;
const MAX_SCALE = 2;

type Placed = { id: string; name: string; kind: NodeKind; open: boolean; x: number; y: number; w: number; h: number };

const PLACED: Placed[] = NODES.map((item) => {
  const size = TILE[item.kind];
  const index = nodesOfKind(item.kind).findIndex((candidate) => candidate.id === item.id);

  return {
    id: item.id,
    name: item.name,
    kind: item.kind,
    open: item.open,
    x: ORIGIN_X + index * (size.w + GAP),
    y: size.y,
    w: size.w,
    h: size.h,
  };
});

const WORLD_WIDTH = Math.max(...PLACED.map((item) => item.x + item.w)) + ORIGIN_X;
const WORLD_HEIGHT = Math.max(...PLACED.map((item) => item.y + item.h)) + 60;

@Component({
  selector: 'et-frame-board',
  template: `
    <aside class="flex w-64 shrink-0 flex-col border-r border-et-surface-border bg-et-surface-background" etAutoSurface>
      <div class="flex flex-col border-b border-et-surface-border px-4 py-3">
        <span class="text-base font-semibold">{{ PRODUCTS[0]!.name }}</span>
        <span class="text-xs text-et-surface-text-muted">Board</span>
      </div>
      <et-node-tree [selected]="selected()" (choose)="jumpTo($event)" class="min-h-0 flex-1" />
    </aside>
    <section class="relative flex min-w-0 flex-1 flex-col">
      @if (opened(); as openId) {
        <div class="flex min-h-0 flex-1 flex-col gap-4 p-6">
          <div>
            <button (click)="opened.set(null)" et-button type="button" size="sm" variant="transparent" color="surface">
              ‹ Board
            </button>
          </div>
          <et-node-view [nodeId]="openId" class="min-h-0 flex-1" />
        </div>
      } @else {
        <div
          #viewport
          [class.cursor-grabbing]="panning"
          (pointerdown)="startPan($event)"
          (pointermove)="pan($event)"
          (pointerup)="endPan()"
          (pointercancel)="endPan()"
          (wheel)="zoomWheel($event)"
          class="relative min-h-0 flex-1 cursor-grab touch-none overflow-hidden bg-et-surface-next-background select-none"
        >
          <div [style.transform]="transform()" class="absolute top-0 left-0 origin-top-left will-change-transform">
            @for (group of GROUPS; track group.kind) {
              <span
                [style.left.px]="40"
                [style.top.px]="tileTop(group.kind) - 28"
                class="absolute text-sm font-semibold text-et-surface-text-muted"
              >
                {{ group.label }}
              </span>
            }
            @for (item of PLACED; track item.id) {
              <div
                [style.left.px]="item.x"
                [style.top.px]="item.y"
                [style.width.px]="item.w"
                [style.height.px]="item.h"
                [class.outline-2]="item.id === selected()"
                [class.outline-et-tone-brand-fill]="item.id === selected()"
                (pointerdown)="$event.stopPropagation()"
                (click)="selected.set(item.id)"
                (dblclick)="opened.set(item.id)"
                (keydown.enter)="opened.set(item.id)"
                (keydown.space)="selected.set(item.id)"
                class="absolute flex cursor-pointer flex-col gap-2 rounded-lg border border-et-surface-border bg-et-surface-background p-3"
                role="button"
                tabindex="0"
              >
                <div class="flex items-center gap-2">
                  <span class="text-sm font-semibold">{{ item.name }}</span>
                  @if (item.open) {
                    <span class="size-2 shrink-0 rounded-full bg-et-tone-warning-fill"></span>
                  }
                </div>
                @switch (item.kind) {
                  @case ('seite') {
                    <et-preview-box [label]="item.name" class="min-h-0 flex-1" device="desktop" />
                  }
                  @case ('baustein') {
                    <div class="grid flex-1 grid-cols-2 gap-2">
                      <span class="rounded-sm bg-et-surface-next-background"></span>
                      <span class="rounded-sm bg-et-surface-next-background"></span>
                      <span class="rounded-sm bg-et-surface-next-background"></span>
                      <span class="rounded-sm bg-et-surface-next-background"></span>
                    </div>
                  }
                  @default {
                    <div class="flex flex-1 gap-2">
                      <span class="flex-1 rounded-sm bg-et-tone-brand-fill"></span>
                      <span class="flex-1 rounded-sm bg-et-surface-next-background"></span>
                      <span class="flex-1 rounded-sm bg-et-surface-next-background"></span>
                    </div>
                  }
                }
              </div>
            }
          </div>
          <div
            (pointerdown)="$event.stopPropagation()"
            class="absolute bottom-4 left-4 flex items-center gap-1 rounded-lg border border-et-surface-border bg-et-surface-background p-1"
            etAutoSurface
          >
            <button (click)="zoomBy(1 / 1.25)" et-button type="button" size="sm" variant="transparent" color="surface">
              −
            </button>
            <span class="w-12 text-center text-sm">{{ percent() }}%</span>
            <button (click)="zoomBy(1.25)" et-button type="button" size="sm" variant="transparent" color="surface">
              +
            </button>
            <button (click)="fit()" et-button type="button" size="sm" variant="transparent" color="surface">
              Einpassen
            </button>
          </div>
        </div>
      }
    </section>
    <aside class="flex w-xl shrink-0 flex-col border-l border-et-surface-border bg-et-surface-background" etAutoSurface>
      @if (selected(); as id) {
        <et-inspector [nodeId]="id" (jump)="jumpTo($event)" />
      } @else {
        <span class="p-4 text-sm text-et-surface-text-muted">Nichts ausgewählt</span>
      }
    </aside>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    BUTTON_IMPORTS,
    AutoSurfaceDirective,
    InspectorComponent,
    NodeTreeComponent,
    NodeViewComponent,
    PreviewBoxComponent,
  ],
  host: { class: 'flex h-full' },
})
export class FrameBoardComponent {
  private viewport = viewChild<ElementRef<HTMLElement>>('viewport');
  protected readonly PRODUCTS = PRODUCTS;
  protected readonly GROUPS = NODE_GROUPS;

  protected readonly PLACED = PLACED;
  protected selected = signal<string | null>(null);
  protected opened = signal<string | null>(null);
  public scale = signal(0.6);
  public tx = signal(0);
  public ty = signal(0);

  protected panning = false;
  private last = { x: 0, y: 0 };

  protected transform = computed(() => `translate(${this.tx()}px, ${this.ty()}px) scale(${this.scale()})`);
  protected percent = computed(() => Math.round(this.scale() * 100));

  constructor() {
    afterNextRender(() => this.fit());
  }

  protected tileTop(kind: NodeKind) {
    return TILE[kind].y;
  }

  protected fit() {
    this.opened.set(null);
    const element = this.viewport()?.nativeElement;
    if (!element) return;

    const scale = Math.min(element.clientWidth / WORLD_WIDTH, element.clientHeight / WORLD_HEIGHT, 1);
    this.scale.set(scale);
    this.tx.set((element.clientWidth - WORLD_WIDTH * scale) / 2);
    this.ty.set(24);
  }

  protected jumpTo(id: string) {
    this.selected.set(id);
    this.opened.set(null);

    requestAnimationFrame(() => {
      const element = this.viewport()?.nativeElement;
      const item = PLACED.find((candidate) => candidate.id === id);
      if (!element || !item) return;

      const scale = Math.max(this.scale(), 0.8);
      this.scale.set(scale);
      this.tx.set(element.clientWidth / 2 - (item.x + item.w / 2) * scale);
      this.ty.set(element.clientHeight / 2 - (item.y + item.h / 2) * scale);
    });
  }

  protected zoomBy(factor: number, origin?: { x: number; y: number }) {
    const element = this.viewport()?.nativeElement;
    if (!element) return;

    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, this.scale() * factor));
    const ratio = next / this.scale();
    const x = origin?.x ?? element.clientWidth / 2;
    const y = origin?.y ?? element.clientHeight / 2;
    this.tx.set(x - (x - this.tx()) * ratio);
    this.ty.set(y - (y - this.ty()) * ratio);
    this.scale.set(next);
  }

  protected zoomWheel(event: WheelEvent) {
    event.preventDefault();
    const rect = this.viewport()?.nativeElement.getBoundingClientRect();
    if (!rect) return;

    this.zoomBy(Math.exp(-event.deltaY * 0.002), { x: event.clientX - rect.left, y: event.clientY - rect.top });
  }

  protected startPan(event: PointerEvent) {
    this.panning = true;
    this.last = { x: event.clientX, y: event.clientY };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  protected pan(event: PointerEvent) {
    if (!this.panning) return;

    this.tx.update((value) => value + event.clientX - this.last.x);
    this.ty.update((value) => value + event.clientY - this.last.y);
    this.last = { x: event.clientX, y: event.clientY };
  }

  protected endPan() {
    this.panning = false;
  }
}
