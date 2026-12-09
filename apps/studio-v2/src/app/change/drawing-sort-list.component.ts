import { httpResource } from '@angular/common/http';
import { Component, computed, input, ViewEncapsulation } from '@angular/core';
import { onDirectionChange } from '../direction-changes';
import { ChangeCaseDrawings } from './change-case-list.mjs';

type SingleDestination = { kind: 'sub-part'; part: string } | { kind: 'switch'; switch: string; value: unknown };
type DrawingDestination =
  SingleDestination | { kind: 'combination'; of: SingleDestination[] } | { kind: 'base' } | { kind: 'own' };
type DrawingSortRow = { drawing: ChangeCaseDrawings['drawings'][number]; destination: DrawingDestination | null };
type DrawingSortReply = {
  product: string;
  sketch: string;
  part: string | null;
  source: string | null;
  rows: DrawingSortRow[];
};

/** Lists every old drawing of a page change with the sub-part or switch it was sorted to, or as not sorted yet. */
@Component({
  selector: 'et-drawing-sort-list',
  template: `
    @if (rows(); as all) {
      @if (merging() && summary(); as total) {
        <p class="m-0 text-ui-sm text-et-surface-text" data-drawing-merge-headline>
          {{ total.headline }}
        </p>
        @if (!total.unsorted.length) {
          <p class="m-0 text-ui-sm text-et-surface-text" data-drawing-merge-verdict>
            Jede der {{ total.drawings }} alten Zeichnungen hat ihr Ziel: ein Schalterwert oder ein Zustand im
            Unterteil.
          </p>
        }
      }
      @if (all.length) {
        <ul class="m-0 flex list-none flex-col gap-space-1 p-0">
          @for (row of all; track row.drawing.id) {
            <li
              [attr.data-drawing-sort]="row.drawing.id"
              [attr.data-unsorted]="row.destination ? null : ''"
              class="flex items-baseline gap-space-2 text-ui-sm"
            >
              <span class="text-et-surface-text">{{ row.drawing.label }}</span>
              @if (row.drawing.width; as width) {
                <span class="text-ui-xs text-et-surface-text-muted">{{ width.width }} px</span>
              }
              <span [class]="row.destination ? 'text-et-surface-text' : 'text-et-surface-text-muted italic'">
                {{ row.text }}
              </span>
            </li>
          }
        </ul>
      }
    } @else if (reply.error()) {
      <p class="m-0 text-ui-sm text-et-surface-text-muted" role="alert">Die alten Zeichnungen fehlen.</p>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'flex flex-col gap-space-2', 'data-drawing-sort-list': '' },
})
export class DrawingSortListComponent {
  public product = input.required<string>();
  public sketch = input.required<string>();
  public merging = input(false);

  public reply = httpResource<DrawingSortReply>(
    () => `/api/drawing-sort?product=${encodeURIComponent(this.product())}&sketch=${encodeURIComponent(this.sketch())}`,
  );

  private current = computed(() => {
    const reply = this.reply.hasValue() ? this.reply.value() : null;

    return reply && reply.product === this.product() && reply.sketch === this.sketch() ? reply : null;
  });

  protected rows = computed(() => {
    const rows = this.current()?.rows;
    if (!rows?.some(({ destination }) => destination?.kind !== 'own')) return rows ? [] : null;

    return rows
      .filter(({ destination }) => destination?.kind !== 'own')
      .map((row) => ({ ...row, text: destinationTextOf(row.destination) }));
  });

  protected summary = computed(() => {
    const rows = this.current()?.rows;
    if (!rows?.some(({ destination }) => destination?.kind !== 'own')) return null;
    const singles = rows.flatMap(({ destination }) =>
      !destination || destination.kind === 'base' || destination.kind === 'own'
        ? []
        : destination.kind === 'combination'
          ? destination.of
          : [destination],
    );

    const switches = new Set(singles.flatMap((single) => (single.kind === 'switch' ? [single.switch] : []))).size;
    const today = `Heute ${rows.length} ${rows.length === 1 ? 'Zeichnung' : 'Zeichnungen'}`;

    return {
      drawings: rows.length,
      headline: `${today} · Neu 1 Zeichnung${switches ? `, ${switches} Schalter` : ''}`,
      unsorted: rows.filter(({ destination }) => !destination),
    };
  });

  /** The drawings of the change once the reply is in (none when it failed), undefined while it loads. */
  public drawings = computed((): ChangeCaseDrawings | undefined => {
    const reply = this.current();

    if (reply) return { source: reply.source, drawings: reply.rows.map(({ drawing }) => drawing) };
    return this.reply.error() ? { source: null, drawings: [] } : undefined;
  });

  constructor() {
    onDirectionChange(() => this.reply.reload());
  }
}

const singleTextOf = (destination: SingleDestination) =>
  destination.kind === 'sub-part'
    ? `Teil ${destination.part}`
    : `Schalter ${destination.switch} = ${typeof destination.value === 'string' ? destination.value : JSON.stringify(destination.value)}`;

const destinationTextOf = (destination: DrawingDestination | null) =>
  !destination
    ? 'nicht einsortiert'
    : destination.kind === 'base'
      ? 'Grundfall'
      : destination.kind === 'own'
        ? 'eigener Schalterwert'
        : destination.kind === 'combination'
          ? destination.of.map(singleTextOf).join(' + ')
          : singleTextOf(destination);
