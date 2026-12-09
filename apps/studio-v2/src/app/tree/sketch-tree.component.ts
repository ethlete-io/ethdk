import { Component, input, output, ViewEncapsulation } from '@angular/core';
import { TreeRowItemComponent, TreeRowStatus } from './tree-row-item.component';

export type SketchTreeItem = {
  key: string;
  label: string;
  tag?: string;
  status?: TreeRowStatus;
  selected?: boolean;
  depth?: number;
};

export type SketchTreeGroup = { label: string; items: SketchTreeItem[] };

/** The sketches as a tree: one group row per product with a leaf row per sketch. */
@Component({
  selector: 'et-sketch-tree',
  template: `
    <nav class="flex flex-col gap-px" aria-label="Sketches">
      @for (group of groups(); track group.label) {
        <div
          [item]="{ label: group.label, depth: 0, kind: 'group', expanded: true }"
          et-tree-row-item
          aria-hidden="true"
        ></div>
        <ul [attr.aria-label]="group.label" class="m-0 flex list-none flex-col gap-px p-0" role="group">
          @for (item of group.items; track item.key) {
            <li class="flex flex-col">
              <button
                [item]="{
                  label: item.label,
                  depth: 1 + (item.depth ?? 0),
                  kind: 'leaf',
                  selected: item.selected,
                  status: item.status,
                  layer: item.tag,
                  hint: item.tag ? item.label + ' · ' + item.tag : undefined,
                }"
                [attr.aria-label]="item.tag ? item.label + ' · ' + item.tag : item.label"
                [attr.data-product]="group.label"
                (rowPress)="activate.emit(item.key)"
                class="w-full text-left"
                et-tree-row-item
                type="button"
              ></button>
            </li>
          }
        </ul>
      }
    </nav>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [TreeRowItemComponent],
  host: { class: 'block' },
})
export class SketchTreeComponent {
  public groups = input<SketchTreeGroup[]>([]);

  public activate = output<string>();
}
