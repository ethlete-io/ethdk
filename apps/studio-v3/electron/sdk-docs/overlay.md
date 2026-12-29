# overlay

## `[etOverlayAnchor]`

Marks the element an overlay positions itself against when it should not anchor to its trigger.

## `[et-overlay-body], et-overlay-body`

The scrollable body of an overlay, with optional dividers.

Takes as content: anything.

- `dividers`: `OverlayBodyDividerType`; such as `static`, `dynamic`; default `false`.

## `[et-overlay-close], [etOverlayClose]`

Apply `[etOverlayClose]` or `[et-overlay-close]` to a button to close the overlay with an optional result.

- `aria-label`: `string`; not set by default.
- `type`: `button`, `submit`, `reset`; default `button`.
- `etOverlayClose`: `unknown`; not set by default.
- `et-overlay-close`: `unknown`; not set by default.

## `et-overlay-container`

The container the overlay system renders an overlay component into, with its arrow and drag handle.

- `component`: `Type<object>`; required.
- `componentBindings`: `Binding[]`; not set by default.
- `componentDirectives`: `(Type<unknown> | DirectiveWithBindings<unknown>)[]`; not set by default.
- `renderArrow`: `boolean`; default `false`.
- `renderDragHandle`: `boolean`; default `false`.

## `[etOverlay]`

Opens a centered modal or non-modal overlay, or anchors a non-modal overlay when an origin is available.

- `mode`: `modal`, `non-modal`; default `non-modal`.
- `role`: `dialog`, `alertdialog`; not set by default.
- `[(open)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `disableClose`: `boolean`; default `false`.
- `autoFocus`: `string | false`; not set by default.
- `restoreFocus`: `boolean`; default `true`.
- `hasBackdrop`: `boolean`; not set by default.
- `closeOnEscape`: `boolean`; default `true`.
- `closeOnOutsidePointer`: `boolean`; default `true`.
- `closeOnNavigation`: `boolean`; default `true`.
- `hostClass`: `string | string[]`; not set by default.
- `backdropClass`: `string | string[]`; not set by default.
- `panelClass`: `string | string[]`; not set by default.
- `container`: `HTMLElement`; not set by default. The element the overlay mounts into instead of the document body.
- `placement`: `left`, `right`, `top-start`, `top-end`, `top`, `bottom`, `left-start`, `left-end`, `right-start`, `right-end`, `bottom-start`, `bottom-end`; default `bottom`. Floating-ui placement of an anchored overlay.
- `fallbackPlacements`: `Placement[]`; not set by default. Placements tried when `placement` does not fit.
- `offset`: `OffsetOptions`; default `8`. Distance between the overlay and its anchor.
- `viewportPadding`: `Padding`; default `8`. Minimum distance between the overlay and the viewport edges.
- `autoResize`: `boolean`; default `false`. Constrains the overlay's size to the available space.
- `minAvailableSpace`: `number`; not set by default. Shrinks the overlay into its current side above this many pixels instead of flipping.
- `shift`: `boolean`; default `true`. Slides the overlay along its axis to keep it in the viewport.
- `autoHide`: `boolean`; default `false`. Hides the overlay while its anchor is outside the viewport.
- `autoCloseIfReferenceHidden`: `boolean`; default `false`. Closes the overlay instead of hiding it when its anchor leaves the viewport.
- `mirrorWidth`: `boolean`; default `false`. Matches the overlay's width to its anchor.

## `[etOverlayFooter], et-overlay-footer`

Styles the projected actions at the bottom of an overlay.

## `[etOverlayHeader], et-overlay-header`

Styles the title and controls at the top of an overlay.

## `ng-template[etOverlayHeaderTemplate]`

Provides a template that replaces the header of an overlay, including on routed pages.

## `[etOverlayMain], et-overlay-main`

Makes the host the overlay's scrollable layout region when `enabled` is true.

- `etOverlayMain`: `boolean`; default `true`.

## `ng-template[etOverlaySurface]`

Marks the `ng-template` that holds the content an `[etOverlay]` renders.

## `[et-overlay-title], [etOverlayTitle]`

Marks the title of an overlay and labels the overlay with it for assistive tech.

- `id`: `string`.

## `[etOverlayTrigger]`

Opens its `[etOverlay]` on click and gives the host the matching ARIA attributes.

## `[etQueryParamOverlayLink]`

Opens a query-param overlay declaratively by navigating its query param - the counterpart to `createOverlayOpener` for links.

- `etQueryParamOverlayLink`: `Pick<QueryParamOverlayDefinition, "queryParamKey">`; required. The query-param overlay definition this link opens.
- `etQueryParamOverlayLinkValue`: `string | number`; required. The query param value the overlay opens with.

## Functions

Called in the class, imported from `@ethlete/components`.

- `createAlertDialogOpener(): AlertDialogOpener` Creates an opener for confirm and alert dialogs (`role="alertdialog"`). Must be called in an injection context. Initial focus lands on the least destructive action, a press outside the dialog does nothing, and the action labels come from `ALERT_DIALOG_LABELS` unless the call overrides them. Only in a field or the constructor.
- `createOverlayOpener<TComponent extends object, TResult>(definition: QueryParamOverlayDefinition<TComponent, TResult>, config?: OverlayOpenerConfig<TResult, TComponent>): QueryParamOverlayOpener<QueryParamOverlayValue<TComponent>>` or `createOverlayOpener<TComponent extends object, TResult>(definition: OverlayDefinition<TComponent, TResult>, config: OverlaySingleOpenerConfig<TResult, TComponent>): SingleOverlayOpener<TComponent, TResult>` or `createOverlayOpener<TComponent extends object, TResult>(definition: OverlayDefinition<TComponent, TResult>, config?: OverlayOpenerConfig<TResult, TComponent>): OverlayOpener<TComponent, TResult>` Creates an opener for the given overlay definition. Must be called in an injection context. - For a `defineOverlay` definition the opener exposes `open(config?)`, returning the typed `OverlayRef`. With `single: 'replace'` it keeps at most one overlay open and `open()` returns `OverlayRef | null` - see `OverlaySingleOpenerConfig`. - For a `defineQueryParamOverlay` definition the opener drives the overlay through the URL: `open(value)` writes the query param and `close()` clears it. It also reacts to external URL changes (deep links, browser navigation) for as long as the injection context lives. Only in a field or the constructor.
- `createOverlaySingleSlot(): OverlaySingleSlot` Creates a slot that lets several single openers share one open overlay: `createOverlayOpener(a, { single: slot })` and `createOverlayOpener(b, { single: slot })`.
- `createOverlayUnsavedChangesGuard<T>(config: CreateOverlayUnsavedChangesGuardConfig<T>): OverlayUnsavedChangesGuardRef<T>` The overlay flavor of the unsaved-changes family. Injects the current `OVERLAY_REF` and vetoes a dismissal (outside pointer, escape, drag, a router navigation, or a programmatic `close()`) while the watched form has unsaved changes: it runs the `confirm` and only then re-issues the close. Call from an overlay content component's injection context. In a routed overlay it guards route changes away from the page too, so a single call covers both ways the edits can be lost - see `guardRouteChanges`. Being a tracker, it also locks the browser tab while there are changes (`beforeunload`) - configure or disable that via the inherited `tab` option. `ts guard = createOverlayUnsavedChangesGuard({ source: this.form, // a signal-forms FieldTree confirm: () => this.overlays .open(ConfirmDiscardComponent) .afterClosed(), // truthy result = discard }); ` After a save that keeps the overlay open, call `guard.refreshDefaultValue()` to re-baseline so the saved state no longer counts as unsaved changes. Only in a field or the constructor.
- `defineOverlay<TComponent extends object, TResult = unknown>(config: OverlayDefinitionConfig<TComponent, TResult>): OverlayDefinition<TComponent, TResult>` Defines an overlay at module scope: the component plus its base config (strategies, classes, bindings, providers, …), without any dependency injection. Consumers turn the definition into something that can open the overlay via `createOverlayOpener`, and the overlay component itself accesses its typed ref via `definition.injectRef()`.
- `defineQueryParamOverlay<TComponent extends QueryParamOverlayHost, TResult = unknown>(config: QueryParamOverlayDefinitionConfig<TComponent, TResult>): QueryParamOverlayDefinition<TComponent, TResult>` Defines an overlay whose lifecycle is driven by a URL query param: it opens while the param is present and closes (clearing the param) when dismissed. The component must expose an `overlayQueryParam` `https://angular.dev/api/core/model` - it receives the param value and is kept in two-way sync with the URL. Because opens are triggered by URL state, there is no per-open config; `bindings` and `providers` set on the definition (or on the opener) are applied on every open.
- `getClosestOverlay(element: ElementRef<HTMLElement>, openOverlays: OverlayRef<object, unknown>[]): OverlayRef<object, unknown>`
- `injectOverlayManager(): OverlayManager` Only in a field or the constructor.
- `injectOverlayScrollBlocker(): { lock: (target?: Document) => () => void; }` Only in a field or the constructor.
- `isTargetInsideOverlayTree(options: OverlayTreeContainmentOptions): boolean` True when `target` is inside `rootPane` or inside any open overlay transitively anchored from within it. A nested popover (a select body, menu, tooltip, …) opened from inside a panel mounts as a sibling pane in the overlay root - not a DOM descendant - so a plain `pane.contains(target)` misses it. An anchored panel uses this so a pointerdown in a child popover it opened does not read as an outside-close. Nesting is resolved by each overlay's `origin` (its anchor/trigger element) living inside an ancestor pane, so popovers nested several levels deep are covered.
- `mergeOverlayConfigs(...configs: (OverlayConfig | undefined)[]): OverlayConfig` Merges overlay configs from least to most specific (e.g. definition → opener → per-open). - `bindings`, `directives` and `providers` are concatenated in layer order - a later binding or provider for the same input/token wins, matching Angular semantics. - `hostClass`, `backdropClass` and `panelClass` are normalized to arrays, concatenated and deduped. - Every other key is taken from the last layer that sets it to a value other than `undefined` (an explicit `null`, e.g. on the aria fields, does override earlier layers).
- `overlayResult<TResult>(): OverlayResultMarker<TResult>` Types an overlay's result without restating its component: `defineOverlay({ component: ProductOverlayComponent, result: overlayResult<ProductResult>() })`.
- `resolveClosestOverlay(options: ResolveClosestOverlayOptions): OverlayRef<object, unknown>` Returns the given ref or resolves the overlay the element is rendered inside of. Throws if neither exists.
- `resolveOverlayHasBackdrop(config: OverlayConfig, strategyConfig?: OverlayBreakpointConfig): boolean` Whether an overlay renders a backdrop: `hasBackdrop` on the overlay config wins, then the active strategy's own default, then the mode (a modal overlay has one).

## Types

- `AlertDialogComponentSlot`:
  - `component`: `Type<TComponent>`. An app component rendered under the message.
  - `inputs?`: `NoInfer<OverlayInputs<TComponent>>`. Values for its signal inputs, as getters, like an overlay's `inputs`: `{ user: () => user }`.
- `AlertDialogConfig`:
  - `title`: `string`. The dialog's heading, and its accessible name.
  - `message?`: `string`. Body text, announced as the dialog's description.
  - `slot?`: `AlertDialogSlot<TComponent, TContext>`. An app component (`{ component, inputs }`) or template (`{ template, context }`) rendered under the message.
  - `acknowledgeLabel?`: `string`. Overrides `ALERT_DIALOG_LABELS.acknowledge` for this dialog.
  - `origin?`: `HTMLElement | Event`. The element or event the dialog was opened from.
- `AlertDialogOpener`: Made by `createAlertDialogOpener`.
  - `confirm`: `<TComponent = unknown, TContext = unknown>( config: ConfirmDialogConfig<TComponent, TContext>, ) => Observable<boolean>`. A cold observable: subscribing opens a confirm dialog, which emits `true` when the confirm action is pressed and `false` on cancel or <kbd>Escape</kbd>, then completes.
  - `alert`: `<TComponent = unknown, TContext = unknown>( config: AlertDialogConfig<TComponent, TContext>, ) => Observable<void>`. A cold observable: subscribing opens an alert dialog, which emits once when it is acknowledged or dismissed with <kbd>Escape</kbd>, then completes.
- `AlertDialogSlot`: `AlertDialogComponentSlot<TComponent> | AlertDialogTemplateSlot<TContext>`.
- `AlertDialogTemplateSlot`:
  - `template`: `TemplateRef<TContext>`. An app template rendered under the message.
  - `context?`: `TContext`. The template's context.
- `Breakpoint`: `2xl`, `lg`, `md`, `sm`, `xl`, `xs`.
- `ConfirmDialogConfig`:
  - `title`: `string`. The dialog's heading, and its accessible name.
  - `message?`: `string`. Body text, announced as the dialog's description.
  - `slot?`: `AlertDialogSlot<TComponent, TContext>`. An app component (`{ component, inputs }`) or template (`{ template, context }`) rendered under the message.
  - `origin?`: `HTMLElement | Event`. The element or event the dialog was opened from.
  - `confirmLabel?`: `string`. Overrides `ALERT_DIALOG_LABELS.confirm` for this dialog.
  - `cancelLabel?`: `string`. Overrides `ALERT_DIALOG_LABELS.cancel` for this dialog.
  - `destructive?`: `boolean`. Renders the confirm action in the app's `type: 'error'` color theme.
- `CreateOverlayUnsavedChangesGuardConfig`: All of `CreateUnsavedChangesTrackerConfig` and:
  - `dismissSources?`: `OverlayUnsavedChangesDismissSources`. The close sources to guard.
  - `guardRouteChanges?`: `boolean`; default `true`. Also veto [overlay router](../routing/overlay-router) navigations away from the page holding the guard, so moving between routes prompts the same way dismissing the overlay does.
- `CreateUnsavedChangesTrackerConfig`:
  - `source`: `UnsavedChangesSource<T>`. The form / value to watch.
  - `defaultValue?`: `T | (() => T)`. The baseline the current value is compared against.
  - `confirm?`: `UnsavedChangesConfirmFn<T>`. Runs only when there are changes to discard.
  - `compareFn?`: `(current: T, defaultValue: T) => boolean`. Custom equality between the current value and the default.
  - `tab?`: `UnsavedChangesTabConfig | false`; default `{ lock: true }`. How the tracker guards the browser tab itself.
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
- `OverlayConfig`: Made by `mergeOverlayConfigs`.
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
- `OverlayDefinition`: Made by `defineOverlay`.
  - `kind`: `overlay`.
  - `component`: `Type<TComponent>`. The overlay component.
  - `config`: `OverlayConfig`. The base overlay config.
  - `injectRef`: `() => OverlayRef<TComponent, TResult>`. Returns the typed overlay ref.
- `OverlayDefinitionConfig`: All of `OverlayConfig` and:
  - `component`: `Type<TComponent>`. The overlay component.
  - `result?`: `OverlayResultMarker<TResult>`. Types the overlay's result, see `overlayResult`.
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
- `OverlayManager`: Made by `injectOverlayManager`.
  - `open`: `<TComponent extends object, TResult = unknown>( component: Type<TComponent>, config?: OverlayManagerOpenConfig<TComponent, TResult>, ) => OverlayRef<TComponent, TResult>`.
  - `openOverlays`: `ReturnType<typeof computed<OverlayRef<object, unknown>[]>>`.
- `OverlayManagerOpenConfig`: All of `OverlayConfig`, `OverlayTypedConfig`.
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
- `OverlayOpener`: Made by `createCommandPaletteOpener` (`command-palette`), `createOverlayOpener`.
  - `open`: `(config?: OverlayOpenerOpenConfig<TResult, TComponent>) => OverlayRef<TComponent, TResult>`. Open the overlay.
- `OverlayOpenerConfig`: All of `OverlayLifecycleConfig`, `OverlayOpenConfig`, `OverlayInputsConfig`. Lifecycle callbacks plus overlay config overrides applied on every open.
- `OverlayOpenerOpenConfig`: All of `OverlayOpenConfig`, `OverlayLifecycleConfig`, `OverlayInputsConfig`. Per-open config for a standard opener: config overrides plus lifecycle callbacks that apply to this open only, in addition to the opener's own callbacks.
- `OverlayRef`: The handle to an open overlay, returned by an opener and injectable inside the overlay via `OVERLAY_REF`. Made by `getClosestOverlay`, `resolveClosestOverlay`.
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
- `OverlayResultMarker`: `{ readonly [OVERLAY_RESULT_TYPE]: TResult }`. Carries an overlay's result type for inference. Made by `overlayResult`.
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
- `OverlaySingleOpenerConfig`: All of `OverlayOpenerConfig` and:
  - `single`: `'replace' | OverlaySingleSlot`. Keep at most one overlay of this opener open: `open()` closes the open one with source `'replace'` (guardable, e.g. by `createOverlayUnsavedChangesGuard`) and opens the new one once it does.
- `OverlaySingleSlot`: `{ open: (openFn: () => OverlayRef | null) => OverlayRef | null; }`. One open overlay shared by several single openers, created with `createOverlaySingleSlot`. Made by `createOverlaySingleSlot`.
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
- `OverlayTreeContainmentOptions`:
  - `target`: `Node`. The pointerdown/click target to test.
  - `rootPane`: `HTMLElement`. The panel whose tree defines "inside" - typically the anchored panel's own pane.
  - `openOverlays`: `OverlayRef<object, unknown>[]`. All currently open overlays (from the overlay manager).
- `OverlayTypedConfig`: All of `OverlayInputsConfig` and: Config options that are typed against the overlay component.
  - `result?`: `OverlayResultMarker<TResult>`. Types the overlay's result, see `overlayResult`.
- `OverlayUnsavedChangesDismissSources`: Which close sources the guard should intercept.
  - `outsidePointer?`: `boolean`.
  - `escape?`: `boolean`.
  - `closeCall?`: `boolean`.
  - `drag?`: `boolean`.
  - `replace?`: `boolean`.
  - `navigation?`: `boolean`.
- `OverlayUnsavedChangesGuardRef`: All of `UnsavedChangesTrackerRef` and: Made by `createOverlayUnsavedChangesGuard`.
  - `destroy`: `() => void`. Stop guarding closes and release the guard.
- `QueryParamOverlayDefinition`: Made by `defineQueryParamOverlay`.
  - `component`: `Type<TComponent>`. The overlay component.
  - `config`: `OverlayConfig`. The base overlay config.
  - `injectRef`: `() => OverlayRef<TComponent, TResult>`. Returns the typed overlay ref.
  - `kind`: `queryParamOverlay`.
  - `queryParamKey`: `string`. The query param key that drives the overlay's open/close lifecycle.
- `QueryParamOverlayDefinitionConfig`: All of `OverlayDefinitionConfig` and:
  - `queryParamKey`: `string`. The query param key that drives the overlay's open/close lifecycle.
- `QueryParamOverlayHost`: The shape a component must have to be usable with `defineQueryParamOverlay`.
  - `overlayQueryParam`: `ModelSignal<any>`.
- `QueryParamOverlayOpener`: Made by `createOverlayOpener`.
  - `open`: `(value: TQueryParam) => void`. Open the overlay by writing the given value to the query param.
  - `close`: `() => void`. Close the overlay by removing the query param.
- `QueryParamOverlayValue`: `TComponent extends { overlayQueryParam: ModelSignal<infer TValue> } ? Extract<TValue, string> : string`. Extracts the query param value type from the component's `overlayQueryParam` model. Made by `createOverlayOpener`.
- `ResolveClosestOverlayOptions`:
  - `overlayRef`: `OverlayRef<object, unknown> | null`.
  - `element`: `ElementRef<HTMLElement>`.
  - `openOverlays`: `OverlayRef<object, unknown>[]`.
- `SingleOverlayOpener`: Made by `createOverlayOpener`.
  - `open`: `(config?: OverlayOpenerOpenConfig<TResult, TComponent>) => OverlayRef<TComponent, TResult> | null`. Open the overlay, replacing the one the slot has open.
- `UnsavedChangesConfirmContext`: The second argument every `UnsavedChangesConfirmFn` receives.
  - `signal`: `AbortSignal`. Aborts when the session this confirm belongs to ends underneath it - a logout, or an explicit `abandonAll()`.
- `UnsavedChangesConfirmFn`: `( value: T, context: UnsavedChangesConfirmContext, ) => boolean | Promise<boolean> | Observable<boolean> | unknown`. Decides whether a value with unsaved changes may be discarded.
- `UnsavedChangesSource`: `FieldTree<T> | Signal<FieldTree<T> | null> | AbstractControl | WritableSignal<T>`. The value source an unsaved-changes tracker watches.
- `UnsavedChangesTabConfig`: How an unsaved-changes tracker surfaces itself on the browser tab.
  - `lock?`: `boolean`; default `true`. Make the browser ask for confirmation before the tab is closed, reloaded, or navigated away from while there are unsaved changes (`beforeunload`).
  - `titleMarker?`: `boolean | string`; default `false`. Prefix the tab title with a marker while there are unsaved changes.
  - `flash?`: `boolean | { interval?: number; whenHidden?: boolean }`; default `false`. Blink the tab while there are unsaved changes: the title marker (and the favicon dot, if enabled) is toggled on and off - the closest thing the web has to an "attention needed" tab flash, since no browser exposes one.
  - `favicon?`: `boolean | { color?: string }`; default `false`. Draw a dot on the site's favicon while there are unsaved changes, via the [favicon store](/core/seo#favicon).
  - `badge?`: `boolean | number`; default `false`. Show an app badge while there are unsaved changes (Badging API).
- `UnsavedChangesTabLockRef`: Made by `createUnsavedChangesTabLock` (`core/unsaved-changes`).
  - `destroy`: `() => void`. Release the lock and remove the title marker / app badge.
- `UnsavedChangesTrackerRef`: Made by `createUnsavedChangesTracker` (`core/unsaved-changes`).
  - `hasChanges`: `Signal<boolean>`. Whether the current value differs from the default.
  - `isAbandoned`: `Signal<boolean>`. Whether this guard was switched off because the session ended underneath it (a logout, or an explicit `injectUnsavedChangesCoordinator().abandonAll()`).
  - `defaultValue`: `Signal<T | null>`. The current baseline.
  - `runCheck`: `() => Promise<boolean>`. Resolves `true` if there are no changes or the user confirmed the discard, `false` otherwise.
  - `refreshDefaultValue`: `() => void`. Re-baseline to the current value - e.g. after a save that keeps the form open.
  - `restoreDefaultValue`: `() => void`. Write the default back onto the source (revert edits).
  - `tab`: `UnsavedChangesTabLockRef | null`. The tab guard (`beforeunload` lock, title marker, app badge) driven by `hasChanges` - `null` when the tracker was created with `tab: false`.

## Variables

`--et-floating-panel-distance`, `--et-floating-panel-enter-duration`, `--et-floating-panel-leave-duration`, `--et-floating-tip-background`, `--et-floating-tip-border`, `--et-floating-tip-color`, `--et-floating-tip-max-width`, `--et-floating-tip-radius`, `--et-overlay-backdrop-color`, `--et-overlay-backdrop-filter`, `--et-overlay-body-divider-color`, `--et-overlay-body-min-block-size`, `--et-overlay-body-padding-block`, `--et-overlay-footer-padding-block-start`, `--et-overlay-header-padding-block-end`, `--et-overlay-max-width`, `--et-overlay-padding-block`, `--et-overlay-padding-inline`, `--et-overlay-radius`, `--et-overlay-surface-background`, `--et-overlay-surface-border-color`, `--et-overlay-surface-border-width`, `--et-overlay-surface-color`, `--et-scrim-color`
