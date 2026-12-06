import {
  booleanAttribute,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { CANVAS_LABELS } from '../../i18n/canvas-labels';
import { SKETCHES_LABELS } from '../../i18n/sketches-labels';
import { moveArrowOf } from './move-arrow';

type MarkBox = { left: number; top: number; width: number; height: number };

/** A changed area of the shot; with `from`, the new place of a part that moved there from `from`. */
export type VariantCellMark = MarkBox & { from?: MarkBox };

/** An edge of the frame where the crop cuts the picture. */
export type VariantCellEdge = 'top' | 'right' | 'bottom' | 'left';

const CUT_EDGE: Record<VariantCellEdge, string> = {
  top: 'inset-x-0 top-0 h-0 border-t-2',
  right: 'inset-y-0 right-0 w-0 border-l-2',
  bottom: 'inset-x-0 bottom-0 h-0 border-t-2',
  left: 'inset-y-0 left-0 w-0 border-l-2',
};

// Chromium and WebKit rasterize a scaled-down iframe's 16 px dot-grid gradient tile as a solid grey fill once
// the tile drops below one CSS pixel, so a cell this small shows its picture instead of the live frame.
const THUMBNAIL_SCALE = 1 / 16;

@Component({
  selector: 'ethlete-variant-cell',
  templateUrl: './variant-cell.component.html',
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
  host: {
    class: 'group/sk-shot row-span-2 grid min-w-0 grid-rows-subgrid gap-y-space-1',
    '[attr.data-sk-state]': 'state()',
    '[attr.data-sk-variant]': 'variant() || null',
    '[attr.data-sk-changed]': 'changed() || null',
    '[attr.data-sk-inherited]': 'inherited() ? "" : null',
    '[attr.data-sk-thumbnail]': 'thumbnail() ? "" : null',
    '[style.grid-column]': 'column()',
    '[style.grid-row]': 'line()',
    '[style.--sk-scale]': 'scale()',
  },
})
export class VariantCellComponent {
  public state = input('');
  public stateName = input<string | undefined>(undefined);
  public variant = input('');
  public changed = input('');

  public column = input<number | null>(null);
  public line = input<number | null>(null);
  public scale = input(1);
  public labelFont = input(13);
  public previewScale = input(1);
  public labelHidden = input(false);
  public stateHidden = input(false, { transform: booleanAttribute });
  public same = input(false);
  public inherited = input(false);
  public loading = input(false);
  public frameKey = input('');
  public width = input(0);
  public height = input<number>();
  public shown = input<number>();
  public crop = input<string | null>(null);
  public marks = input<readonly VariantCellMark[]>([]);
  public cut = input<readonly VariantCellEdge[]>([]);
  public screen = input<'whole' | 'crop' | null>(null);
  public selected = input(false);
  public live = input(false);
  public screenToggle = output();
  public frameRef = viewChild<ElementRef<HTMLElement>>('frame');
  public labelRowRef = viewChild<ElementRef<HTMLElement>>('labelRow');
  public stateLabelRef = viewChild<ElementRef<HTMLElement>>('stateLabel');

  protected readonly LABELS = SKETCHES_LABELS;
  protected readonly CANVAS_LABELS = CANVAS_LABELS;
  protected readonly CUT_EDGE = CUT_EDGE;

  protected dimmed = computed(() => this.same() || this.inherited());
  protected note = computed(() => (this.inherited() ? this.LABELS.fromSdk : this.same() ? this.LABELS.unchanged : ''));
  protected chromeZoom = computed(() => (this.previewScale() === 1 ? null : 1 / this.previewScale()));
  protected frameWidth = computed(() => this.width() * this.scale());
  protected thumbnail = computed(() => this.scale() <= THUMBNAIL_SCALE);
  protected shownHeight = computed(() => this.shown() ?? this.height() ?? 0);
  protected arrows = computed(() =>
    this.marks().flatMap((mark) => {
      const arrow = mark.from ? moveArrowOf(mark.from, mark) : null;

      return arrow ? [arrow] : [];
    }),
  );
}
