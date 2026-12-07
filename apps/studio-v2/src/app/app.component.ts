import { httpResource } from '@angular/common/http';
import { Component, computed, signal, ViewEncapsulation } from '@angular/core';
import { DirectionCellComponent } from './direction-cell.component';
import { SketchSummary } from './sketch.types';

@Component({
  selector: 'et-studio-v2-root',
  template: `
    <nav aria-label="Skizzen">
      <ul>
        @for (sketch of sketches.value() ?? []; track sketch.product + sketch.id) {
          <li>
            <button [attr.aria-current]="sketch === selected()" (click)="selectedId.set(sketch.id)" type="button">
              {{ sketch.product }} / {{ sketch.id }}
            </button>
            <span>{{ sketch.status }}</span>
          </li>
        }
      </ul>
    </nav>
    @if (selected(); as sketch) {
      <main>
        <h2>{{ sketch.target ?? sketch.id }}</h2>
        @for (round of sketch.rounds; track round.key) {
          <section>
            <h3>{{ round.title ?? round.key }}</h3>
            <div class="et-direction-row">
              @for (direction of sketch.directions; track direction.key) {
                @if (direction.round === round.key) {
                  <et-direction-cell [direction]="direction" />
                }
              }
            </div>
          </section>
        }
      </main>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [DirectionCellComponent],
  styles: `
    et-studio-v2-root {
      display: flex;
      gap: 24px;
    }
    et-studio-v2-root .et-direction-row {
      display: flex;
      gap: 16px;
      overflow-x: auto;
    }
  `,
})
export class AppComponent {
  protected sketches = httpResource<SketchSummary[]>(() => '/api/sketches');
  protected selectedId = signal<string | null>(null);
  protected selected = computed(() => {
    const all = this.sketches.value() ?? [];
    return all.find((sketch) => sketch.id === this.selectedId()) ?? all[0] ?? null;
  });
}
