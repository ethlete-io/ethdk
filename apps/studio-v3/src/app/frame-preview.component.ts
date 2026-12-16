import { Component, computed, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS, FORM_FIELD_IMPORTS, INPUT_IMPORTS, SEGMENTED_BUTTON_IMPORTS } from '@ethlete/components';
import { AutoSurfaceDirective } from '@ethlete/core';
import { FlowRun } from './flow-run';
import { COMMENTS, FLOWS, FlowId, PRODUCTS } from './frames.data';
import { PreviewBoxComponent } from './preview-box.component';

@Component({
  selector: 'et-frame-preview',
  template: `
    <section class="flex min-w-0 flex-1 flex-col gap-4 p-6">
      <div class="flex items-center gap-3">
        <span class="text-lg font-semibold">{{ PRODUCTS[0]!.name }}</span>
        <span class="text-sm text-et-surface-text-muted">/ {{ run.flow().title }} / {{ run.step().title }}</span>
        <span class="ml-auto text-sm text-et-surface-text-muted">Live-Vorschau</span>
      </div>
      <div class="grid min-h-0 flex-1 grid-cols-[1fr_auto] gap-6">
        <div class="flex min-h-0 flex-col gap-2">
          <span class="text-xs text-et-surface-text-muted">Desktop</span>
          <et-preview-box [label]="shown()" class="flex-1" device="desktop" />
        </div>
        <div class="flex min-h-0 w-64 flex-col gap-2">
          <span class="text-xs text-et-surface-text-muted">Handy</span>
          <et-preview-box [label]="shown()" class="flex-1" device="phone" />
        </div>
      </div>
    </section>
    <aside class="flex w-lg shrink-0 flex-col border-l border-et-surface-border bg-et-surface-background" etAutoSurface>
      <div class="flex flex-col gap-3 border-b border-et-surface-border p-4">
        <span class="text-xs font-semibold text-et-surface-text-muted">Ablauf</span>
        <et-segmented-button-group
          [value]="run.flowId()"
          (valueChange)="openFlow($event)"
          size="sm"
          stretch
          aria-label="Ablauf"
        >
          @for (flow of FLOWS; track flow.id) {
            <et-segmented-button [value]="flow.id">{{ flow.title }}</et-segmented-button>
          }
        </et-segmented-button-group>
        <div class="flex flex-wrap gap-1">
          @for (flowStep of run.flow().steps; track flowStep.id; let index = $index) {
            <button
              [variant]="index === run.stepIndex() ? 'tonal' : 'transparent'"
              [color]="index === run.stepIndex() ? 'brand' : 'surface'"
              (click)="run.stepIndex.set(index)"
              et-button
              type="button"
              size="xs"
            >
              {{ index < run.stepIndex() ? '✓ ' : '' }}{{ flowStep.title }}
            </button>
          }
        </div>
      </div>
      <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4">
        <span class="text-base font-semibold">{{ run.step().question }}</span>
        @for (round of run.rounds(); track round.label) {
          <div class="flex flex-col gap-2">
            <span class="text-xs font-semibold text-et-surface-text-muted">{{ round.label }}</span>
            <div class="flex flex-wrap gap-2">
              @for (variant of round.variants; track variant) {
                <button
                  [variant]="run.pick() === variant ? 'filled' : 'outline'"
                  (click)="run.choose(variant)"
                  et-button
                  type="button"
                  size="sm"
                >
                  {{ variant }}
                </button>
              }
            </div>
          </div>
        } @empty {
          <span class="text-sm text-et-surface-text-muted">
            {{ run.step().options.length ? run.step().options[0] : 'Nichts zu wählen.' }}
          </span>
        }
        <div class="flex gap-2">
          <button
            [disabled]="run.stepIndex() === 0"
            (click)="run.back()"
            et-button
            type="button"
            size="sm"
            variant="transparent"
            color="surface"
          >
            Zurück
          </button>
          <button [disabled]="run.isLast()" (click)="run.next()" class="ml-auto" et-button type="button" size="sm">
            Weiter
          </button>
        </div>
      </div>
      <div class="flex flex-col gap-3 border-t border-et-surface-border p-4">
        <span class="text-xs font-semibold text-et-surface-text-muted">Kommentare</span>
        @for (comment of comments(); track $index) {
          <div class="flex flex-col text-sm">
            <span class="text-xs text-et-surface-text-muted">{{ comment.author }}</span>
            <span>{{ comment.text }}</span>
          </div>
        }
        <div class="flex items-end gap-2">
          <et-form-field class="flex-1" size="sm">
            <et-input [(value)]="draft" placeholder="Kommentar zur Vorschau" aria-label="Kommentar" />
          </et-form-field>
          <button (click)="send()" et-button type="button" size="sm" variant="outline">Senden</button>
        </div>
      </div>
    </aside>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    BUTTON_IMPORTS,
    FORM_FIELD_IMPORTS,
    INPUT_IMPORTS,
    SEGMENTED_BUTTON_IMPORTS,
    AutoSurfaceDirective,
    PreviewBoxComponent,
  ],
  host: { class: 'flex h-full' },
})
export class FramePreviewComponent {
  protected readonly FLOWS = FLOWS;
  protected readonly PRODUCTS = PRODUCTS;
  protected run = new FlowRun();
  protected draft = signal('');
  protected comments = signal(COMMENTS);
  protected shown = computed(() => this.run.pick() ?? `${this.run.flow().title} · ${this.run.step().title}`);

  protected openFlow(id: unknown) {
    this.run.open(id as FlowId);
  }

  protected send() {
    const text = this.draft().trim();
    if (!text) return;

    this.comments.update((comments) => [...comments, { author: 'Du', text }]);
    this.draft.set('');
  }
}
