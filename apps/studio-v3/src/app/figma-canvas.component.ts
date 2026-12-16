import {
  Component,
  computed,
  effect,
  ElementRef,
  input,
  output,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { BUTTON_IMPORTS, ICON_IMPORTS, MINUS_ICON, PLUS_ICON, provideIcons } from '@ethlete/components';
import { AutoSurfaceDirective } from '@ethlete/core';
import {
  boundsOf,
  FigmaFrame,
  FigmaPin,
  FigmaSelection,
  LABEL_OFFSET,
  layoutOf,
  SET_STATES,
  SET_VARIANTS,
} from './figma-layout';
import { ProductNode } from './frames.data';
import { PreviewBoxComponent } from './preview-box.component';

const MIN_SCALE = 0.1;
const MAX_SCALE = 4;
const FIT_PADDING = 72;
const CLICK_SLOP = 3;

@Component({
  selector: 'et-figma-canvas',
  template: `
    <div
      #viewport
      [class.cursor-grabbing]="dragging()"
      [class.cursor-crosshair]="tool() === 'comment'"
      (pointerdown)="startPan($event)"
      (pointermove)="pan($event)"
      (pointerup)="endPan($event)"
      (pointercancel)="endPan($event)"
      (wheel)="zoomWheel($event)"
      class="absolute inset-0 touch-none overflow-hidden bg-et-surface-next-background select-none"
    >
      <div #layer [style.transform]="transform()" class="absolute top-0 left-0 origin-top-left">
        @for (frame of frames(); track frame.id) {
          <div
            [style.left.px]="frame.x"
            [style.top.px]="frame.y - LABEL_OFFSET"
            [style.width.px]="frame.w"
            class="absolute flex flex-col"
          >
            <span
              [class.bg-et-tone-brand-fill]="isFrameSelected(frame)"
              [class.text-et-tone-brand-on-fill]="isFrameSelected(frame)"
              [class.text-et-surface-text-muted]="!isFrameSelected(frame)"
              (click)="chooseFrame(frame)"
              (keydown.enter)="chooseFrame(frame)"
              class="h-7 w-fit max-w-full cursor-pointer truncate rounded-sm px-1.5 text-sm leading-7"
              role="button"
              tabindex="0"
            >
              {{ frame.label }}
            </span>
          </div>
          <div
            [style.left.px]="frame.x"
            [style.top.px]="frame.y"
            [style.width.px]="frame.w"
            [style.height.px]="frame.h"
            [class.outline-2]="isFrameSelected(frame)"
            [class.outline-et-tone-brand-fill]="isFrameSelected(frame)"
            [class.border-dashed]="frame.kind === 'set'"
            [class.border-et-tone-brand-fill]="frame.kind === 'set'"
            [class.border-et-surface-border]="frame.kind !== 'set'"
            (click)="chooseFrame(frame)"
            (keydown.enter)="chooseFrame(frame)"
            class="absolute overflow-hidden rounded-lg border bg-et-surface-background"
            role="button"
            tabindex="0"
          >
            @switch (frame.kind) {
              @case ('set') {
                <div class="grid h-full grid-cols-[auto_repeat(4,1fr)] grid-rows-[auto_repeat(3,1fr)] gap-3 p-6">
                  <span></span>
                  @for (state of STATES; track state) {
                    <span class="text-xs text-et-surface-text-muted">{{ state }}</span>
                  }
                  @for (variant of VARIANTS; track variant) {
                    <span class="flex w-20 items-center text-xs text-et-surface-text-muted">{{ variant }}</span>
                    @for (state of STATES; track state) {
                      <div
                        [class.outline-2]="selection()?.id === cellId(variant, state)"
                        [class.outline-et-tone-brand-fill]="selection()?.id === cellId(variant, state)"
                        (click)="$event.stopPropagation(); chooseCell(variant, state)"
                        (keydown.enter)="chooseCell(variant, state)"
                        class="flex cursor-pointer items-center justify-center rounded-md bg-et-surface-next-background"
                        role="button"
                        tabindex="0"
                      >
                        <span class="h-6 w-1/2 rounded-sm bg-et-tone-brand-fill"></span>
                      </div>
                    }
                  }
                </div>
              }
              @case ('desktop') {
                <et-preview-box [label]="node().name" class="h-full p-3" device="desktop" />
              }
              @case ('phone') {
                <et-preview-box [label]="node().name" class="h-full p-2" device="phone" />
              }
              @case ('variant') {
                <et-preview-box [label]="frame.label" class="h-full p-3" device="desktop" />
              }
              @default {
                <div class="flex h-full flex-col gap-2 p-4">
                  <span class="min-h-0 flex-1 rounded-md bg-et-tone-brand-fill"></span>
                  <span class="h-5 rounded-sm bg-et-surface-next-background"></span>
                </div>
              }
            }
          </div>
        }
      </div>
      @for (pin of pinsOnScreen(); track $index) {
        <span
          [style.left.px]="pin.left"
          [style.top.px]="pin.top"
          class="pointer-events-none absolute flex size-7 -translate-y-full items-center justify-center rounded-full rounded-bl-none bg-et-tone-brand-fill text-xs font-semibold text-et-tone-brand-on-fill"
        >
          {{ $index + 1 }}
        </span>
      }
    </div>
    <div
      (pointerdown)="$event.stopPropagation()"
      class="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-et-surface-border bg-et-surface-background p-1"
      etAutoSurface
    >
      <button
        (click)="zoomBy(1 / 1.25)"
        et-button
        type="button"
        size="sm"
        variant="transparent"
        color="surface"
        aria-label="Verkleinern"
      >
        <i etIcon="et-minus"></i>
      </button>
      <span class="w-12 text-center text-sm">{{ percent() }}%</span>
      <button
        (click)="zoomBy(1.25)"
        et-button
        type="button"
        size="sm"
        variant="transparent"
        color="surface"
        aria-label="Vergrößern"
      >
        <i etIcon="et-plus"></i>
      </button>
      <button (click)="fit()" et-button type="button" size="sm" variant="transparent" color="surface">Einpassen</button>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, ICON_IMPORTS, AutoSurfaceDirective, PreviewBoxComponent],
  providers: [provideIcons(MINUS_ICON, PLUS_ICON)],
  host: { class: 'relative block min-h-0 min-w-0 flex-1' },
})
export class FigmaCanvasComponent {
  public node = input.required<ProductNode>();

  public tool = input<'move' | 'comment'>('move');
  public selection = input<FigmaSelection | null>(null);
  public pins = input<FigmaPin[]>([]);
  public choose = output<FigmaSelection | null>();
  public pinAdd = output<{ x: number; y: number }>();
  private layer = viewChild.required<ElementRef<HTMLElement>>('layer');
  private viewport = viewChild.required<ElementRef<HTMLElement>>('viewport');

  protected readonly LABEL_OFFSET = LABEL_OFFSET;
  protected readonly STATES = SET_STATES;
  protected readonly VARIANTS = SET_VARIANTS;

  protected frames = computed(() => layoutOf(this.node()));
  public scale = signal(1);
  public tx = signal(0);
  public ty = signal(0);
  protected dragging = signal(false);
  private pressed = false;

  protected transform = computed(() => `translate(${this.tx()}px, ${this.ty()}px) scale(${this.scale()})`);
  protected percent = computed(() => Math.round(this.scale() * 100));
  protected pinsOnScreen = computed(() =>
    this.pins().map((pin) => ({ left: this.tx() + pin.x * this.scale(), top: this.ty() + pin.y * this.scale() })),
  );

  private start = { x: 0, y: 0 };
  private last = { x: 0, y: 0 };

  constructor() {
    effect(() => {
      this.node();
      untracked(() => requestAnimationFrame(() => this.fit()));
    });
  }

  public fit() {
    const element = this.viewport().nativeElement;
    const bounds = boundsOf(this.frames());
    const scale = Math.min(
      (element.clientWidth - FIT_PADDING * 2) / bounds.width,
      (element.clientHeight - FIT_PADDING * 2) / bounds.height,
      1,
    );
    this.scale.set(scale);
    this.tx.set((element.clientWidth - bounds.width * scale) / 2 - bounds.left * scale);
    this.ty.set((element.clientHeight - bounds.height * scale) / 2 - bounds.top * scale);
  }

  public zoomBy(factor: number, origin?: { x: number; y: number }) {
    const element = this.viewport().nativeElement;
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, this.scale() * factor));
    const ratio = next / this.scale();
    const x = origin?.x ?? element.clientWidth / 2;
    const y = origin?.y ?? element.clientHeight / 2;
    this.tx.set(x - (x - this.tx()) * ratio);
    this.ty.set(y - (y - this.ty()) * ratio);
    this.scale.set(next);
  }

  protected isFrameSelected(frame: FigmaFrame) {
    return this.selection()?.id === frame.id;
  }

  protected cellId(variant: string, state: string) {
    return `set:${variant}:${state}`;
  }

  protected chooseFrame(frame: FigmaFrame) {
    if (this.tool() === 'comment') return;

    this.choose.emit({ id: frame.id, label: frame.label, props: this.propsOf(frame) });
  }

  protected chooseCell(variant: string, state: string) {
    if (this.tool() === 'comment') return;

    this.choose.emit({
      id: this.cellId(variant, state),
      label: `${variant} · ${state}`,
      props: [
        ['Variante', variant],
        ['Zustand', state],
        ['Größe', 'M'],
      ],
    });
  }

  protected zoomWheel(event: WheelEvent) {
    event.preventDefault();
    const rect = this.viewport().nativeElement.getBoundingClientRect();
    this.zoomBy(Math.exp(-event.deltaY * 0.002), { x: event.clientX - rect.left, y: event.clientY - rect.top });
  }

  protected startPan(event: PointerEvent) {
    if (event.button > 1) return;

    this.pressed = true;
    this.start = { x: event.clientX, y: event.clientY };
    this.last = this.start;
  }

  protected pan(event: PointerEvent) {
    if (!this.pressed) return;

    if (!this.dragging()) {
      if (Math.hypot(event.clientX - this.start.x, event.clientY - this.start.y) <= CLICK_SLOP) return;

      this.dragging.set(true);
      this.viewport().nativeElement.setPointerCapture(event.pointerId);
    }

    this.tx.update((value) => value + event.clientX - this.last.x);
    this.ty.update((value) => value + event.clientY - this.last.y);
    this.last = { x: event.clientX, y: event.clientY };
  }

  protected endPan(event: PointerEvent) {
    const wasClick = this.pressed && !this.dragging();
    this.pressed = false;
    this.dragging.set(false);
    if (!wasClick || event.type === 'pointercancel') return;

    if (this.tool() === 'comment') {
      const rect = this.viewport().nativeElement.getBoundingClientRect();
      this.pinAdd.emit({
        x: (event.clientX - rect.left - this.tx()) / this.scale(),
        y: (event.clientY - rect.top - this.ty()) / this.scale(),
      });
    } else if (event.target === this.viewport().nativeElement || event.target === this.layer().nativeElement) {
      this.choose.emit(null);
    }
  }

  private propsOf(frame: FigmaFrame): [string, string][] {
    switch (frame.kind) {
      case 'set':
        return [
          ['Variante', `${SET_VARIANTS.length} Varianten`],
          ['Zustand', `${SET_STATES.length} Zustände`],
          ['Größe', 'M'],
        ];
      case 'desktop':
        return [
          ['Gerät', 'Desktop'],
          ['Breite', '1440'],
          ['Daten', 'Normal'],
        ];
      case 'phone':
        return [
          ['Gerät', 'Handy'],
          ['Breite', '390'],
          ['Daten', 'Normal'],
        ];
      case 'variant':
        return [
          ['Runde', '2'],
          ['Basis', 'B'],
          ['Größe', 'M'],
        ];
      default:
        return [
          ['Typ', 'Wert'],
          ['Verwendet', 'ja'],
        ];
    }
  }
}
