import {
  Component,
  computed,
  effect,
  ElementRef,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import {
  BUTTON_IMPORTS,
  FORM_FIELD_IMPORTS,
  ICON_IMPORTS,
  IconDefinition,
  INPUT_IMPORTS,
  MINUS_ICON,
  PLUS_ICON,
  provideIcons,
} from '@ethlete/components';
import { AutoSurfaceDirective } from '@ethlete/core';
import {
  FigmaFrame,
  FigmaLayout,
  FigmaPin,
  FigmaSelection,
  LABEL_OFFSET,
  SET_STATES,
  SET_VARIANTS,
  SWATCHES,
} from './figma-layout';
import { moodById } from './guide.data';
import { MoodSiteComponent } from './mood-site.component';
import { PreviewBoxComponent } from './preview-box.component';

const CURSOR_ICON: IconDefinition = {
  name: 'studio-cursor',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M5 3.5a.5.5 0 0 1 .83-.38l13 10.5a.5.5 0 0 1-.28.88l-5.6.5 3.1 5.7a.5.5 0 0 1-.2.68l-1.7.93a.5.5 0 0 1-.68-.2l-3.1-5.7-3.9 4.1A.5.5 0 0 1 6 20.5z" /></svg>`,
};

const COMMENT_ICON: IconDefinition = {
  name: 'studio-comment',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M12 3a9 9 0 1 1-4.4 16.9L3 21l1.2-4.4A9 9 0 0 1 12 3z" /></svg>`,
};

const FIT_ICON: IconDefinition = {
  name: 'studio-fit',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>`,
};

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
      (scroll)="resetScroll()"
      class="absolute inset-0 touch-none overflow-hidden bg-et-surface-next-background select-none"
    >
      <div #layer [style.transform]="transform()" class="absolute top-0 left-0 origin-top-left">
        @for (frame of layout().frames; track frame.id) {
          <div
            [style.left.px]="frame.x"
            [style.top.px]="frame.y"
            [style.width.px]="frame.w"
            [style.height.px]="frame.h"
            [class.outline-2]="isFrameSelected(frame)"
            [class.outline-et-tone-brand-fill]="isFrameSelected(frame)"
            (click)="chooseFrame(frame)"
            (keydown.enter)="chooseFrame(frame)"
            class="absolute overflow-hidden rounded-lg border border-et-surface-border bg-et-surface-background"
            role="button"
            tabindex="0"
          >
            @switch (frame.kind) {
              @case ('set') {
                <div class="grid h-full grid-cols-[auto_repeat(4,1fr)] grid-rows-[auto_repeat(3,1fr)] gap-3 p-6">
                  <span></span>
                  @for (state of STATES; track state) {
                    <span class="text-sm text-et-surface-text-muted">{{ state }}</span>
                  }
                  @for (variant of VARIANTS; track variant) {
                    <span class="flex w-20 items-center text-sm text-et-surface-text-muted">{{ variant }}</span>
                    @for (state of STATES; track state) {
                      <div
                        [class.outline-2]="selection()?.id === cellId(variant, state)"
                        [class.outline-et-tone-brand-fill]="selection()?.id === cellId(variant, state)"
                        (click)="chooseCell($event, { frame, variant, state })"
                        (keydown.enter)="chooseCell($event, { frame, variant, state })"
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
                <et-preview-box [label]="frame.title" class="h-full p-3" device="desktop" />
              }
              @case ('phone') {
                <et-preview-box [label]="frame.title" class="h-full p-2" device="phone" />
              }
              @case ('site') {
                <et-mood-site [mood]="frame.mood ? MOOD_BY_ID(frame.mood) : null" />
              }
              @case ('site-phone') {
                <et-mood-site [mood]="frame.mood ? MOOD_BY_ID(frame.mood) : null" device="phone" />
              }
              @default {
                <div class="grid h-full grid-cols-3 grid-rows-2 gap-4 p-6">
                  @for (swatch of SWATCHES; track swatch) {
                    <div class="flex flex-col gap-2">
                      <span
                        [class.bg-et-tone-brand-fill]="swatch % 2 === 1"
                        [class.bg-et-surface-next-background]="swatch % 2 === 0"
                        class="min-h-0 flex-1 rounded-md"
                      ></span>
                      <span class="text-xs text-et-surface-text-muted">{{ frame.title }} {{ swatch }}</span>
                    </div>
                  }
                </div>
              }
            }
          </div>
        }
        @if (layout().tile; as tile) {
          <div
            [style.left.px]="tile.x"
            [style.top.px]="tile.y"
            [style.width.px]="tile.w"
            [style.height.px]="tile.h"
            (pointerdown)="$event.stopPropagation()"
            class="absolute flex items-center justify-center rounded-lg border-2 border-dashed border-et-surface-border"
            role="presentation"
          >
            @if (tileOpen()) {
              <div class="flex w-96 flex-col gap-3">
                <span class="text-base font-semibold">Was stört dich?</span>
                <et-form-field>
                  <et-input
                    [(value)]="reason"
                    (keydown.enter)="submitReason()"
                    placeholder="Zum Beispiel: zu laut, zu eng"
                    aria-label="Was stört dich?"
                  />
                </et-form-field>
                <div class="flex gap-2">
                  <button [disabled]="!reason().trim()" (click)="submitReason()" et-button type="button">
                    Neue Runde
                  </button>
                  <button (click)="tileOpen.set(false)" et-button type="button" variant="transparent" color="surface">
                    Abbrechen
                  </button>
                </div>
              </div>
            } @else {
              <button
                (click)="openTile()"
                class="size-full"
                et-button
                type="button"
                variant="transparent"
                color="surface"
              >
                <span class="text-2xl">Gefällt mir alles nicht</span>
              </button>
            }
          </div>
        }
      </div>
      <div class="pointer-events-none absolute inset-0">
        @for (row of rowsOnScreen(); track row.id) {
          <div
            [style.top.px]="row.top"
            [style.left.px]="row.left"
            class="pointer-events-auto absolute flex h-7 items-center"
          >
            @if (row.toggle; as toggle) {
              <button
                [attr.aria-expanded]="toggle.open"
                (click)="toggleRound(toggle.round)"
                et-button
                type="button"
                size="sm"
                variant="transparent"
                color="surface"
              >
                <span class="w-3 text-et-surface-text-muted">{{ toggle.open ? '▾' : '▸' }}</span>
                <span class="text-lg">{{ row.label }}</span>
              </button>
            } @else {
              <span class="rounded-sm bg-et-surface-next-background px-2 text-xl font-semibold whitespace-nowrap">{{
                row.label
              }}</span>
            }
          </div>
        }
        @for (chip of chipsOnScreen(); track chip.frame.id) {
          <span
            [style.left.px]="chip.left"
            [style.top.px]="chip.top"
            [style.max-width.px]="chip.maxWidth"
            [class.bg-et-tone-brand-fill]="isFrameSelected(chip.frame)"
            [class.text-et-tone-brand-on-fill]="isFrameSelected(chip.frame)"
            [class.text-et-surface-text-muted]="!isFrameSelected(chip.frame)"
            [class.bg-et-surface-next-background]="!isFrameSelected(chip.frame)"
            (click)="chooseFrame(chip.frame)"
            (keydown.enter)="chooseFrame(chip.frame)"
            class="pointer-events-auto absolute h-7 cursor-pointer truncate rounded-sm px-1.5 text-base leading-7"
            role="button"
            tabindex="0"
          >
            {{ chip.frame.label }}
          </span>
        }
        @for (mark of marksOnScreen(); track mark.id) {
          <span
            [style.left.px]="mark.left"
            [style.top.px]="mark.top"
            class="absolute h-7 rounded-sm bg-et-tone-brand-fill px-1.5 text-base leading-7 font-semibold whitespace-nowrap text-et-tone-brand-on-fill"
            >Empfehlung</span
          >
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
      @if (selection()?.variant) {
        <span class="mx-1 h-5 w-px bg-et-surface-border"></span>
        <button (click)="adopt.emit()" et-button type="button" size="xs">Übernehmen</button>
        <button (click)="continueWork.emit()" et-button type="button" size="xs" variant="outline">
          Daran weiterarbeiten
        </button>
      }
    </div>
    <div
      (pointerdown)="$event.stopPropagation()"
      class="absolute right-4 bottom-4 flex items-center gap-1 rounded-lg border border-et-surface-border bg-et-surface-background p-1"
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
      <span class="w-11 text-center text-sm">{{ percent() }}%</span>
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
      <button
        (click)="fit()"
        et-button
        type="button"
        size="sm"
        variant="transparent"
        color="surface"
        aria-label="Einpassen"
      >
        <i etIcon="studio-fit"></i>
      </button>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    BUTTON_IMPORTS,
    FORM_FIELD_IMPORTS,
    ICON_IMPORTS,
    INPUT_IMPORTS,
    AutoSurfaceDirective,
    MoodSiteComponent,
    PreviewBoxComponent,
  ],
  providers: [provideIcons(MINUS_ICON, PLUS_ICON, CURSOR_ICON, COMMENT_ICON, FIT_ICON)],
  host: { class: 'relative block min-h-0 min-w-0 flex-1' },
})
export class FigmaCanvasComponent {
  public layout = input.required<FigmaLayout>();
  public fitKey = input.required<string>();
  public tool = model<'move' | 'comment'>('move');
  public selection = input<FigmaSelection | null>(null);
  public pins = input<FigmaPin[]>([]);
  public expanded = model<ReadonlySet<number>>(new Set());
  public choose = output<FigmaSelection | null>();
  public pinAdd = output<{ x: number; y: number }>();
  public adopt = output();
  public continueWork = output();
  public newRound = output<string>();
  private layer = viewChild.required<ElementRef<HTMLElement>>('layer');

  private viewport = viewChild.required<ElementRef<HTMLElement>>('viewport');
  public readonly LABEL_OFFSET = LABEL_OFFSET;
  protected readonly SWATCHES = SWATCHES;
  protected readonly MOOD_BY_ID = moodById;
  protected readonly STATES = SET_STATES;

  protected readonly VARIANTS = SET_VARIANTS;
  protected tileOpen = signal(false);
  protected reason = signal('');
  public scale = signal(1);
  public tx = signal(0);
  public ty = signal(0);
  protected dragging = signal(false);
  private pressed = false;

  protected transform = computed(() => `translate(${this.tx()}px, ${this.ty()}px) scale(${this.scale()})`);
  protected percent = computed(() => Math.round(this.scale() * 100));
  protected rowsOnScreen = computed(() =>
    this.layout().rows.map((row) => ({
      ...row,
      left: this.tx(),
      top: this.ty() + row.anchorY * this.scale() - row.labelsAbove,
    })),
  );
  protected chipsOnScreen = computed(() => {
    const chips = this.layout()
      .frames.filter((frame) => frame.label)
      .map((frame) => ({
        frame,
        left: this.tx() + frame.x * this.scale(),
        top: this.ty() + frame.y * this.scale() - LABEL_OFFSET,
      }));

    return chips.map((chip, index) => {
      const next = chips[index + 1];
      const sameRow = next && next.frame.y === chip.frame.y;

      return {
        ...chip,
        maxWidth: sameRow ? Math.max(next.left - chip.left - 4, 0) : null,
      };
    });
  });
  protected marksOnScreen = computed(() =>
    this.layout()
      .frames.filter((frame) => frame.recommended)
      .map((frame) => ({
        id: frame.id,
        left: this.tx() + frame.x * this.scale(),
        top: this.ty() + (frame.y + frame.h) * this.scale() + 8,
      })),
  );
  protected pinsOnScreen = computed(() =>
    this.pins().map((pin) => ({ left: this.tx() + pin.x * this.scale(), top: this.ty() + pin.y * this.scale() })),
  );

  private start = { x: 0, y: 0 };
  private last = { x: 0, y: 0 };

  constructor() {
    effect(() => {
      this.fitKey();
      untracked(() => {
        this.expanded.set(new Set());
        this.tileOpen.set(false);
        this.reason.set('');
        requestAnimationFrame(() => this.fit('width'));
      });
    });
  }

  public fit(mode: 'all' | 'width' = 'all') {
    const element = this.viewport().nativeElement;
    const bounds = this.layout().bounds;
    const widthScale = (element.clientWidth - FIT_PADDING * 2) / bounds.width;
    const heightScale = (element.clientHeight - FIT_PADDING * 2) / bounds.height;
    const scale = Math.min(mode === 'width' ? widthScale : Math.min(widthScale, heightScale), 1);
    const height = bounds.height * scale;
    this.scale.set(scale);
    this.tx.set((element.clientWidth - bounds.width * scale) / 2);
    this.ty.set(height > element.clientHeight - FIT_PADDING * 2 ? FIT_PADDING : (element.clientHeight - height) / 2);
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
    return this.selection()?.id === frame.selectId;
  }

  protected cellId(variant: string, state: string) {
    return `set:${variant}:${state}`;
  }

  protected resetScroll() {
    const element = this.viewport().nativeElement;
    element.scrollLeft = 0;
    element.scrollTop = 0;
  }

  protected openTile() {
    this.tileOpen.set(true);
    const tile = this.layout().tile;
    if (!tile) return;

    const element = this.viewport().nativeElement;
    this.scale.set(1);
    this.tx.set(element.clientWidth / 2 - (tile.x + tile.w / 2));
    this.ty.set(element.clientHeight / 2 - (tile.y + tile.h / 2));
  }

  protected toggleRound(round: number) {
    this.expanded.update((current) => {
      const next = new Set(current);
      if (!next.delete(round)) next.add(round);

      return next;
    });
  }

  protected submitReason() {
    const text = this.reason().trim();
    if (!text) return;

    this.newRound.emit(text);
  }

  protected chooseFrame(frame: FigmaFrame) {
    if (this.tool() === 'comment') return;

    this.choose.emit({
      id: frame.selectId,
      label: frame.selectLabel,
      props: this.propsOf(frame),
      variant:
        frame.variant && frame.round
          ? { round: frame.round, name: this.letterOf(frame), label: frame.selectLabel }
          : undefined,
    });
  }

  protected chooseCell(event: Event, cell: { frame: FigmaFrame; variant: string; state: string }) {
    const { frame, variant, state } = cell;
    if (this.tool() === 'comment' || frame.variant) return;

    event.stopPropagation();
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

  private letterOf(frame: FigmaFrame) {
    return frame.selectId.split(':')[1] ?? '';
  }

  private propsOf(frame: FigmaFrame): [string, string][] {
    if (frame.variant) {
      return [
        ['Runde', String(frame.round)],
        ['Variante', this.letterOf(frame)],
        ['Basis', 'Aktuell'],
      ];
    }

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
          ['Breite', String(frame.w)],
          ['Daten', 'Normal'],
        ];
      case 'phone':
        return [
          ['Gerät', 'Handy'],
          ['Breite', String(frame.w)],
          ['Daten', 'Normal'],
        ];
      default:
        return [
          ['Typ', 'Wert'],
          ['Verwendet', 'ja'],
        ];
    }
  }
}
