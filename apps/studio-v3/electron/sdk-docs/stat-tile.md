# stat-tile

## `et-stat-tile`

A single headline number with its label, an optional signed delta and an optional trend - the form a value takes when the number is the chart.

Takes as content: anything.

- `label`: `string`; required.
- `value`: `string | number`; required. A number is formatted with `format`; a string is shown as given.
- `format`: `rank`; not set by default. How a numeric value is formatted.
- `unit`: `string`; not set by default. Shown after the value, smaller - `ms`, `users`.
- `delta`: `number`; not set by default. The signed change against the period `caption` names.
- `deltaFormat`: `rank`; not set by default. How the delta is formatted.
- `goodDirection`: `down`, `up`; default `up`. Which direction is good, for the success or error colour.
- `caption`: `string`; not set by default. The comparison the delta is measured against, or any short context line - `vs last month`.
- `align`: `start`, `center`; default `start`. Aligns the label, value, footer and sparkline.
- `labelPosition`: `below`, `above`; default `above`. Shows the label above or below the value.
- `loading`: `boolean`; default `false`. Replaces the value and delta with a skeleton.

## `et-stat-tile-sparkline`

A label-free trend line for a stat tile: the series in the de-emphasis colour, its last value marked in the accent.

- `values`: `readonly number[]`; required. The series, oldest first.

## Variables

`--et-skeleton-gap`, `--et-skeleton-size`, `--et-stat-tile-footer-font-size`, `--et-stat-tile-gap`, `--et-stat-tile-label-font-size`, `--et-stat-tile-label-letter-spacing`, `--et-stat-tile-label-text-transform`, `--et-stat-tile-sparkline-current-size`, `--et-stat-tile-sparkline-gap`, `--et-stat-tile-sparkline-height`, `--et-stat-tile-sparkline-line-width`, `--et-stat-tile-value-font-size`, `--et-stat-tile-value-font-weight`
