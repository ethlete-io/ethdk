# stream/consent

## `[etStreamConsentAccept]`

Apply to a button to grant stream consent on click.

## `et-stream-consent`

Prompts the user to allow third-party stream playback and offers a settings button when the consent provider supports it.

## `[etStreamConsent]`

Headless consent gate: holds whether the user agreed to load third-party stream players, via your consent provider or its own state.

## Functions

Called in the class, imported from `@ethlete/components`.

- `injectStreamUserConsentProvider(): ConsentHandler` Only in a field or the constructor.

## Types

- `ConsentHandler`: Made by `injectStreamUserConsentProvider`.
  - `isGranted`: `Signal<boolean>`. Signal that is `true` when consent has been granted.
  - `grant`: `() => void`. Grants consent and writes the decision back to the source.
  - `revoke?`: `() => void`. Revokes consent and writes the decision back to the source.
  - `openSettings?`: `() => void`. Opens the consent manager's settings.

## Variables

`--et-stream-consent-border-radius`, `--et-stream-consent-description-line-height`, `--et-stream-consent-description-size`, `--et-stream-consent-description-weight`, `--et-stream-consent-gap`, `--et-stream-consent-heading-letter-spacing`, `--et-stream-consent-heading-line-height`, `--et-stream-consent-heading-size`, `--et-stream-consent-heading-weight`, `--et-stream-consent-icon-size`, `--et-stream-consent-padding`, `--et-stream-overlay-card-heading-letter-spacing`, `--et-stream-overlay-card-heading-line-height`, `--et-stream-overlay-card-heading-size`, `--et-stream-overlay-card-heading-weight`
