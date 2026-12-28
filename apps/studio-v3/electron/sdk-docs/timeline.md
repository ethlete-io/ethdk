# timeline

## `et-timeline`

A vertical rail of chronological events - an activity feed, an audit log, a match report.

Takes as content: anything.

## `[etTimeline]`

The behavior of a timeline, with no look: the `list` role for the `etTimelineItem`s inside it.

## `et-timeline-item`

One event on an `et-timeline`: a marker on the rail plus whatever content describes it.

Takes as content: `[etTimelineMarker]`, `[etTimelineTime]`, anything.

- `status`: `success`, `warning`, `error`, `complete`, `current`, `upcoming`, `skipped`; not set by default.
- `color`: `ColorThemeInput`; not set by default.

## `[etTimelineItem]`

The behavior of one timeline item, with no look: the `listitem` role, its optional `status` on `data-status`, and `aria-current="step"` on the `current` one.

- `status`: `success`, `warning`, `error`, `complete`, `current`, `upcoming`, `skipped`; not set by default.

## Variables

`--et-timeline-current-ring-width`, `--et-timeline-dot-size`, `--et-timeline-gap`, `--et-timeline-line-color`, `--et-timeline-line-thickness`, `--et-timeline-marker-color`, `--et-timeline-marker-size`, `--et-timeline-rail-gap`, `--et-timeline-time-font-size`, `--et-timeline-upcoming-ring-width`
