import { Component, input, output, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { NODE_GROUPS, nodesOfKind, ProductNode } from './frames.data';

@Component({
  selector: 'et-node-tree',
  template: `
    @for (group of GROUPS; track group.kind) {
      <div class="flex flex-col gap-0.5">
        <button
          (click)="toggle(group.kind)"
          class="w-full justify-start"
          et-button
          type="button"
          size="xs"
          variant="transparent"
          color="surface"
        >
          <span class="w-3 text-et-surface-text-muted">{{ collapsed().has(group.kind) ? '▸' : '▾' }}</span>
          <span class="text-xs font-semibold text-et-surface-text-muted">{{ group.label }}</span>
        </button>
        @if (!collapsed().has(group.kind)) {
          @for (item of NODES_OF(nodes(), group.kind); track item.id) {
            <button
              [variant]="item.id === selected() ? 'tonal' : 'transparent'"
              [color]="item.id === selected() ? 'brand' : 'surface'"
              (click)="choose.emit(item.id)"
              class="w-full justify-start"
              et-button
              type="button"
              size="sm"
            >
              <span class="pl-4">{{ item.name }}</span>
              @if (item.open) {
                <span class="ml-auto size-2 shrink-0 rounded-full bg-et-tone-warning-fill"></span>
              }
            </button>
          }
        }
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
  host: { class: 'flex flex-col gap-3 overflow-auto p-2' },
})
export class NodeTreeComponent {
  public nodes = input<ProductNode[]>([]);
  public selected = input<string | null>(null);
  public choose = output<string>();

  protected readonly GROUPS = NODE_GROUPS;
  protected collapsed = signal(new Set<string>());

  protected readonly NODES_OF = nodesOfKind;

  protected toggle(kind: string) {
    this.collapsed.update((current) => {
      const next = new Set(current);
      if (!next.delete(kind)) next.add(kind);

      return next;
    });
  }
}
