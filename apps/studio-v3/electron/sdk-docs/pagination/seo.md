# pagination/seo

## `[etPaginationSeo]`

Opt-in paged-SEO for a paginator.

- `etPaginationSeo`: `(page: number) => string`; not set by default. Maps a page number to its absolute URL - used for the canonical link and prev/next rels.
- `pageTitle`: `(page: number) => string`; not set by default. Optional: maps a page number to a head `<title>` part (return `null` to leave the title untouched, e.g. on page 1).
