# scheduler

## `[etSchedulerActionAddAppointment]`

Built-in toolbar action: opens the registered edit surface for a brand-new, blank top-level appointment - see `SchedulerFeatureHost.addAppointment`.

- `etSchedulerActionAddAppointment`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.

## `[etSchedulerAgenda]`

Groups the host `[etScheduler]`'s appointments into an agenda list: one entry per day of the visible range, each holding the appointments that touch it in chain order.

## `et-scheduler-agenda-view`

The default agenda list: one section per visible day, appointments as full-width badges indented by chain depth.

## `[etSchedulerAppointmentDrag]`

Lets appointments already on the calendar be dragged to another time: moved on the month, week and day views, and resized by their edges on the week and day views.

- `etSchedulerAppointmentDrag`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.

## `[etSchedulerBadgeChainCount]`

Built-in badge adornment: a chevron and the appointment's total descendant count (every depth) - hidden for an appointment with no sub-appointments.

- `etSchedulerBadgeChainCount`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.

## `[etSchedulerBadgeColorDot]`

Built-in badge adornment: the small dot in the appointment's own color, ahead of its title.

- `etSchedulerBadgeColorDot`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.

## `[etSchedulerBadgeLocation]`

Built-in badge adornment: the appointment's `location`, with a pin icon - hidden when unset.

- `etSchedulerBadgeLocation`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.

## `[etSchedulerBadgeTimeRange]`

Built-in badge adornment: the appointment's `start`–`end` time, hidden for an all-day appointment.

- `etSchedulerBadgeTimeRange`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.

## `[etSchedulerBadgeTitle]`

Built-in badge adornment: the appointment's title.

- `etSchedulerBadgeTitle`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.

## `et-scheduler`

A calendar scheduler that shows `appointments` on a time grid and lets users create, move and delete them.

- `appointments`: `readonly Appointment<TExtra>[]`; default `[]`. Every appointment the scheduler knows about - not pre-filtered to the visible range.
- `[(view)]`: `day`, `month`, `week`, `agenda`; default `month`. Which view is on screen.
- `[(focusedDate)]`: `Date`. The date every view's visible range is derived from.
- `[(selectedAppointmentId)]`: `string`; not set by default. The currently selected appointment, or `null`.
- `locale`: `Locale`; not set by default.
- `firstDayOfWeek`: `SchedulerWeekStartsOn`; not set by default. Defaults to the locale's week start, else Monday.
- `agendaDays`: `number`; not set by default. How many days the agenda view lists, counted from {@link focusedDate}'s own day rather than from its week - the lever an open-ended "load more as you scroll" agenda grows.
- `businessHours`: `readonly SchedulerBusinessHours[]`; not set by default. The open hours per weekday.
- `nowIndicator`: `boolean`; default `true`. Whether the time grid marks the current time on today's column.
- `etSchedulerBadgeColorDot`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.
- `etSchedulerBadgeTitle`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.
- `etSchedulerBadgeTimeRange`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.
- `etSchedulerBadgeLocation`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.
- `etSchedulerBadgeChainCount`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.
- `etSchedulerActionAddAppointment`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.
- `etSchedulerSwipeNavigation`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.
- `etSchedulerAppointmentDrag`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.

## `[etScheduler]`

Headless scheduler state: the active view, the focused date, the visible date range each view derives from it, and the appointment set arranged into sub-appointment chains.

- `appointments`: `readonly Appointment<TExtra>[]`; default `[]`. Every appointment the scheduler knows about - not pre-filtered to the visible range.
- `[(view)]`: `day`, `month`, `week`, `agenda`; default `month`. Which view is on screen.
- `[(focusedDate)]`: `Date`. The date every view's visible range is derived from.
- `[(selectedAppointmentId)]`: `string`; not set by default. The currently selected appointment, or `null`.
- `locale`: `Locale`; not set by default.
- `firstDayOfWeek`: `SchedulerWeekStartsOn`; not set by default. Defaults to the locale's week start, else Monday.
- `agendaDays`: `number`; not set by default. How many days the agenda view lists, counted from {@link focusedDate}'s own day rather than from its week - the lever an open-ended "load more as you scroll" agenda grows.
- `businessHours`: `readonly SchedulerBusinessHours[]`; not set by default. The open hours per weekday.
- `nowIndicator`: `boolean`; default `true`. Whether the time grid marks the current time on today's column.

## `et-scheduler-edit-add-sub-appointment-item`

The "Add sub-appointment" item for `<et-scheduler-edit-surface-actions>`: navigates the surface to a blank child of the shown appointment.

## `et-scheduler-edit-color`

The color field: a swatch picker over the app's `provideColorPalette` palette, or - with no palette in scope - a plain text field for `colorToken`, since theme names are app-registered.

- `draft`: `WritableSignal<Appointment<TExtra>>`; required. The draft to edit - pass the surface's `draft`.

## `et-scheduler-edit-delete-item`

The destructive "Delete (with descendants)" item for `<et-scheduler-edit-surface-actions>`: closes the surface with the shown appointment's id and every descendant's.

## `et-scheduler-edit-description`

The description field.

- `draft`: `WritableSignal<Appointment<TExtra>>`; required. The draft to edit - pass the surface's `draft`.

## `et-scheduler-edit-location`

The location field.

- `draft`: `WritableSignal<Appointment<TExtra>>`; required. The draft to edit - pass the surface's `draft`.

## `et-scheduler-edit-surface-actions`

The edit surface's action menu.

Takes as content: anything.

## `et-scheduler-edit-surface-breadcrumb`

The shown appointment's ancestor chain, root first.

## `et-scheduler-edit-surface-children`

The shown appointment's direct children.

## `et-scheduler-edit-surface`

The default edit surface, what `provideSchedulerEditSurface()` registers: every built-in field, the ancestor breadcrumb, the children list and the action menu.

- `appointment`: `Appointment<TExtra>`; required. The appointment to open the surface for - a freshly-synthesized blank one (with `id` already assigned) for "add".
- `appointments`: `readonly Appointment<TExtra>[]`; default `[]`. Every appointment the scheduler knows about - for the ancestor breadcrumb, the children list, and chain-aware actions.

## `[etSchedulerEditSurface]`

Headless edit-surface state: which appointment is open, the live draft every field reads and writes, and navigation across the sub-appointment chain (ancestors, children, "add sub-appointment") - all without any template structure.

- `appointment`: `Appointment<TExtra>`; required. The appointment to open the surface for - a freshly-synthesized blank one (with `id` already assigned) for "add".
- `appointments`: `readonly Appointment<TExtra>[]`; default `[]`. Every appointment the scheduler knows about - for the ancestor breadcrumb, the children list, and chain-aware actions.

## `et-scheduler-edit-surface-fields`

Stacks the edit surface's fields - its content - with the spacing the default surface uses.

Takes as content: anything.

## `et-scheduler-edit-surface-footer`

The edit surface's footer: Cancel closes it, Save commits the draft.

- `canSave`: `boolean`; default `true`. Whether Save is enabled - bind the validity of the fields that can block a save.

## `et-scheduler-edit-surface-header`

The edit surface's header: the title, and an `<et-scheduler-edit-surface-actions>` menu when one is projected.

Takes as content: anything, `et-scheduler-edit-surface-actions`.

## `et-scheduler-edit-time-range`

The start/end field, one date-time range input.

- `draft`: `WritableSignal<Appointment<TExtra>>`; required. The draft to edit - pass the surface's `draft`.

## `et-scheduler-edit-title`

The title field.

- `draft`: `WritableSignal<Appointment<TExtra>>`; required. The draft to edit - pass the surface's `draft`.

## `[etSchedulerMonth]`

Buckets the host `[etScheduler]`'s appointments into a month grid: one day cell per day of the padded month, each capped to {@link maxVisiblePerCell} appointments so the view can render a "+N more" affordance for the rest.

- `maxVisiblePerCell`: `number`; default `3`. How many appointments a day cell shows before the rest collapse into an overflow count.

## `et-scheduler-month-view`

The default month grid: one day cell per day, appointments as one-line badges with a "+N more" overflow.

## `[etSchedulerSwipeNavigation]`

Swipe left for the next period, right for the previous one - the same steps the toolbar's prev/next buttons take.

- `etSchedulerSwipeNavigation`: `SchedulerFeatureConfig`.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.

## `[etSchedulerTimeGrid]`

Lays the host `[etScheduler]`'s appointments onto an hour-axis time grid: one day column per day of the visible range - a single day for the day view, seven for the week view, same directive, only the range differs.

## `et-scheduler-time-grid-view`

The default time grid: an hour axis, an all-day strip, and appointments packed into overlap-free columns.

## Variables

`--et-scheduler-appointment-drag-shadow`, `--et-scheduler-month-view-cell-min-size`, `--et-scheduler-time-grid-all-day-row-size`, `--et-scheduler-time-grid-body-max-height`, `--et-scheduler-time-grid-gutter-size`, `--et-scheduler-time-grid-hour-size`, `--et-scheduler-time-grid-non-business-background`
