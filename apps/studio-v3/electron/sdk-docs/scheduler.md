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

## Functions

Called in the class, imported from `@ethlete/components`.

- `createSchedulerRegistry<T extends SchedulerRegistryEntry>(): SchedulerRegistry<T>` The registration list behind every `register…`/list pair on `SchedulerFeatureHost`. Use one per pair when implementing the host on your own component: `badgeAdornments = registry.entries; registerBadgeAdornment = registry.register;`.
- `injectSchedulerEditSurface<TExtra = unknown>(): SchedulerEditSurfaceDirective<TExtra>` The `SchedulerEditSurfaceDirective` on the current component's host, typed for the appointments' `extra`. Call it in an edit surface component that applies the directive through `hostDirectives`. Only in a field or the constructor.
- `injectSchedulerEditSurfaceOpener<TExtra = unknown>(): SchedulerEditSurfaceOpener<TExtra>` Opens the edit surface registered with `provideSchedulerEditSurface()`, one at a time. What `<et-scheduler>` opens its surface with; use it to open the same surface from a bare `[etScheduler]` or from UI of your own. Only in a field or the constructor.
- `injectSchedulerFeatureHost<TExtra = unknown>(feature: string): SchedulerFeatureHost<TExtra>` Inject the host scheduler from inside a feature. Throws a labelled error when the feature was placed outside an `<et-scheduler>`, where it could only ever silently do nothing. Only in a field or the constructor.
- `schedulerFeatureConfig<TConfig extends SchedulerFeatureConfig>(value: TConfig | ''): TConfig` Read a feature's config input. A feature directive is usually written bare (`etSchedulerBadgeLocation`), which Angular binds as the empty string - normalize that to "no options given".

## Types

- `Appointment`: One item on the scheduler - a leaf, or a link in a Jira-esque sub-appointment chain via `parentId`.
  - `id`: `AppointmentId`.
  - `parentId`: `AppointmentId | null`. The appointment this one nests under, or `null` for a top-level appointment.
  - `title`: `string`.
  - `start`: `Date`.
  - `end`: `Date`.
  - `allDay?`: `boolean`.
  - `colorToken?`: `RegisteredColorThemeName`. Resolves via the color-theming system - see `theming`.
  - `location?`: `string`. Shown by the built-in location badge adornment (`etSchedulerBadgeLocation`) when set.
  - `description?`: `string`. Edited by the built-in `<et-scheduler-edit-description>` edit-surface field.
  - `extra?`: `TExtra`.
- `AppointmentId`: `string`. Stable identity of an `Appointment`.
- `AppointmentTreeNode`:
  - `appointment`: `Appointment<TExtra>`.
  - `depth`: `number`.
  - `children`: `AppointmentTreeNode<TExtra>[]`.
- `Breakpoint`: `2xl`, `lg`, `md`, `sm`, `xl`, `xs`.
- `EthleteColorThemeNameRegistry`: `object`.
- `EthleteColorThemeNames`: `object`. Augmentable registry for the literal set of color theme names an app defines.
- `LegacyColorThemeName`: `EthleteColorThemeNameRegistry extends { name: infer N extends string } ? N : never`.
- `OverlayAutoFocusTarget`: `container`, `first-heading`, `first-tabbable`.
- `OverlayBreakpointConfig`: Made by `mergeOverlayBreakpointConfigs` (`overlay/strategies`).
  - `minWidth?`: `number | string`. Min-width of the overlay.
  - `maxWidth?`: `number | string`. Max-width of the overlay.
  - `minHeight?`: `number | string`. Min-height of the overlay.
  - `maxHeight?`: `number | string`. Max-height of the overlay.
  - `width?`: `number | string`. Width of the overlay.
  - `height?`: `number | string`. Height of the overlay.
  - `positionStrategy?`: `(origin?: Element) => OverlayRuntimePositionStrategy`. Position strategy to be used for the overlay.
  - `containerClass?`: `string | string[]`. Custom class for the overlay container (the runtime pane element hosting the overlay content).
  - `stylesComponent?`: `Type<unknown>`. Styles-only component carrying the CSS that the strategy's `containerClass` selects.
  - `hostClass?`: `string | string[]`. Custom class for the runtime host element wrapping backdrop and pane.
  - `backdropClass?`: `string | string[]`. Custom class for the backdrop.
  - `documentClass?`: `string | string[]`. Custom class for the document (`<html>` element).
  - `bodyClass?`: `string | string[]`. Custom class for the `<body>` element.
  - `dragToDismiss?`: `OverlayDragToDismissConfig`. Determine if and in what direction the overlay should be able to be dragged to dismiss it.
  - `hasBackdrop?`: `boolean`; default `undefined // falls back to the overlay config / modal behavior`. Whether a backdrop element is rendered behind the overlay, re-applied on every breakpoint switch.
  - `applyTransformOrigin?`: `boolean`; default `false`. Whether the transform origin should be set using the config's `origin` property value.
  - `arrow?`: `boolean`; default `false`. Renders a floating-ui-positioned arrow on the overlay container that points at the origin.
- `OverlayCloseGuard`: `OverlayRuntimeCloseGuard<TResult | undefined>`. A synchronous veto for a pending overlay close - see `OverlayRuntimeCloseGuard`.
- `OverlayConfig`: Made by `mergeOverlayConfigs` (`overlay`).
  - `viewContainerRef?`: `ViewContainerRef`.
  - `injector?`: `Injector`.
  - `id?`: `string`.
  - `origin?`: `Element | Event | null`. The element or event the overlay was opened from.
  - `role?`: `alertdialog`, `dialog`.
  - `hasBackdrop?`: `boolean`.
  - `disableClose?`: `boolean`.
  - `zIndex?`: `number`. The stacking level the overlay mounts at.
  - `container?`: `HTMLElement`. The element the overlay mounts into instead of the document body, e.g. a scaled preview frame.
  - `bindings?`: `Binding[]`. Bindings applied to the overlay component, using Angular's native binding API (`inputBinding`, `outputBinding`, `twoWayBinding`).
  - `directives?`: `(Type<unknown> | DirectiveWithBindings<unknown>)[]`. Directives applied to the overlay component, using Angular's `createComponent` directive API.
  - `ariaDescribedBy?`: `string | null`.
  - `ariaLabelledBy?`: `string | null`.
  - `ariaLabel?`: `string | null`.
  - `autoFocus?`: `OverlayAutoFocusTarget | string | false`.
  - `restoreFocus?`: `boolean`.
  - `providers?`: `StaticProvider[]`.
  - `hostClass?`: `string | string[]`.
  - `backdropClass?`: `string | string[]`.
  - `panelClass?`: `string | string[]`.
  - `mode?`: `modal`, `non-modal`.
  - `closeOnOutsidePointer?`: `boolean | 'except-origin'`.
  - `closeOnEscape?`: `boolean`.
  - `closeOnNavigation?`: `boolean`; default `true, or false when disableClose is set`. Closes the overlay with the source `'navigation'` when an Angular Router navigation to another path starts.
  - `passive?`: `boolean`; default `false`. Marks an overlay that never owns the interaction - a tooltip, a hover card, a drag preview.
  - `strategies?`: `() => OverlayStrategyBreakpoint[]`. Breakpoint-driven overlay strategies (dialog, sheets, full-screen, …).
  - `customAnimated?`: `boolean`; default `false`. Disables the default overlay animations so custom ones can be applied.
- `OverlayDragToDismissConfig`:
  - `direction`: `to-bottom`, `to-inline-end`, `to-inline-start`, `to-left`, `to-right`, `to-top`. Direction in which the overlay can be dragged.
  - `minDistanceToDismiss?`: `number`; default `150 // 150px`. The minimum distance in pixels that the user must swipe to dismiss the overlay.
  - `minVelocityToDismiss?`: `number`; default `150 // 150px/s`. The minimum velocity in pixels per second that the user must swipe to dismiss the overlay.
  - `snapPoints?`: `number[]`; default `undefined // no intermediate resting positions`. Resting positions the overlay can be dragged between, as fractions of its own size along the dismiss axis - `0` is fully open, `0.5` is dragged halfway out.
- `OverlayDragToDismissDirection`: `to-bottom`, `to-inline-end`, `to-inline-start`, `to-left`, `to-right`, `to-top`. A drag direction.
- `OverlayInputKeys`: `{ [K in keyof TComponent]-?: [OverlayInputWriteType<TComponent[K]>] extends [never] ? never : K; }[keyof TComponent]`.
- `OverlayInputs`: `{ [K in OverlayInputKeys<TComponent>]?: () => OverlayInputWriteType<TComponent[K]>; }`. The component's signal inputs, keyed by property name, each set through a getter that is re-read like an `inputBinding`.
- `OverlayInputsConfig`:
  - `inputs?`: `NoInfer<OverlayInputs<TComponent>>`. Values for the component's signal inputs, e.g. `{ productId: () => id }`.
- `OverlayInputWriteType`: `TMember extends InputSignalWithTransform<any, infer TWrite> ? TWrite : never`.
- `OverlayLayout`: `'dialog' | 'bottom-sheet' | 'top-sheet' | 'left-sheet' | 'right-sheet' | 'full-screen-dialog' | 'anchored-dialog' | (string & {})`. The layout an overlay currently shows as - the `et-overlay--<name>` class of its active strategy.
- `OverlayLifecycleConfig`:
  - `afterClosed?`: `(result: TResult | undefined) => void`. A callback function to be executed once the overlay has been closed.
  - `beforeClosed?`: `(result: TResult | undefined) => void`. A callback function to be executed before the overlay is closed.
  - `afterOpened?`: `() => void`. A callback function to be executed once the overlay has been opened.
- `OverlayMode`: `modal`, `non-modal`.
- `OverlayOpenConfig`: Per-open config overrides.
  - `mode?`: `modal`, `non-modal`.
  - `hostClass?`: `string | string[]`.
  - `backdropClass?`: `string | string[]`.
  - `hasBackdrop?`: `boolean`.
  - `id?`: `string`.
  - `directives?`: `(Type<unknown> | DirectiveWithBindings<unknown>)[]`. Directives applied to the overlay component, using Angular's `createComponent` directive API.
  - `container?`: `HTMLElement`. The element the overlay mounts into instead of the document body, e.g. a scaled preview frame.
  - `zIndex?`: `number`. The stacking level the overlay mounts at.
  - `passive?`: `boolean`; default `false`. Marks an overlay that never owns the interaction - a tooltip, a hover card, a drag preview.
  - `origin?`: `Element | Event | null`. The element or event the overlay was opened from.
  - `viewContainerRef?`: `ViewContainerRef`.
  - `injector?`: `Injector`.
  - `providers?`: `StaticProvider[]`.
  - `role?`: `alertdialog`, `dialog`.
  - `autoFocus?`: `OverlayAutoFocusTarget | string | false`.
  - `restoreFocus?`: `boolean`.
  - `closeOnEscape?`: `boolean`.
  - `closeOnOutsidePointer?`: `boolean | 'except-origin'`.
  - `ariaDescribedBy?`: `string | null`.
  - `ariaLabelledBy?`: `string | null`.
  - `ariaLabel?`: `string | null`.
  - `bindings?`: `Binding[]`. Bindings applied to the overlay component, using Angular's native binding API (`inputBinding`, `outputBinding`, `twoWayBinding`).
  - `panelClass?`: `string | string[]`.
  - `disableClose?`: `boolean`.
  - `closeOnNavigation?`: `boolean`; default `true, or false when disableClose is set`. Closes the overlay with the source `'navigation'` when an Angular Router navigation to another path starts.
  - `customAnimated?`: `boolean`; default `false`. Disables the default overlay animations so custom ones can be applied.
- `OverlayOpenerOpenConfig`: All of `OverlayOpenConfig`, `OverlayLifecycleConfig`, `OverlayInputsConfig`. Per-open config for a standard opener: config overrides plus lifecycle callbacks that apply to this open only, in addition to the opener's own callbacks.
- `OverlayRef`: The handle to an open overlay, returned by an opener and injectable inside the overlay via `OVERLAY_REF`. Made by `getClosestOverlay` (`overlay`), `resolveClosestOverlay` (`overlay`).
  - `id`: `string`.
  - `elements`: `OverlayRuntimeElements | null`.
  - `config`: `OverlayConfig`.
  - `headerTemplate`: `Signal<TemplateRef<unknown> | null>`. The header template registered by `etOverlayHeaderTemplate`, if any.
  - `layout`: `Signal<OverlayLayout | null>`. The layout the active strategy shows the overlay as, e.g. `'bottom-sheet'`.
  - `componentInstance`: `() => TComponent | null`.
  - `close`: `(result?: TResult) => void`.
  - `busy`: `WritableSignal<boolean>`. While `true`, every close source except `api` (`close()` / `forceClose()` from code) is blocked, the pane reports `aria-busy="true"` and every `etOverlayClose` inside renders disabled.
  - `registerCloseGuard`: `(guard: OverlayCloseGuard<TResult>) => () => void`. Register a synchronous veto for pending closes.
  - `forceClose`: `(result?: TResult, source?: OverlayRuntimeCloseSource) => void`. Close the overlay bypassing every registered close guard, e.g. after an async confirm resolved.
  - `updatePositionStrategy`: `(strategy: OverlayRuntimePositionStrategy) => void`. Re-applies positioning with a new strategy in place, without remounting the overlay.
  - `updateSize`: `(size: OverlaySizeUpdate) => void`. Resizes the open overlay, e.g. `overlayRef.updateSize({ maxWidth: 1220 })`.
  - `afterOpened`: `() => Observable<void>`.
  - `beforeClosed`: `() => Observable<TResult | undefined>`.
  - `beforeClosedEvent`: `() => Observable<OverlayRuntimeCloseEvent<TResult | undefined>>`. Like `beforeClosed`, but also reports how the close was initiated.
  - `afterClosed`: `() => Observable<TResult | undefined>`.
  - `afterClosedEvent`: `() => Observable<OverlayRuntimeCloseEvent<TResult | undefined>>`. Like `afterClosed`, but also reports how the close was initiated (`escape`, `outside-pointer`, `api`, …) - e.g. to restore focus on an explicit dismiss without stealing it from whatever an outside-pointer close was aimed at.
  - `backdropClick`: `() => Observable<MouseEvent>`. Emits for every click on the backdrop, whether or not it closes the overlay.
- `OverlayRole`: `alertdialog`, `dialog`.
- `OverlayRuntimeAnchoredPosition`: Made by `buildAnchoredRuntimePositionStrategy` (`overlay/strategies`).
  - `kind`: `anchored`.
  - `referenceElement`: `Element | VirtualElement`.
  - `placement?`: `bottom`, `bottom-end`, `bottom-start`, `left`, `left-end`, `left-start`, `right`, `right-end`, `right-start`, `top`, `top-end`, `top-start`.
  - `fallbackPlacements?`: `Placement[]`.
  - `offset?`: `OffsetOptions | null`.
  - `arrowPadding?`: `Padding | null`.
  - `arrowAnchor?`: `Element | null`. The element the arrow points at.
  - `viewportPadding?`: `Padding | null`.
  - `autoResize?`: `boolean`.
  - `minAvailableSpace?`: `number`. Keeps the pane on its placement's own side while that side offers at least this much space (px along the placement's main axis), instead of flipping as soon as the pane's content would overflow.
  - `shift?`: `boolean | OverlayRuntimeShiftOptions`.
  - `autoHide?`: `boolean`.
  - `autoCloseIfReferenceHidden?`: `boolean`.
  - `mirrorWidth?`: `boolean`.
  - `boundary?`: `Element | Element[]`. Clipping element(s) the pane must stay within when flipping/shifting, instead of the default viewport (`clippingAncestors`).
- `OverlayRuntimeAnimationDelegate`: Overrides the runtime's default enter/leave animation handling.
  - `enter?`: `(context: OverlayRuntimeAnimationDelegateEnterContext) => void`.
  - `leave?`: `(context: OverlayRuntimeAnimationDelegateLeaveContext) => void`.
- `OverlayRuntimeAnimationDelegateEnterContext`:
  - `lifecycle`: `AnimatedLifecycleDirective`.
  - `elements`: `OverlayRuntimeElements`.
- `OverlayRuntimeAnimationDelegateLeaveContext`: All of `OverlayRuntimeAnimationDelegateEnterContext` and:
  - `closeEvent`: `OverlayRuntimeCloseEvent`.
- `OverlayRuntimeAutoFocusTarget`: `container`, `first-heading`, `first-tabbable`.
- `OverlayRuntimeCenteredPosition`: Made by `buildAnchoredRuntimePositionStrategy` (`overlay/strategies`).
  - `kind`: `center`.
- `OverlayRuntimeCloseEvent`:
  - `result`: `TResult | undefined`.
  - `source`: `api`, `drag`, `escape`, `navigation`, `outside-pointer`, `reference-detached`, `replace`.
- `OverlayRuntimeCloseGuard`: `(event: OverlayRuntimeCloseEvent<TResult>) => boolean`. A synchronous veto for a pending close.
- `OverlayRuntimeCloseSource`: `api`, `drag`, `escape`, `navigation`, `outside-pointer`, `reference-detached`, `replace`.
- `OverlayRuntimeElements`:
  - `rootElement`: `HTMLElement`.
  - `hostElement`: `HTMLElement`.
  - `backdropElement`: `Signal<HTMLElement | null>`. Present only while the overlay has a backdrop - a strategy switch can add or remove it.
  - `paneElement`: `HTMLElement`.
- `OverlayRuntimeGlobalPosition`: Made by `buildAnchoredRuntimePositionStrategy` (`overlay/strategies`).
  - `kind`: `global`.
  - `horizontal?`: `center`, `end`, `start`, `stretch`. Horizontal placement of the pane inside the viewport.
  - `vertical?`: `center`, `end`, `start`, `stretch`. Vertical placement of the pane inside the viewport.
  - `padding?`: `string`. Padding applied to the host element.
- `OverlayRuntimeGlobalPositionAlignment`: `center`, `end`, `start`, `stretch`.
- `OverlayRuntimeMountConfig`:
  - `id`: `string`.
  - `component`: `Type<TComponent>`.
  - `viewContainerRef?`: `ViewContainerRef`.
  - `injector?`: `Injector`.
  - `providers?`: `Array<Provider | EnvironmentProviders>`.
  - `role?`: `alertdialog`, `dialog`.
  - `positionStrategy?`: `OverlayRuntimePositionStrategy`.
  - `hasBackdrop?`: `boolean`.
  - `modal?`: `boolean`.
  - `autoFocus?`: `OverlayRuntimeAutoFocusTarget | string | false`.
  - `restoreFocus?`: `boolean`.
  - `closeOnEscape?`: `boolean`.
  - `closeOnOutsidePointer?`: `boolean | 'except-origin'`. Closes the overlay on a pointer press outside its pane.
  - `passive?`: `boolean`. Marks an overlay that never owns the interaction - a tooltip, a hover card, a drag preview.
  - `ariaDescribedBy?`: `string | null`.
  - `ariaLabelledBy?`: `string | null`.
  - `ariaLabel?`: `string | null`.
  - `hostClass?`: `string[]`.
  - `backdropClass?`: `string[]`.
  - `paneClass?`: `string[]`.
  - `bindings?`: `Binding[]`. Bindings applied to the mounted component, using Angular's native binding API (`inputBinding`, `outputBinding`, `twoWayBinding`).
  - `animationDelegate?`: `OverlayRuntimeAnimationDelegate`.
  - `document?`: `Document`. The document the overlay mounts into, when it is not the application's own - e.g. an overlay opened from an element that was adopted by a same-origin pop-up window.
  - `container?`: `HTMLElement`. The element the overlay mounts into instead of the document body, e.g. a scaled preview frame.
  - `zIndex?`: `number`. The stacking level of the runtime root this overlay mounts into.
- `OverlayRuntimePositionStrategy`: `OverlayRuntimeCenteredPosition | OverlayRuntimeAnchoredPosition | OverlayRuntimeGlobalPosition`. Made by `buildAnchoredRuntimePositionStrategy` (`overlay/strategies`).
- `OverlayRuntimeRef`: The handle `OverlayRuntime.mount()` returns.
  - `id`: `string`.
  - `config`: `Omit<OverlayRuntimeMountConfig<TComponent>, 'component'>`.
  - `elements`: `OverlayRuntimeElements`.
  - `state`: `Signal<OverlayRuntimeState>`.
  - `componentInstance`: `Signal<TComponent | null>`.
  - `close`: `(result?: TResult, source?: OverlayRuntimeCloseSource) => void`.
  - `forceClose`: `(result?: TResult, source?: OverlayRuntimeCloseSource) => void`. Closes while bypassing every registered close guard, e.g. to commit a close a guard vetoed earlier.
  - `registerCloseGuard`: `(guard: OverlayRuntimeCloseGuard<TResult>) => () => void`. Registers a synchronous veto for pending closes.
  - `beforeOpened`: `() => Observable<void>`.
  - `afterOpened`: `() => Observable<void>`.
  - `beforeClosed`: `() => Observable<OverlayRuntimeCloseEvent<TResult>>`.
  - `afterClosed`: `() => Observable<OverlayRuntimeCloseEvent<TResult>>`.
  - `backdropClick`: `() => Observable<MouseEvent>`. Emits for every click on the backdrop, whether or not it closes the overlay.
  - `updatePositionStrategy`: `(strategy: OverlayRuntimePositionStrategy) => void`.
  - `updateBackdrop`: `(hasBackdrop: boolean) => void`. Adds or removes the backdrop of an open overlay.
- `OverlayRuntimeRole`: `alertdialog`, `dialog`.
- `OverlayRuntimeShiftOptions`:
  - `crossAxis?`: `boolean`. Also shift along the placement's cross axis (e.g. horizontally for a `right-*` placement) when no placement fits the viewport.
- `OverlayRuntimeState`: `closed`, `closing`, `mounted`, `mounting`.
- `OverlaySizeUpdate`: `{ [K in 'width' | 'height' | 'minWidth' | 'maxWidth' | 'minHeight' | 'maxHeight']?: number | string | null; }`. A size change for `OverlayRef.updateSize`.
- `OverlayStrategy`:
  - `id`: `string`. Unique identifier for the strategy.
  - `config`: `OverlayBreakpointConfig`. Configuration for the overlay when this strategy is applied.
  - `onSwitchedTo?`: `(context: OverlayStrategyContext) => void`. Called when the overlay transitions FROM another strategy TO this strategy.
  - `onSwitchedAwayFrom?`: `(context: OverlayStrategyContext) => void`. Called when the overlay transitions FROM this strategy TO another strategy.
  - `onBeforeEnter?`: `(context: OverlayStrategyContext) => void`. Called when the overlay is first opened with this strategy.
  - `onAfterEnter?`: `(context: OverlayStrategyContext) => void`. Called after the overlay has completed its enter animation.
  - `onBeforeLeave?`: `(context: OverlayStrategyContext) => void`. Called when the overlay is about to close (beforeClosed).
  - `onAfterLeave?`: `(context: OverlayStrategyContext) => void`. Called after the overlay has been closed (afterClosed).
- `OverlayStrategyBreakpoint`: Made by `anchoredDialogOverlayStrategy` (`overlay/strategies`), `anchoredOverlayStrategy` (`overlay/strategies`), `bottomSheetOverlayStrategy` (`overlay/strategies`), `centeredOverlayStrategy` (`overlay/strategies`), `dialogOverlayStrategy` (`overlay/strategies`), `fullScreenDialogOverlayStrategy` (`overlay/strategies`), `leftSheetOverlayStrategy` (`overlay/strategies`), `rightSheetOverlayStrategy` (`overlay/strategies`), `topSheetOverlayStrategy` (`overlay/strategies`), `transformingBottomSheetToDialogOverlayStrategy` (`overlay/strategies`), `transformingFullScreenDialogToDialogOverlayStrategy` (`overlay/strategies`), `transformingFullScreenDialogToRightSheetOverlayStrategy` (`overlay/strategies`).
  - `breakpoint?`: `Breakpoint | number`; default `'xs' // 0px`. Breakpoint to apply the strategy for.
  - `strategy`: `OverlayStrategy`. Overlay strategy to be applied when the breakpoint is active.
- `OverlayStrategyContext`:
  - `overlayRef`: `OverlayRef<object, unknown>`.
  - `runtimeRef`: `OverlayRuntimeRef<object, unknown>`.
  - `containerEl`: `HTMLElement`. The mounted container component's host element (the runtime pane element).
  - `hostEl`: `HTMLElement`. The runtime host element wrapping backdrop and pane.
  - `backdropEl`: `HTMLElement | null`.
  - `lifecycle`: `AnimatedLifecycleDirective`. The container's animated lifecycle, driving enter/leave transitions.
  - `config`: `OverlayBreakpointConfig`.
  - `previousConfig?`: `OverlayBreakpointConfig`.
  - `origin?`: `Element | Event`.
- `RegisteredColorThemeName`: `[keyof EthleteColorThemeNames | LegacyColorThemeName] extends [never] ? string : Extract<keyof EthleteColorThemeNames, string> | LegacyColorThemeName`.
- `SchedulerBadgeAdornment`: A feature's contribution to every appointment badge/block - e.g. the title, a time range, the location icon.
  - `component`: `Type<{ node: InputSignal<AppointmentTreeNode> }>`. The component to stamp.
  - `injector?`: `Injector`. The injector the stamped component resolves from - pass the feature's own (`inject(Injector)`) so the component can inject the feature that registered it.
  - `order?`: `number`; default `0`. Render order within the badge - lower renders first.
  - `enabled?`: `Signal<boolean>`. Whether this contribution is live.
- `SchedulerEditSurfaceOpenConfig`: All of `OverlayOpenerOpenConfig` and:
  - `appointment`: `Appointment<TExtra>`. The appointment to edit - a blank one with an `id` already assigned to add one.
  - `appointments?`: `readonly Appointment<TExtra>[] | (() => readonly Appointment<TExtra>[])`. Every appointment the surface can navigate to.
- `SchedulerEditSurfaceOpener`: Made by `injectSchedulerEditSurfaceOpener`.
  - `available`: `boolean`. Whether `provideSchedulerEditSurface()` is in scope, so the open calls open anything.
  - `openEdit`: `( config: SchedulerEditSurfaceOpenConfig<TExtra>, ) => OverlayRef<object, SchedulerEditSurfaceResult<TExtra>> | null`. Opens the surface anchored to `origin` above `md`, full screen below it.
  - `openAdd`: `( config: SchedulerEditSurfaceOpenConfig<TExtra>, ) => OverlayRef<object, SchedulerEditSurfaceResult<TExtra>> | null`. Like `openEdit`, as a centered dialog above `md` - for an appointment with nothing to anchor to.
  - `close`: `() => void`. Closes the surface this opener has open, without a result.
- `SchedulerEditSurfaceResult`: `{ kind: 'save'; appointment: Appointment<TExtra> } | { kind: 'delete'; ids: readonly AppointmentId[] }`. What an edit surface closes with: the saved draft, or every id to delete.
- `SchedulerFeatureConfig`: Options every badge adornment feature accepts on top of its own.
  - `enabled?`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etSchedulerBadgeLocation]="{ enabled: canShow() }"` toggles at runtime.
- `SchedulerFeatureHost`: What an opt-in scheduler feature can reach on its host `<et-scheduler>`. Made by `injectSchedulerFeatureHost`.
  - `visibleAppointments`: `() => readonly Appointment<TExtra>[]`. The appointments currently in view - already filtered to the visible range.
  - `appointmentTree`: `() => AppointmentTreeNode<TExtra>[]`. Every appointment the scheduler knows about, arranged into sub-appointment chains - see `buildAppointmentTree`.
  - `selectedAppointment`: `() => Appointment<TExtra>`. The currently selected appointment, or `null`.
  - `element`: `HTMLElement`. The scheduler's host element - a feature is a directive on it, so this is also what it can listen on or measure.
  - `registerBadgeAdornment`: `(adornment: SchedulerBadgeAdornment) => void`. Add a piece of content to every appointment badge/block.
  - `badgeAdornments`: `() => readonly SchedulerBadgeAdornment[]`. The registered badge adornments, enabled ones only, in render order - what every view renders per badge.
  - `registerToolbarAction`: `(action: SchedulerToolbarAction) => void`. Add an entry to the scheduler's own toolbar.
  - `toolbarActions`: `() => readonly SchedulerToolbarAction[]`. The registered toolbar actions, enabled ones only, in render order.
  - `addAppointment`: `() => void`. Synthesizes a brand-new, blank top-level appointment and opens the registered edit surface for it.
  - `canAddAppointment?`: `() => boolean`. Whether `addAppointment` can open anything.
  - `openEditSurface?`: `(id: string) => void`. Opens the edit surface for an appointment that is already selected, where writing the same id again changes nothing.
- `SchedulerRegistry`: Made by `createSchedulerRegistry`.
  - `entries`: `Signal<readonly T[]>`. The registered entries, enabled ones only, sorted by `order` (registration order breaks ties).
  - `register`: `(entry: T) => void`. Adds an entry.
- `SchedulerRegistryEntry`: What every registration point on a scheduler host shares: an optional render order and on/off switch.
  - `order?`: `number`.
  - `enabled?`: `Signal<boolean>`.
- `SchedulerToolbarAction`: One entry in the scheduler's own toolbar - e.g. "Add appointment".
  - `label`: `Signal<string>`. A signal so the built-ins stay correct if the app's labels/locale change at runtime.
  - `icon?`: `string`. A registered icon name (see `IconDirective`), shown before the label.
  - `run`: `() => void`. Runs the action - called with the scheduler's own feature host still in scope.
  - `order?`: `number`; default `0`. Render order - lower renders first.
  - `enabled?`: `Signal<boolean>`. Whether this action is live.

## Variables

`--et-scheduler-appointment-drag-shadow`, `--et-scheduler-month-view-cell-min-size`, `--et-scheduler-time-grid-all-day-row-size`, `--et-scheduler-time-grid-body-max-height`, `--et-scheduler-time-grid-gutter-size`, `--et-scheduler-time-grid-hour-size`, `--et-scheduler-time-grid-non-business-background`
