import { Component, computed, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { AutoSurfaceDirective } from '@ethlete/core';
import { InspectorComponent } from './inspector.component';
import { NodeTreeComponent } from './node-tree.component';
import { NodeViewComponent } from './node-view.component';
import { NODES, nodesOfKind, PRODUCTS } from './frames.data';

@Component({
  selector: 'et-frame-explorer',
  template: `
    <aside class="flex w-64 shrink-0 flex-col border-r border-et-surface-border bg-et-surface-background" etAutoSurface>
      <div class="flex flex-col border-b border-et-surface-border px-4 py-3">
        <span class="text-base font-semibold">{{ PRODUCTS[0]!.name }}</span>
        <span class="text-xs text-et-surface-text-muted">{{ openCount }} offen</span>
      </div>
      <et-node-tree [selected]="selected()" (choose)="selected.set($event)" class="min-h-0 flex-1" />
    </aside>
    <section class="flex min-w-0 flex-1 flex-col gap-4 p-6">
      @if (suggestion(); as next) {
        <div
          class="flex items-center gap-3 rounded-lg border border-et-surface-border bg-et-surface-background py-2 pr-2 pl-4"
        >
          <span class="text-xs font-semibold text-et-surface-text-muted">Nächster Schritt</span>
          <span class="text-sm">{{ next.name }} fehlt noch – vorschlagen lassen</span>
          <button (click)="selected.set(next.id)" class="ml-auto" et-button type="button" size="sm">Ansehen</button>
          <button
            (click)="dismissed.set(next.id)"
            et-button
            type="button"
            size="sm"
            variant="transparent"
            color="surface"
          >
            Später
          </button>
        </div>
      }
      <et-node-view [nodeId]="selected()" class="min-h-0 flex-1" />
    </section>
    <aside class="flex w-xl shrink-0 flex-col border-l border-et-surface-border bg-et-surface-background" etAutoSurface>
      <et-inspector [nodeId]="selected()" (jump)="selected.set($event)" />
    </aside>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, AutoSurfaceDirective, InspectorComponent, NodeTreeComponent, NodeViewComponent],
  host: { class: 'flex h-full' },
})
export class FrameExplorerComponent {
  protected readonly PRODUCTS = PRODUCTS;
  protected selected = signal('startseite');
  protected dismissed = signal<string | null>(null);

  protected readonly openCount = NODES.filter((item) => item.open).length;

  protected suggestion = computed(() =>
    nodesOfKind('grundlage').find((item) => item.open && item.id !== this.dismissed() && item.id !== this.selected()),
  );
}
