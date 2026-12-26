export const SORTABLE_EXAMPLES = {
  'sortable/sortable-default': () =>
    import('./sortable-default.example').then((m) => m.SortableDefaultExampleComponent),
  'sortable/sortable-rows-between': () =>
    import('./sortable-rows-between.example').then((m) => m.SortableRowsBetweenExampleComponent),
};
