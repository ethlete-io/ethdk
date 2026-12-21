export const BREADCRUMB_PART = {
  component: 'BreadcrumbComponent',
  shape: 'wrapped',
  host: 'et-breadcrumb',
  attrs: {},
  imports: 'BREADCRUMB_IMPORTS',
  inputs: {},
  vars: [],
  item: {
    tag: 'ng-template',
    directive: 'etBreadcrumbItemTemplate',
    inner: { tag: 'span', directive: 'etBreadcrumbItem' },
  },
} as const;
