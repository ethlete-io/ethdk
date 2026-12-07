import { httpResource } from '@angular/common/http';
import { Component, computed, signal, ViewEncapsulation } from '@angular/core';
import { DirectionCellComponent } from './direction-cell.component';
import { StudioLogoComponent } from './logo/studio-logo.component';
import { ShellMainComponent } from './shell/shell-main.component';
import { SketchSummary } from './sketch.types';
import { SketchTreeComponent, SketchTreeGroup } from './tree/sketch-tree.component';
import { TreeRowStatus } from './tree/tree-row-item.component';

const TREE_STATUS: Partial<Record<string, TreeRowStatus>> = { 'in progress': 'in-progress', ready: 'ready' };

const keyOf = (sketch: SketchSummary) => sketch.product + '/' + sketch.id;

@Component({
  selector: 'et-studio-v2-root',
  template: `
    <et-shell-main [product]="product()" [products]="products()" (productChange)="pickProduct($event)">
      <et-studio-logo [busy]="sketches.isLoading()" shellMainStudio />
      <et-sketch-tree [groups]="tree()" (activate)="selectedKey.set($event)" shellMainSide />
      @for (sketch of shown(); track sketch.product + '/' + sketch.id) {
        <div
          class="box-border size-full overflow-auto p-space-5 pl-[calc(var(--st-shell-inset-left,0px)+var(--space-5))]"
        >
          <h2 class="m-0 mb-space-4 font-ui-strong text-ui-lg text-et-surface-text">
            {{ sketch.target ?? sketch.id }}
          </h2>
          @for (round of sketch.rounds; track round.key) {
            <section class="mb-space-5 flex flex-col gap-space-2">
              <h3 class="m-0 text-ui-sm text-et-surface-text-muted">{{ round.title ?? round.key }}</h3>
              <div class="flex items-start gap-space-2">
                @for (direction of sketch.directions; track direction.key) {
                  @if (direction.round === round.key) {
                    <et-direction-cell [direction]="direction" />
                  }
                }
              </div>
            </section>
          }
        </div>
      }
    </et-shell-main>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [DirectionCellComponent, ShellMainComponent, SketchTreeComponent, StudioLogoComponent],
  host: { class: 'flex h-dvh overflow-hidden' },
})
export class AppComponent {
  protected sketches = httpResource<SketchSummary[]>(() => '/api/sketches');
  protected selectedKey = signal<string | null>(null);

  private all = computed(() => this.sketches.value() ?? []);

  protected products = computed(() => [...new Set(this.all().map((sketch) => sketch.product))]);

  public selected = computed(() => {
    const all = this.all();

    return all.find((sketch) => keyOf(sketch) === this.selectedKey()) ?? all[0] ?? null;
  });

  protected shown = computed(() => {
    const sketch = this.selected();

    return sketch ? [sketch] : [];
  });

  protected product = computed(() => this.selected()?.product ?? '');

  protected tree = computed<SketchTreeGroup[]>(() =>
    this.products().map((product) => ({
      label: product,
      items: this.all()
        .filter((sketch) => sketch.product === product)
        .map((sketch) => ({
          key: keyOf(sketch),
          label: sketch.target ?? sketch.id,
          status: TREE_STATUS[sketch.status ?? ''],
          selected: sketch === this.selected(),
        })),
    })),
  );

  protected pickProduct(product: string) {
    const first = this.all().find((sketch) => sketch.product === product);

    if (first) this.selectedKey.set(keyOf(first));
  }
}
