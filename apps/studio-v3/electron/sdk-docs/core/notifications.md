# core/notifications

## Functions

Called in the class, imported from `@ethlete/core`.

- `injectNotifications(): Notifications` Only in a field or the constructor.

## Types

- `NotificationActionConfig`: A button rendered on a notification.
  - `action`: `string`. Identifies this button in the service worker's `notificationclick` handler (`event.action`).
  - `title`: `string`. The button's label.
  - `icon?`: `string`. Icon URL for the button.
- `NotificationClickContext`: What `ShowNotificationConfig.onClick` is called with.
  - `tag`: `string`. The notification's tag - the generated one when the config did not set one.
  - `data`: `unknown`. Whatever was passed as `ShowNotificationConfig.data`.
  - `action?`: `string`. The action button that was clicked.
  - `event?`: `Event`. The underlying DOM event.
- `NotificationDeliveryPath`: `page`, `service-worker`, `unavailable`. Which of the two ways of putting a notification on screen was used.
- `NotificationPermissionState`: `default`, `denied`, `granted`, `unsupported`. The browser's notification permission, widened with `'unsupported'` - which covers both a browser without the Notification API and the server, where there is no `Notification` global to ask.
- `NotificationRef`: Handle on a notification handed to `Notifications.show`.
  - `tag`: `string`. The notification's tag - generated when the config did not provide one.
  - `shown$`: `Observable<NotificationDeliveryPath>`. Emits once the browser has taken the notification, with the path that carried it - or `'unavailable'` if nothing was shown - and completes.
  - `close`: `() => void`. Dismiss the notification.
- `Notifications`: The notification API, injected with `injectNotifications()`. Made by `injectNotifications`.
  - `isSupported`: `boolean`. Whether this browser exposes a Notification API at all - `false` on the server and in engines without it.
  - `permission`: `Signal<NotificationPermissionState>`. The current permission, kept in sync while the app runs: through the Permissions API where it has a `notifications` descriptor (Chromium, Firefox), and by re-reading it whenever the tab comes back to the foreground everywhere else - which is how a permission revoked in browser settings is picked up on WebKit.
  - `request`: `() => Observable<NotificationPermissionState>`. Show the browser's permission prompt, emitting the outcome once and completing.
  - `show`: `(config: ShowNotificationConfig) => NotificationRef`. Show a notification, if permission has been granted - this never prompts on its own, so run `request()` first.
  - `closeAll`: `() => void`. Close every notification this app has open - the ones shown through `show()` plus any persistent ones still in the tray from an earlier page load.
- `ShowNotificationConfig`:
  - `title`: `string`. The notification's headline.
  - `body?`: `string`. Body text below the title.
  - `icon?`: `string`. URL of the image shown as the notification's icon.
  - `badge?`: `string`. URL of a small monochrome badge, shown in the Android status bar when the icon does not fit.
  - `image?`: `string`. URL of a large image shown inside the notification.
  - `tag?`: `string`. Identity of the notification: showing another one with the same tag **replaces** it instead of stacking, and it is what `close()` matches on the service-worker path.
  - `data?`: `unknown`. Arbitrary payload, handed back to `onClick` and to the service worker's `notificationclick`.
  - `lang?`: `string`. Language of the title and body, as a BCP 47 tag.
  - `dir?`: `auto`, `ltr`, `rtl`. Text direction of the title and body.
  - `silent?`: `boolean`. Show without sound or vibration.
  - `requireInteraction?`: `boolean`. Keep the notification on screen until the user dismisses it, rather than auto-hiding it.
  - `renotify?`: `boolean`. Alert the user again when this notification replaces one with the same tag - by default a replacement is silent.
  - `vibrate?`: `number[]`. Vibration pattern in milliseconds, alternating vibrate and pause.
  - `timestamp?`: `number`. The time the notification is _about_, as an epoch timestamp - not when it is shown.
  - `actions?`: `NotificationActionConfig[]`. Buttons on the notification.
  - `path?`: `auto`, `page`, `service-worker`; default `'auto'`. Which delivery path to use.
  - `autoClose?`: `number`. Close the notification this many milliseconds after it is shown.
  - `onClick?`: `(context: NotificationClickContext) => void`. Called when the user clicks the notification (or one of its `actions`).
  - `onClose?`: `() => void`. Called when the notification is closed, by the user or by `close()`.
  - `onShow?`: `() => void`. Called once the notification is on screen.
  - `onError?`: `() => void`. Called when the browser failed to display the notification.
