import { Component, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS, CARD_IMPORTS, FORM_FIELD_IMPORTS, INPUT_IMPORTS } from '@ethlete/components';
import { AutoSurfaceDirective } from '@ethlete/core';
import { FlowRun } from './flow-run';
import { FLOWS, FlowId, PARTS, PRODUCTS } from './frames.data';
import { PreviewBoxComponent } from './preview-box.component';

type Entry =
  | { kind: 'divider'; text: string }
  | { kind: 'agent'; text: string }
  | { kind: 'user'; text: string }
  | { kind: 'decided'; title: string; pick: string };

@Component({
  selector: 'et-frame-conversation',
  template: `
    <nav class="flex w-60 shrink-0 flex-col gap-5 overflow-auto border-r border-et-surface-border p-4">
      <span class="text-lg font-semibold">{{ PRODUCTS[1]!.name }}</span>
      <div class="flex flex-col gap-1">
        <span class="text-xs font-semibold text-et-surface-text-muted">Abläufe</span>
        @for (flow of FLOWS; track flow.id) {
          <button
            [variant]="run.flowId() === flow.id ? 'tonal' : 'transparent'"
            [color]="run.flowId() === flow.id ? 'brand' : 'surface'"
            (click)="openFlow(flow.id)"
            class="justify-start"
            et-button
            type="button"
            size="sm"
          >
            {{ flow.title }}
          </button>
        }
      </div>
      @for (group of PARTS; track group.group) {
        <div class="flex flex-col gap-1">
          <span class="text-xs font-semibold text-et-surface-text-muted">{{ group.group }}</span>
          @for (item of group.items; track item) {
            <button
              [variant]="part() === item ? 'tonal' : 'transparent'"
              (click)="part.set(part() === item ? null : item)"
              class="justify-start"
              et-button
              type="button"
              size="sm"
              color="surface"
            >
              {{ item }}
            </button>
          }
        </div>
      }
    </nav>
    <section class="flex min-w-0 flex-1 flex-col">
      <div class="flex min-h-0 flex-1 flex-col-reverse overflow-auto">
        <div class="mx-auto flex w-full max-w-5xl flex-col gap-4 px-6 py-8">
          @for (entry of thread(); track $index) {
            @switch (entry.kind) {
              @case ('divider') {
                <div class="flex items-center gap-3 text-xs font-semibold text-et-surface-text-muted">
                  <span class="h-px flex-1 bg-et-surface-border"></span>{{ entry.text }}
                  <span class="h-px flex-1 bg-et-surface-border"></span>
                </div>
              }
              @case ('agent') {
                <p class="m-0 max-w-xl text-base">{{ entry.text }}</p>
              }
              @case ('user') {
                <p class="m-0 max-w-xl self-end rounded-lg bg-et-surface-background px-4 py-2 text-base" etAutoSurface>
                  {{ entry.text }}
                </p>
              }
              @case ('decided') {
                <div class="flex items-center gap-3 rounded-lg border border-et-surface-border px-4 py-2 text-sm">
                  <span class="text-et-surface-text-muted">{{ entry.title }}</span>
                  <span class="font-semibold">{{ entry.pick }}</span>
                  <span class="ml-auto text-xs text-et-surface-text-muted">entschieden</span>
                </div>
              }
            }
          }
          @if (run.step().options.length > 0) {
            <et-card class="flex flex-col gap-4">
              <div class="flex items-baseline gap-3">
                <span class="text-lg font-semibold">{{ run.step().title }}</span>
                <span class="text-sm text-et-surface-text-muted">{{ run.step().question }}</span>
              </div>
              @if (run.step().options.length > 1) {
                <div class="grid grid-cols-3 gap-3">
                  @for (option of run.step().options; track option) {
                    <et-preview-box [label]="run.step().title + ' ' + option" class="h-28" />
                  }
                </div>
              }
              <div class="flex flex-wrap gap-2">
                @for (option of run.step().options; track option) {
                  <button (click)="decide(option)" et-button type="button" size="sm" variant="outline">
                    {{ option }}
                  </button>
                }
              </div>
            </et-card>
          } @else {
            <div class="flex flex-wrap gap-2">
              @for (flow of FLOWS; track flow.id) {
                @if (flow.id !== 'start') {
                  <button (click)="openFlow(flow.id)" et-button type="button" size="sm" variant="tonal">
                    {{ flow.id === 'aenderungen' ? 'Etwas ändern' : 'Weiter mit ' + flow.title }}
                  </button>
                }
              }
            </div>
          }
        </div>
      </div>
      <div class="mx-auto flex w-full max-w-5xl items-center gap-2 px-6 pb-6">
        <et-form-field class="flex-1">
          <et-input [(value)]="draft" placeholder="Schreib dem Agenten …" aria-label="Nachricht" />
        </et-form-field>
        <button (click)="send()" et-button type="button">Senden</button>
      </div>
    </section>
    @if (part(); as current) {
      <aside
        class="flex w-xl shrink-0 flex-col gap-4 border-l border-et-surface-border bg-et-surface-background p-4"
        etAutoSurface
      >
        <div class="flex items-center gap-2">
          <span class="text-lg font-semibold">{{ current }}</span>
          <button
            (click)="part.set(null)"
            class="ml-auto"
            et-button
            type="button"
            size="sm"
            variant="transparent"
            color="surface"
          >
            Schließen
          </button>
        </div>
        <et-preview-box [label]="current" class="h-64" />
        <et-preview-box [label]="current + ' · Handy'" class="h-64 w-40" device="phone" />
        <button (click)="changePart(current)" et-button type="button" size="sm" variant="outline">
          Im Gespräch ändern
        </button>
      </aside>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, CARD_IMPORTS, FORM_FIELD_IMPORTS, INPUT_IMPORTS, AutoSurfaceDirective, PreviewBoxComponent],
  host: { class: 'flex h-full' },
})
export class FrameConversationComponent {
  protected readonly FLOWS = FLOWS;
  protected readonly PARTS = PARTS;
  protected readonly PRODUCTS = PRODUCTS;
  protected run = new FlowRun();
  protected part = signal<string | null>(null);
  protected draft = signal('');
  protected thread = signal<Entry[]>([
    { kind: 'divider', text: 'Start' },
    { kind: 'agent', text: 'Hallo! Erzähl mir in ein paar Sätzen, worum es in deinem Produkt geht.' },
  ]);

  protected decide(option: string) {
    const step = this.run.step();
    this.run.choose(option);
    this.thread.update((thread) => [...thread, { kind: 'decided', title: step.title, pick: option }]);
    this.run.next();

    const next = this.run.step();
    const text = this.run.isLast()
      ? `${next.question} Wie geht es weiter?`
      : `Gut. Als Nächstes: ${next.title}. Hier sind meine Vorschläge.`;
    this.thread.update((thread) => [...thread, { kind: 'agent', text }]);
  }

  protected openFlow(id: FlowId) {
    this.run.open(id);
    const flow = this.run.flow();
    this.thread.update((thread) => [
      ...thread,
      { kind: 'divider', text: flow.title },
      { kind: 'agent', text: `${flow.summary}. ${this.run.step().question}` },
    ]);
  }

  protected changePart(name: string) {
    this.thread.update((thread) => [...thread, { kind: 'user', text: `Ich möchte ${name} ändern.` }]);
    this.part.set(null);
    this.openFlow('aenderungen');
  }

  protected send() {
    const text = this.draft().trim();
    if (!text) return;

    this.thread.update((thread) => [
      ...thread,
      { kind: 'user', text },
      { kind: 'agent', text: 'Notiert. Ich baue das in die nächste Runde ein.' },
    ]);
    this.draft.set('');
  }
}
