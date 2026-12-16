import { Component, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS, CARD_IMPORTS, PROGRESS_STEPS_IMPORTS } from '@ethlete/components';
import { FlowRun } from './flow-run';
import { FLOWS, FlowId, PARTS, Product, PRODUCTS } from './frames.data';
import { PreviewBoxComponent } from './preview-box.component';

@Component({
  selector: 'et-frame-guided',
  template: `
    @if (inFlow()) {
      <div class="flex h-full flex-col">
        <div class="flex items-center gap-4 border-b border-et-surface-border px-6 py-3">
          <button (click)="inFlow.set(false)" et-button type="button" size="sm" variant="transparent" color="surface">
            ← {{ product()?.name ?? 'Übersicht' }}
          </button>
          <span class="text-base font-semibold">{{ run.flow().title }}</span>
          <span class="ml-auto text-sm text-et-surface-text-muted">
            Schritt {{ run.stepIndex() + 1 }} von {{ run.flow().steps.length }}
          </span>
        </div>
        <div class="border-b border-et-surface-border px-6 py-4">
          <et-progress-steps>
            @for (flowStep of run.flow().steps; track flowStep.id; let index = $index) {
              <et-progress-step [stepState]="run.stateOf(index)">{{ flowStep.title }}</et-progress-step>
            }
          </et-progress-steps>
        </div>
        <section class="flex min-h-0 w-full flex-1 flex-col gap-6 px-16 py-8">
          <h1 class="m-0 text-2xl font-semibold">{{ run.step().question }}</h1>
          @if (run.step().options.length === 0) {
            <div class="grid h-120 grid-cols-[3fr_1fr] gap-6">
              <et-preview-box [label]="run.flow().title + ' · Ergebnis'" device="desktop" />
              <et-preview-box [label]="run.flow().title + ' · Handy'" device="phone" />
            </div>
          } @else if (run.step().options.length === 1) {
            <et-card class="flex flex-col gap-3">
              <span class="text-sm text-et-surface-text-muted">{{ run.step().options[0] }}</span>
              <div class="h-24 rounded-md border border-dashed border-et-surface-border"></div>
            </et-card>
          } @else {
            <div class="grid grid-cols-3 gap-6">
              @for (option of run.step().options; track option) {
                <et-card class="flex min-h-0 flex-col gap-3">
                  <et-preview-box [label]="run.step().title + ' ' + option" class="aspect-4/3" />
                  <button
                    [variant]="run.pick() === option ? 'filled' : 'outline'"
                    (click)="run.choose(option)"
                    et-button
                    type="button"
                    size="sm"
                  >
                    {{ run.pick() === option ? 'Gewählt' : option + ' wählen' }}
                  </button>
                </et-card>
              }
            </div>
          }
          <div class="flex items-center gap-3">
            <button
              [disabled]="run.stepIndex() === 0"
              (click)="run.back()"
              et-button
              type="button"
              variant="transparent"
              color="surface"
            >
              Zurück
            </button>
            <span class="flex-1"></span>
            @if (run.isLast()) {
              <button (click)="finish()" et-button type="button">Zum Projekt</button>
            } @else {
              <button (click)="run.next()" et-button type="button">Weiter</button>
            }
          </div>
        </section>
      </div>
    } @else if (product(); as current) {
      <div class="flex flex-col gap-8 px-16 py-10">
        <div class="flex items-center gap-4">
          <button (click)="product.set(null)" et-button type="button" size="sm" variant="transparent" color="surface">
            ← Alle Produkte
          </button>
          <h1 class="m-0 text-2xl font-semibold">{{ current.name }}</h1>
          <span class="text-sm text-et-surface-text-muted">{{ current.status }}</span>
        </div>
        <div class="grid grid-cols-3 gap-6">
          @for (flow of FLOWS; track flow.id) {
            <et-card class="flex flex-col gap-3">
              <span class="text-lg font-semibold">{{ flow.title }}</span>
              <span class="text-sm text-et-surface-text-muted">{{ flow.summary }}</span>
              <span class="text-xs text-et-surface-text-muted">{{ flow.steps.length }} Schritte</span>
              <button (click)="startFlow(flow.id)" et-button type="button" size="sm" variant="outline">
                {{ flow.id === 'aenderungen' ? 'Änderung wünschen' : flow.title + ' öffnen' }}
              </button>
            </et-card>
          }
        </div>
        <div class="grid grid-cols-3 gap-6">
          @for (group of PARTS; track group.group) {
            <div class="flex flex-col gap-2">
              <span class="text-sm font-semibold text-et-surface-text-muted">{{ group.group }}</span>
              @for (item of group.items; track item) {
                <div class="rounded-md border border-et-surface-border px-3 py-2 text-sm">{{ item }}</div>
              }
            </div>
          }
        </div>
      </div>
    } @else {
      <div class="flex flex-col gap-8 px-16 py-10">
        <h1 class="m-0 text-2xl font-semibold">Deine Produkte</h1>
        <div class="grid grid-cols-4 gap-6">
          @for (item of PRODUCTS; track item.id) {
            <et-card class="flex flex-col gap-3">
              <et-preview-box [label]="item.name" class="aspect-4/3" />
              <span class="text-lg font-semibold">{{ item.name }}</span>
              <span class="text-sm text-et-surface-text-muted">{{ item.status }}</span>
              <button (click)="product.set(item)" et-button type="button" size="sm" variant="outline">Öffnen</button>
            </et-card>
          }
          <et-card class="flex flex-col items-center justify-center gap-3 border-dashed">
            <span class="text-lg font-semibold">Neues Produkt</span>
            <span class="text-center text-sm text-et-surface-text-muted">Mit ein paar Sätzen beginnen</span>
            <button (click)="newProduct()" et-button type="button" size="sm">Loslegen</button>
          </et-card>
        </div>
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, CARD_IMPORTS, PROGRESS_STEPS_IMPORTS, PreviewBoxComponent],
  host: { class: 'block h-full overflow-auto' },
})
export class FrameGuidedComponent {
  protected readonly FLOWS = FLOWS;
  protected readonly PARTS = PARTS;
  protected readonly PRODUCTS = PRODUCTS;
  protected run = new FlowRun();
  protected product = signal<Product | null>(null);
  protected inFlow = signal(false);

  protected startFlow(id: FlowId) {
    this.run.open(id);
    this.inFlow.set(true);
  }

  protected newProduct() {
    this.product.set({ id: 'neu', name: 'Neues Produkt', status: 'Start läuft' });
    this.startFlow('start');
  }

  protected finish() {
    this.inFlow.set(false);
  }
}
