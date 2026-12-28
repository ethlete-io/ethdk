# chart

## `et-bar-chart`

A bar chart with a value axis, category labels, a recessive grid and a visually hidden table view.

Takes as content: `[etBarChartTitle]`, `[etBarChartEmpty]`, `[etBarChartNote]`.

- `colorToken`: `string`; not set by default. The color theme a single-series chart is drawn in, and the fallback for series without a color.
- `data`: `readonly BarChartDatum[] | readonly BarChartSeriesDatum[]`; required. The categories, in order.
- `series`: `readonly BarChartSeries[]`; default `[]`. The series to draw from each datum's `values`.
- `layout`: `grouped`, `stacked`; default `grouped`. How several series share a category.
- `orientation`: `vertical`, `horizontal`; default `vertical`. Which way the bars grow.
- `label`: `string`; required. Names the chart for assistive tech and captions its table view.
- `height`: `number`; default `240`. Height of the plot area in px, excluding the axis labels.
- `tickCount`: `number`; default `5`. Roughly how many value-axis intervals to draw; the axis rounds to a clean 1, 2 or 5 step.
- `maxBarWidth`: `number`; default `24`. The thickest a bar may get in px.
- `categoryLabelSpacing`: `BarChartCategoryLabelSpacing`; such as `auto`; default `auto`. The least room in px a category label gets; when the bands are narrower, only every nth label is shown.
- `valueFormatter`: `ChartValueFormatter`; not set by default. Formats values for the axis, the tooltip and the table.
- `categoryHeader`: `string`; not set by default. The table view's category column header.
- `valueHeader`: `string`; not set by default. The table view's value column header in a single-series chart.

## `[etBarChart]`

Headless bar chart: turns `data` into bar geometry, value-axis ticks, legend entries and the strings a table view needs.

- `data`: `readonly BarChartDatum[] | readonly BarChartSeriesDatum[]`; required. The categories, in order.
- `series`: `readonly BarChartSeries[]`; default `[]`. The series to draw from each datum's `values`.
- `layout`: `grouped`, `stacked`; default `grouped`. How several series share a category.
- `orientation`: `vertical`, `horizontal`; default `vertical`. Which way the bars grow.
- `label`: `string`; required. Names the chart for assistive tech and captions its table view.
- `height`: `number`; default `240`. Height of the plot area in px, excluding the axis labels.
- `tickCount`: `number`; default `5`. Roughly how many value-axis intervals to draw; the axis rounds to a clean 1, 2 or 5 step.
- `maxBarWidth`: `number`; default `24`. The thickest a bar may get in px.
- `categoryLabelSpacing`: `BarChartCategoryLabelSpacing`; such as `auto`; default `auto`. The least room in px a category label gets; when the bands are narrower, only every nth label is shown.
- `valueFormatter`: `ChartValueFormatter`; not set by default. Formats values for the axis, the tooltip and the table.
- `categoryHeader`: `string`; not set by default. The table view's category column header.
- `valueHeader`: `string`; not set by default. The table view's value column header in a single-series chart.

## `[etBarChartPlot]`

The bar chart's name for {@link ChartPlotDirective}: marks the element the bars are laid out in.

## `[etChartPlot]`

Marks the element a chart's marks are laid out in.

## `et-line-chart`

A line chart with a value axis, a category or time axis, a recessive grid, a crosshair tooltip that reads out every series at an x, and a visually hidden table view.

- `colorToken`: `string`; not set by default. The color theme a single-series chart is drawn in, and the fallback for series without a color.
- `data`: `readonly LineChartDatum[] | readonly LineChartSeriesDatum[]`; required. The points, in order.
- `series`: `readonly LineChartSeries[]`; default `[]`. The series to draw from each datum's `values`.
- `label`: `string`; required. Names the chart for assistive tech and captions its table view.
- `area`: `boolean`; default `false`. Fills the space under each line.
- `stacked`: `boolean`; default `false`. Stacks the series on each other - positives up, negatives down - instead of drawing each from zero.
- `includeZero`: `boolean`; default `true`. Whether the value axis includes zero.
- `points`: `boolean`; default `false`. Draws a dot at every point, not only at points no line segment shows.
- `height`: `number`; default `240`. Height of the plot area in px, excluding the axis labels.
- `tickCount`: `number`; default `5`. Roughly how many value-axis intervals to draw; the axis rounds to a clean 1, 2 or 5 step.
- `valueFormatter`: `ChartValueFormatter`; not set by default. Formats values for the axis, the tooltip and the table.
- `dateFormatter`: `LineChartDateFormatter`; not set by default. Formats a time axis' instants for the tooltip, the accessible names and the table.
- `timeZone`: `string`; not set by default. The IANA time zone a time axis is laid out and labelled in.
- `xHeader`: `string`; not set by default. The table view's x column header.
- `categoryHeader`: `string`; not set by default. The table view's x column header on a category axis, while `xHeader` is `null`.
- `dateHeader`: `string`; not set by default. The table view's x column header on a time axis, while `xHeader` is `null`.
- `valueHeader`: `string`; not set by default. The table view's value column header in a single-series chart.

## `[etLineChart]`

Headless line chart: turns `data` into line and area paths, value-axis ticks, x-axis labels, one slice per x that reads out every series, legend entries and the strings a table view needs.

- `data`: `readonly LineChartDatum[] | readonly LineChartSeriesDatum[]`; required. The points, in order.
- `series`: `readonly LineChartSeries[]`; default `[]`. The series to draw from each datum's `values`.
- `label`: `string`; required. Names the chart for assistive tech and captions its table view.
- `area`: `boolean`; default `false`. Fills the space under each line.
- `stacked`: `boolean`; default `false`. Stacks the series on each other - positives up, negatives down - instead of drawing each from zero.
- `includeZero`: `boolean`; default `true`. Whether the value axis includes zero.
- `points`: `boolean`; default `false`. Draws a dot at every point, not only at points no line segment shows.
- `height`: `number`; default `240`. Height of the plot area in px, excluding the axis labels.
- `tickCount`: `number`; default `5`. Roughly how many value-axis intervals to draw; the axis rounds to a clean 1, 2 or 5 step.
- `valueFormatter`: `ChartValueFormatter`; not set by default. Formats values for the axis, the tooltip and the table.
- `dateFormatter`: `LineChartDateFormatter`; not set by default. Formats a time axis' instants for the tooltip, the accessible names and the table.
- `timeZone`: `string`; not set by default. The IANA time zone a time axis is laid out and labelled in.
- `xHeader`: `string`; not set by default. The table view's x column header.
- `categoryHeader`: `string`; not set by default. The table view's x column header on a category axis, while `xHeader` is `null`.
- `dateHeader`: `string`; not set by default. The table view's x column header on a time axis, while `xHeader` is `null`.
- `valueHeader`: `string`; not set by default. The table view's value column header in a single-series chart.

## `[etLineChartSlice]`

One x of an `etLineChart`: the hover, tap and focus target whose tooltip reads out every series.

- `etLineChartSlice`: `number`; required. The slice's position in the chart's `slices()`.
- `etLineChartSliceTooltip`: `TooltipContent`; not set by default.
- `etLineChartSliceDescription`: `string`; not set by default.
- `etLineChartSliceAnchor`: `Element`; not set by default. The element the tooltip points at, when it should differ from the trigger - e.g. one end of a larger hit target.
- `etLineChartSlicePlacement`: `left`, `right`, `top-start`, `top-end`, `top`, `bottom`, `left-start`, `left-end`, `right-start`, `right-end`, `bottom-start`, `bottom-end`; default `top`.
- `etLineChartSliceShowDelay`: `number`; default `300`.

## `et-pie-chart`

A pie chart, or a donut with `innerRadius`, with a legend listing every value and share and a visually hidden table view.

Takes as content: `[etPieChartCenter]`.

- `colorToken`: `string`; not set by default. The accent the slices without a color of their own are drawn in steps of.
- `showTotal`: `boolean`; default `false`. Shows the formatted total in the donut hole, above `totalLabel`.
- `totalLabel`: `string`; not set by default. The caption under the total in the donut hole.
- `data`: `readonly PieChartDatum[]`; required. The slices, in drawing order.
- `label`: `string`; required. Names the chart for assistive tech and captions its table view.
- `size`: `number`; default `200`. The largest the circle's diameter may get in px.
- `innerRadius`: `number`; default `0`. The hole of a donut, as a share of the radius from `0` (a pie) to `0.9`.
- `valueFormatter`: `ChartValueFormatter`; not set by default. Formats values for the legend, the tooltip, the centre total and the table.
- `categoryHeader`: `string`; not set by default. The table view's category column header.
- `valueHeader`: `string`; not set by default. The table view's value column header.
- `shareHeader`: `string`; not set by default. The table view's share column header.

## `[etPieChart]`

Headless pie and donut chart: turns `data` into slice outlines, legend entries with shares, and the strings a table view needs.

- `data`: `readonly PieChartDatum[]`; required. The slices, in drawing order.
- `label`: `string`; required. Names the chart for assistive tech and captions its table view.
- `size`: `number`; default `200`. The largest the circle's diameter may get in px.
- `innerRadius`: `number`; default `0`. The hole of a donut, as a share of the radius from `0` (a pie) to `0.9`.
- `valueFormatter`: `ChartValueFormatter`; not set by default. Formats values for the legend, the tooltip, the centre total and the table.
- `categoryHeader`: `string`; not set by default. The table view's category column header.
- `valueHeader`: `string`; not set by default. The table view's value column header.
- `shareHeader`: `string`; not set by default. The table view's share column header.

## `et-sankey-chart`

A sankey chart: nodes in left-to-right columns, sized by what flows through them, joined by ribbons as wide as their value.

- `colorToken`: `string`; not set by default. The color theme for nodes without their own color or a palette entry.
- `nodes`: `readonly SankeyChartNodeInput[]`; required. The stages of the flow.
- `links`: `readonly SankeyChartLinkInput[]`; required. The flows between nodes.
- `label`: `string`; required. Names the chart for assistive tech and captions its table view.
- `height`: `number`; default `320`. Height of the plot in px.
- `nodeWidth`: `number`; default `12`. Width of a node in px.
- `nodeGap`: `number`; default `12`. Space between the nodes of one column in px.
- `labelWidth`: `number`; default `120`. Room kept for the labels left of the first column and right of the last one in a horizontal flow, in px.
- `valueFormatter`: `ChartValueFormatter`; not set by default. Formats values for the tooltips and the table.
- `incomingLabel`: `string`; not set by default. Names what flows into a node, in its tooltip and description.
- `outgoingLabel`: `string`; not set by default. Names what flows out of a node, in its tooltip and description.
- `sourceHeader`: `string`; not set by default. The table view's source column header.
- `targetHeader`: `string`; not set by default. The table view's target column header.
- `valueHeader`: `string`; not set by default. The table view's value column header.
- `linkSeparator`: `string`; not set by default. The word between source and target in a link's name.
- `linkKeyHint`: `SankeyChartLinkKeyHint`; not set by default. Writes the key hint under a keyboard-focused link's tooltip; `null` shows none.
- `direction`: `vertical`, `horizontal`, `auto`; default `auto`. Which way the flow runs.
- `verticalBelow`: `number`; default `480`. The width in px below which an `auto` direction turns the flow vertical.

## `[etSankeyChart]`

Headless sankey chart: lays `nodes` and `links` out as a left-to-right flow, or top to bottom on a narrow screen (see {@link SankeyChartDirective.direction}) - columns by longest path from the sources, node heights proportional to throughput, ordering that reduces crossings, and a ribbon per link.

- `nodes`: `readonly SankeyChartNodeInput[]`; required. The stages of the flow.
- `links`: `readonly SankeyChartLinkInput[]`; required. The flows between nodes.
- `label`: `string`; required. Names the chart for assistive tech and captions its table view.
- `height`: `number`; default `320`. Height of the plot in px.
- `nodeWidth`: `number`; default `12`. Width of a node in px.
- `nodeGap`: `number`; default `12`. Space between the nodes of one column in px.
- `labelWidth`: `number`; default `120`. Room kept for the labels left of the first column and right of the last one in a horizontal flow, in px.
- `direction`: `vertical`, `horizontal`, `auto`; default `auto`. Which way the flow runs.
- `verticalBelow`: `number`; default `480`. The width in px below which an `auto` direction turns the flow vertical.
- `valueFormatter`: `ChartValueFormatter`; not set by default. Formats values for the tooltips and the table.
- `incomingLabel`: `string`; not set by default. Names what flows into a node, in its tooltip and description.
- `outgoingLabel`: `string`; not set by default. Names what flows out of a node, in its tooltip and description.
- `linkSeparator`: `string`; not set by default. The word between source and target in a link's name.
- `sourceHeader`: `string`; not set by default. The table view's source column header.
- `targetHeader`: `string`; not set by default. The table view's target column header.
- `valueHeader`: `string`; not set by default. The table view's value column header.
- `linkKeyHint`: `SankeyChartLinkKeyHint`; not set by default. Writes the key hint under a keyboard-focused link's tooltip; `null` shows none.

## `[etSankeyChartMark]`

A node or link of an `etSankeyChart`.

- `etSankeyChartMark`: `node`, `link`; required.
- `etSankeyChartMarkKey`: `string`; required. The node's id or the link's `key`.

## Functions

Called in the class, imported from `@ethlete/components`.

- `defaultSankeyChartLinkKeyHint(context: SankeyChartLinkKeyHintContext): string` The English key hint, e.g. `"1 of 2 · ↑↓ next link · Esc back to Reserve"`.

## Types

- `SankeyChartDirection`: `horizontal`, `vertical`. Which way the flow runs: left to right in columns, or top to bottom in rows.
- `SankeyChartLinkKeyHintContext`: Where a keyboard-focused link sits among its source's outgoing links.
  - `position`: `number`.
  - `count`: `number`.
  - `sourceLabel`: `string`.
  - `direction`: `horizontal`, `vertical`.

## Variables

`--et-bar-chart-axis-gap`, `--et-bar-chart-enter-duration`, `--et-bar-chart-font-size`, `--et-line-chart-area-opacity`, `--et-line-chart-axis-gap`, `--et-line-chart-enter-duration`, `--et-line-chart-focus-ring-min-width`, `--et-line-chart-font-size`, `--et-line-chart-line-width`, `--et-line-chart-stacked-area-mix`, `--et-pie-chart-enter-duration`, `--et-pie-chart-enter-stagger`, `--et-pie-chart-font-size`, `--et-pie-chart-legend-gap`, `--et-sankey-chart-enter-duration`, `--et-sankey-chart-font-size`, `--et-sankey-chart-link-dim-opacity`, `--et-sankey-chart-link-highlight-opacity`, `--et-sankey-chart-link-opacity`, `--et-sankey-chart-min-width`
