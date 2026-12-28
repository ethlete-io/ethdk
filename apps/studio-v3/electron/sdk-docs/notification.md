# notification

## `[etNotificationAction]`

Runs a notification's primary action when clicked.

- `etNotificationAction`: `primary`, `secondary`; default `primary`. Which action this element runs - `etNotificationAction="secondary"` for the quieter one.

## `et-notification`

Renders a toast with a status icon, message and optional actions.

- `ref`: `{ id: string; entry: Signal<NotificationEntry>; update: (partial: Partial<NotificationConfig>) => void; replaceConfig: (next: NotificationConfig) => void; replacementCount: () => number; dismiss: () => void; pauseTimer: (reason?: NotificationPauseReason) => void; resumeTimer: (reason?: NotificationPauseReason) => void; afterDismissed: () => Observable<void>; markDismissed: () => void; }`; required.
- `color`: `ColorThemeInput`; not set by default.
- `surface`: `string`; not set by default.

## `[etNotification]`

Headless notification: binds to a notification `ref` and provides its content, actions and dismissal.

- `ref`: `{ id: string; entry: Signal<NotificationEntry>; update: (partial: Partial<NotificationConfig>) => void; replaceConfig: (next: NotificationConfig) => void; replacementCount: () => number; dismiss: () => void; pauseTimer: (reason?: NotificationPauseReason) => void; resumeTimer: (reason?: NotificationPauseReason) => void; afterDismissed: () => Observable<void>; markDismissed: () => void; }`; required.

## `[etNotificationDismiss]`

Apply to a button to dismiss its notification on click.

## `[etNotificationItem]`

Registers the host element with the notification stack using the ID from its `ref`.

- `etNotificationItem`: `{ id: string; entry: Signal<NotificationEntry>; update: (partial: Partial<NotificationConfig>) => void; replaceConfig: (next: NotificationConfig) => void; replacementCount: () => number; dismiss: () => void; pauseTimer: (reason?: NotificationPauseReason) => void; resumeTimer: (reason?: NotificationPauseReason) => void; afterDismissed: () => Observable<void>; markDismissed: () => void; }`; required.

## `[etNotificationStack]`

Headless container that stacks and positions the notifications the notification manager shows.

## `[etNotificationSwipeToDismiss]`

Swipe-to-dismiss for a notification: drag it toward the edge its stack is docked to and let go.

## Functions

Called in the class, imported from `@ethlete/components`.

- `createNotificationPromiseFn(deps: Omit<RunNotificationPromiseOptions, 'work' | 'content'>): NotificationPromiseFn` Builds the manager's `promise` method. Both public signatures share this one implementation, hence the cast - the overloads exist to type the settle callbacks (a query hands them a `QueryErrorResponse`, everything else an `unknown`), not to pick different code paths.
- `createNotificationRef(config: NotificationConfig, options2: { managerConfig: NotificationManagerConfig; beforeChange?: () => void }): { id: string; entry: Signal<NotificationEntry>; update: (partial: Partial<NotificationConfig>) => void; replaceConfig: (next: NotificationConfig) => void; replacementCount: () => number; dismiss: () => void; pauseTimer: (reason?: NotificationPauseReason) => void; resumeTimer: (reason?: NotificationPauseReason) => void; afterDismissed: () => Observable<void>; markDismissed: () => void; }`
- `injectNotificationManager(): NotificationManager` Only in a field or the constructor.
- `resolveNotificationStatusIcon(config: NotificationManagerConfig, status: NotificationStatus): string` The icon a status renders when the notification itself doesn't name one. A partial `statusIcons` map only speaks for the statuses it lists - the rest keep their `DEFAULT_NOTIFICATION_STATUS_ICONS` icon, and a listed `null` opts that status out.
- `toNotificationContent(content: NotificationContentInput): NotificationContentInit` Normalizes the string shorthand of a `NotificationContentInput`.

## Types

- `AnyNotificationPromiseWork`: `NotificationPromiseWork<unknown> | ReadonlyQuery<QueryArgs> | AnyLegacyQuery`. Anything the promise API accepts, before it has been told apart.
- `EthleteColorThemeNameRegistry`: `object`.
- `EthleteColorThemeNames`: `object`. Augmentable registry for the literal set of color theme names an app defines.
- `LegacyColorThemeName`: `EthleteColorThemeNameRegistry extends { name: infer N extends string } ? N : never`.
- `NotificationAction`:
  - `label`: `string`.
  - `handler`: `() => void`.
  - `dismiss?`: `boolean`; default `true`. Whether clicking the action dismisses the notification.
- `NotificationConfig`:
  - `status`: `error`, `info`, `loading`, `success`.
  - `title`: `string`.
  - `message?`: `string`.
  - `content?`: `{ component: Type<unknown>; inputs?: Record<string, unknown> }`. Renders a component below the message inside the default notification, with optional Angular inputs.
  - `action?`: `NotificationAction`.
  - `secondaryAction?`: `NotificationAction`. A second, quieter action rendered next to `NotificationConfig.action` (e.g. a cancel next to a confirm).
  - `duration?`: `number`. Auto-dismiss duration in milliseconds.
  - `progress?`: `number`. Optional progress value (0–100).
  - `id?`: `string`. Identity of the notification.
  - `icon?`: `string | null`. Icon name rendered in front of the title, overriding the default for the notification's status.
- `NotificationContentInit`: The content half of a `NotificationConfig` - everything except the `status`, which is decided by whatever opens the notification (see `NotificationManager.promise`). Made by `toNotificationContent`.
  - `id?`: `string`. Identity of the notification.
  - `content?`: `{ component: Type<unknown>; inputs?: Record<string, unknown> }`. Renders a component below the message inside the default notification, with optional Angular inputs.
  - `title`: `string`.
  - `message?`: `string`.
  - `progress?`: `number`. Optional progress value (0–100).
  - `duration?`: `number`. Auto-dismiss duration in milliseconds.
  - `icon?`: `string | null`. Icon name rendered in front of the title, overriding the default for the notification's status.
  - `action?`: `NotificationAction`.
  - `secondaryAction?`: `NotificationAction`. A second, quieter action rendered next to `NotificationConfig.action` (e.g. a cancel next to a confirm).
- `NotificationContentInput`: `NotificationContentInit | string`. A `NotificationContentInit`, or just a string to use as the title.
- `NotificationEntry`:
  - `id`: `string`.
  - `config`: `NotificationConfig`.
  - `isDismissing`: `boolean`.
  - `isDismissed`: `boolean`.
- `NotificationManager`: Made by `injectNotificationManager`.
  - `open`: `(config: NotificationConfig) => NotificationRef`. Opens a notification and returns its ref.
  - `promise`: `NotificationPromiseFn`. Opens a `loading` notification that follows a promise, observable or query - see `NotificationPromiseFn`.
  - `dismissAll`: `() => void`.
  - `notifications`: `Signal<NotificationRef[]>`.
  - `visibleNotifications`: `Signal<NotificationRef[]>`.
- `NotificationManagerConfig`:
  - `position`: `bottom-center`, `bottom-end`, `bottom-start`, `top-center`, `top-end`, `top-start`; default `'bottom-end'`. Position of the notification stack on screen.
  - `maxVisible`: `number`; default `3`. Maximum number of simultaneously visible notifications, floored at `1`.
  - `defaultDuration`: `Partial<Record<NotificationStatus, number>>`; default `{ success: 4000, info: 4000, loading: 0, error: 0 }`. Default auto-dismiss duration (ms) per status.
  - `statusColorMapping?`: `Partial<Record<NotificationStatus, RegisteredColorThemeName>>`. Maps each notification status to a color key used by `ProvideColorDirective`.
  - `controlsColor?`: `RegisteredColorThemeName`. Color key applied to control elements (e.g. the dismiss button).
  - `statusIcons?`: `Partial<Record<NotificationStatus, string | null>>`; default `{ success: 'et-circle-check', error: 'et-triangle-exclamation', info: 'et-circle-info', loading: null }`. Icon rendered per status, overridable per notification via `NotificationConfig.icon`.
  - `swipeToDismiss?`: `boolean`; default `true`. Whether a notification can be swiped away with a pointer or finger.
  - `component?`: `Type<unknown>`. The component the stack renders for each notification instead of `et-notification`.
- `NotificationPromiseContent`: What a notification says while work runs, and once it settles.
  - `loading`: `NotificationContentInput`.
  - `success`: `NotificationContentInput | ((value: TValue) => NotificationContentInput)`. Content for the resolved value.
  - `error`: `NotificationContentInput | ((error: TError) => NotificationContentInput)`. Content for the failure.
- `NotificationPromiseFn`: `{ <TValue>( work: NotificationPromiseWork<TValue>, content: NotificationPromiseContent<TValue, unknown>, ): NotificationRef; <TArgs extends QueryArgs>( query: ReadonlyQuery<TArgs>, content: NotificationPromiseContent<ResponseType<TArgs>, QueryErrorResponse>, ): NotificationRef; <TQuery extends AnyLegacyQuery>( query: TQuery, content: NotificationPromiseContent<ResponseType<QueryArgsOf<TQuery['newQuery']>>, QueryErrorResponse>, ): NotificationRef; }`. Opens a `loading` notification and turns it into the success or error one when the work settles - the same notification, updated in place, not a second toast. Made by `createNotificationPromiseFn`.
- `NotificationPromiseWork`: `PromiseLike<TValue> | Observable<TValue>`. Work a notification can follow.
- `NotificationRef`:
  - `id`: `string`.
  - `entry`: `Signal<NotificationEntry>`.
  - `update`: `(partial: Partial<NotificationConfig>) => void`.
  - `replaceConfig`: `(next: NotificationConfig) => void`.
  - `dismiss`: `() => void`.
  - `pauseTimer`: `(reason?: NotificationPauseReason) => void`.
  - `resumeTimer`: `(reason?: NotificationPauseReason) => void`.
  - `afterDismissed`: `() => Observable<void>`.
  - `markDismissed`: `() => void`.
- `NotificationStatus`: `error`, `info`, `loading`, `success`.
- `RegisteredColorThemeName`: `[keyof EthleteColorThemeNames | LegacyColorThemeName] extends [never] ? string : Extract<keyof EthleteColorThemeNames, string> | LegacyColorThemeName`.
- `RunNotificationPromiseOptions`:
  - `work`: `AnyNotificationPromiseWork`.
  - `content`: `NotificationPromiseContent<never, never>`.
  - `open`: `(config: NotificationConfig) => NotificationRef`.
  - `injector`: `Injector`. Injector the query-following effect runs in - `promise()` is called from event handlers, not DI.

## Variables

`--et-notification-border-radius`, `--et-notification-border-width`, `--et-notification-font-size`, `--et-notification-gap`, `--et-notification-icon-size`, `--et-notification-line-height`, `--et-notification-max-width`, `--et-notification-message-font-size`, `--et-notification-message-line-height`, `--et-notification-message-opacity`, `--et-notification-min-width`, `--et-notification-padding`, `--et-notification-progress-bar-height`, `--et-notification-shadow`, `--et-notification-stack-gap`, `--et-notification-stack-z-index`, `--et-notification-title-font-weight`, `--et-progress-bar-height`, `--et-viewport-inset-bottom`, `--et-viewport-inset-left`, `--et-viewport-inset-right`, `--et-viewport-inset-top`
