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

## Variables

`--et-notification-border-radius`, `--et-notification-border-width`, `--et-notification-font-size`, `--et-notification-gap`, `--et-notification-icon-size`, `--et-notification-line-height`, `--et-notification-max-width`, `--et-notification-message-font-size`, `--et-notification-message-line-height`, `--et-notification-message-opacity`, `--et-notification-min-width`, `--et-notification-padding`, `--et-notification-progress-bar-height`, `--et-notification-shadow`, `--et-notification-stack-gap`, `--et-notification-stack-z-index`, `--et-notification-title-font-weight`, `--et-progress-bar-height`, `--et-viewport-inset-bottom`, `--et-viewport-inset-left`, `--et-viewport-inset-right`, `--et-viewport-inset-top`
