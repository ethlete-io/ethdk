import { Component, computed, input, output, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS, FORM_FIELD_IMPORTS, INPUT_IMPORTS, SEGMENTED_BUTTON_IMPORTS } from '@ethlete/components';
import { DATASETS, kindLabel, nodeById, ProductNode, USAGE_TITLE } from './frames.data';
import { PreviewBoxComponent } from './preview-box.component';

const INITIAL_COMMENTS: Record<string, { author: string; text: string }[]> = {
  kopfzeile: [
    { author: 'Du', text: 'Die Kopfzeile wirkt zu schwer.' },
    { author: 'Agent', text: 'Runde 2 hat eine leichtere Kopfzeile.' },
  ],
};

@Component({
  selector: 'et-inspector',
  template: `
    <div class="flex flex-col gap-3 border-b border-et-surface-border p-4">
      <div class="flex flex-col">
        <span class="text-xs text-et-surface-text-muted">{{ kind() }}</span>
        <span class="text-lg font-semibold">{{ node().name }}</span>
      </div>
      <et-segmented-button-group [(value)]="tab" size="sm" stretch aria-label="Bereich">
        <et-segmented-button value="varianten">Varianten</et-segmented-button>
        <et-segmented-button value="daten">Daten</et-segmented-button>
        <et-segmented-button value="usage">Vorkommen</et-segmented-button>
        <et-segmented-button value="kommentare">Kommentare</et-segmented-button>
      </et-segmented-button-group>
    </div>
    <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4">
      @switch (tab()) {
        @case ('varianten') {
          @for (round of rounds(); track round.label) {
            <div class="flex flex-col gap-2">
              <span class="text-xs font-semibold text-et-surface-text-muted">{{ round.label }}</span>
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
            </div>
          }
          <div class="flex flex-col gap-2">
            <button [disabled]="!pick()" et-button type="button" size="sm">
              {{ pick() ? 'An ' + pick() + ' weiterarbeiten' : 'Variante wählen' }}
            </button>
            <button et-button type="button" size="sm" variant="transparent" color="surface">
              Gefällt mir alles nicht
            </button>
          </div>
        }
        @case ('daten') {
          <et-segmented-button-group [(value)]="dataset" size="sm" stretch aria-label="Datensatz">
            @for (option of DATASETS; track option) {
              <et-segmented-button [value]="option">{{ option }}</et-segmented-button>
            }
          </et-segmented-button-group>
          @if (node().kind === 'grundlage') {
            <span class="text-sm text-et-surface-text-muted">Keine Daten</span>
          } @else {
            <et-preview-box [label]="node().name + ' · ' + dataset()" class="h-48" device="desktop" />
          }
        }
        @case ('usage') {
          <span class="text-xs font-semibold text-et-surface-text-muted">{{ usageTitle() }}</span>
          <div class="flex flex-col gap-1">
            @for (usage of usages(); track usage.node.id) {
              <button
                (click)="jump.emit(usage.node.id)"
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
          </div>
        }
        @case ('kommentare') {
          @for (comment of comments(); track $index) {
            <div class="flex flex-col text-sm">
              <span class="text-xs text-et-surface-text-muted">{{ comment.author }}</span>
              <span>{{ comment.text }}</span>
            </div>
          }
          <div class="flex items-end gap-2">
            <et-form-field class="flex-1" size="sm">
              <et-input [(value)]="draft" placeholder="Kommentar" aria-label="Kommentar" />
            </et-form-field>
            <button (click)="send()" et-button type="button" size="sm" variant="outline">Senden</button>
          </div>
        }
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, FORM_FIELD_IMPORTS, INPUT_IMPORTS, SEGMENTED_BUTTON_IMPORTS, PreviewBoxComponent],
  host: { class: 'flex h-full min-h-0 flex-col' },
})
export class InspectorComponent {
  public nodeId = input.required<string>();
  public jump = output<string>();

  protected readonly DATASETS = DATASETS;
  protected tab = signal('varianten');
  protected dataset = signal('Normal');
  protected draft = signal('');
  public picks = signal<Record<string, string>>({});
  public extraComments = signal<Record<string, { author: string; text: string }[]>>({});

  protected node = computed<ProductNode>(() => nodeById(this.nodeId()));
  protected kind = computed(() => kindLabel(this.node().kind));
  protected usageTitle = computed(() => USAGE_TITLE[this.node().kind]);
  protected usages = computed(() =>
    this.node().usage.map((usage) => ({ node: nodeById(usage.id), count: usage.count })),
  );
  protected pick = computed(() => this.picks()[this.nodeId()] ?? null);
  protected comments = computed(() => [
    ...(INITIAL_COMMENTS[this.nodeId()] ?? []),
    ...(this.extraComments()[this.nodeId()] ?? []),
  ]);
  protected rounds = computed(() => {
    const name = this.node().name;
    const first = { label: 'Runde 1', variants: [`${name} A`, `${name} B`, `${name} C`] };

    return this.node().open
      ? [first]
      : [first, { label: 'Runde 2', variants: [`${name} B + C`, `${name} B, leichter`] }];
  });

  protected choose(variant: string) {
    this.picks.update((picks) => ({ ...picks, [this.nodeId()]: variant }));
  }

  protected send() {
    const text = this.draft().trim();
    if (!text) return;

    const id = this.nodeId();
    this.extraComments.update((all) => ({ ...all, [id]: [...(all[id] ?? []), { author: 'Du', text }] }));
    this.draft.set('');
  }
}
