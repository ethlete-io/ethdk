# paged-query-trigger

## `[etPagedQueryTrigger]`

Fetches the next (or previous) page of a paged query stack when the host element scrolls into view.

- `etPagedQueryTrigger`: `AnyPagedQueryStack`; required.
- `direction`: `previous`, `next`; default `next`. Which end of the stack the host sits at: `next` after the last item, `previous` before the first.
- `root`: `HTMLElement | ElementRef<HTMLElement>`; not set by default. The element whose bounds count as "in view".
- `rootMargin`: `string`; default `200px`.
- `disabled`: `boolean`; default `false`.
