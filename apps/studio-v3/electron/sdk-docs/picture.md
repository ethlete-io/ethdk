# picture

## `et-picture`

A responsive image: `<figure><picture><source…><img></picture><figcaption></figure>` from a list of sources.

- `sources`: `(string | PictureSource)[]`; default `[]`. The `<source>` candidates, in the order the browser should consider them - first match wins, so put the most specific `media` and the most modern `type` first.
- `defaultSrc`: `string | PictureSource`; not set by default. The `<img>` behind the sources: what a browser loads when no `<source>` matched, and the element every `<picture>` needs - a `<picture>` with no `<img>` renders nothing at all.
- `alt`: `string`; required. The image's alternative text.
- `figcaption`: `string`; not set by default. A visible caption, rendered as `<figcaption>` after the image.
- `priority`: `boolean`; default `false`. Load this image eagerly and at high priority, instead of lazily.
- `width`: `number`; not set by default. The image's intrinsic width in px, set as the `width` attribute.
- `height`: `number`; not set by default. The image's intrinsic height in px, set as the `height` attribute.
- `aspectRatio`: `string | number`; not set by default. The ratio to hold the image's box at, e.g. `16 / 9`.
- `sizes`: `string`; not set by default. How much space the image will occupy, for sources using width descriptors.
- `fit`: `fill`, `none`, `contain`, `cover`, `scale-down`; not set by default. How the image fills its box.
- `position`: `string`; not set by default. The part of the image to keep in view when `fit` crops it, as a CSS `object-position` value: `'top'`, `'left bottom'`, or a focal point such as `'30% 20%'`.

## `ng-template[etPictureError]`

What to show when the image fails to load.

## `ng-template[etPicturePlaceholder]`

What to show while the image is still loading - a blurred `data:` URI, a solid block, a [skeleton](/components/skeleton).

## Functions

Called in the class, imported from `@ethlete/components`.

- `extractFirstImageUrl(source: string | PictureSource | null): string | null` The first URL out of a srcset, for the `<img src>` fallback a `<picture>` still needs - a browser that matches no `<source>` (or doesn't support `<picture>` at all) loads the `img`. Descriptors are stripped, and a `data:` URI is returned whole rather than split on its commas - base64 payloads contain them, so treating one as a candidate list would truncate the image.
- `normalizePictureSizes(sizes: string | string[] | null | undefined): string | null` `sizes` as the attribute wants it. An array is the readable way to author one, so both forms are taken.
- `normalizePictureSource(source: string | PictureSource): PictureSource` A source in its full form, with the mime type filled in from the URL where it wasn't given. The type is what lets a browser skip a `<source>` it can't decode without downloading it, so it is worth inferring - but a URL that carries no extension (a signed CDN URL, an API endpoint) can't be inferred from, which warns in dev rather than throwing: the browser will simply try the source.
- `toPictureDimension(value: unknown): number | null`
- `withPictureBaseUrl(source: PictureSource, config: PictureConfig | null): PictureSource` A source with the configured `baseUrl` applied to each srcset candidate, so sources can be authored as the paths an API returns. Absolute, protocol-relative and `data:` URLs pass through unchanged.

## Types

- `PictureConfig`:
  - `baseUrl?`: `string`. Prefixed onto every relative `srcset` entry, so sources can be authored as API paths.
- `PictureSource`: One candidate set for a `<picture>`, i.e. one `<source>` element. Made by `normalizePictureSource`, `withPictureBaseUrl`.
  - `type?`: `string | null`. The image's mime type, e.g. `image/webp`.
  - `srcset`: `string`. A single URL, or a comma-separated candidate list with descriptors.
  - `sizes?`: `string | null`. How much space the image will take, so the browser can pick a candidate before it has laid the page out.
  - `media?`: `string | null`. The media query this source applies to - this is what makes art direction possible, as opposed to merely picking a resolution.

## Variables

`--et-picture-img-transform`, `--et-picture-img-transition`
