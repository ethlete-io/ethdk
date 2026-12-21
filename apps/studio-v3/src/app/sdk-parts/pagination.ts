export const PAGINATION_PART = {
  component: 'PaginationComponent',
  shape: 'content',
  host: 'et-pagination',
  attrs: { totalPages: '12' },
  imports: 'PAGINATION_IMPORTS',
  inputs: { size: {} },
  vars: [],
} as const;
