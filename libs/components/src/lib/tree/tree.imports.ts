import { TreeDirective, TreeNodeDefDirective, TreeNodeDirective, TreeNodeMarkerDirective } from './headless';
import { TreeComponent } from './tree.component';

export const TREE_IMPORTS = [
  TreeComponent,
  TreeDirective,
  TreeNodeDirective,
  TreeNodeDefDirective,
  TreeNodeMarkerDirective,
] as const;
