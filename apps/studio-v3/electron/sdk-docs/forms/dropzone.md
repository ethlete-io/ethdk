# forms/dropzone

## `et-dropzone`

Accepts files by drop or file picker, validates them and handles uploads.

Takes as content: `et-label`, anything, `et-hint`.

- `upload`: `AnyDropzoneUploadConfig<TValue>`; required. The upload workflow configuration.
  - `selectValue`: `(response: unknown) => TValue`. Maps the upload response to the value that gets pushed into the form control (e.g. `(media) => media.uuid`).
  - `resolveExisting`: `(value: TValue) => DropzoneExistingFileInfo`. Maps a value that is already part of the form control (edit forms) to display info.
  - `createUploadHandle`: `(options: DropzoneUploadHandleOptions) => DropzoneUploadHandle<TValue>`. Creates the upload handle for one file.
  - `executeDelete`: `(options: DropzoneDeleteOptions<TValue>) => Promise<DropzoneUploadError>`.
  - `deleteIncludesExisting`: `boolean`.
- `layout`: `area`, `row`; default `area`. `'area'` is the large drop area with a single file previewed inside it.
- `labels`: `Partial<DropzoneLabels>`; not set by default. Per-instance overrides of the dropzone labels, merged over `provideDropzoneLabels()`.
- `uploadErrorMessage`: `(entry: DropzoneEntry) => string`; not set by default. Overrides the built-in per-entry upload failure message (e.g. for i18n).
- `[(value)]`: `TValue | TValue[]`; not set by default. The control's current value.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`. View-only: the entries stay visible and the control stays focusable, nothing can be changed.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `multiple`: `boolean`; default `false`. Whether multiple files can be uploaded.
- `maxPreviewFileSize`: `number`. Images larger than this many bytes get no preview, so a large photo is not held in memory as a data URL.
- `accept`: `string`; default `''`. Accepted file types with the native `accept` semantics (`.png`, `image/png`, `image/*`), for a dropzone without a `dropzoneFiles()` rule.
- `maxFileSize`: `number`. Maximum size of a single file in bytes.
- `minFileSize`: `number`. Minimum size of a single file in bytes.
- `minImageWidth`: `number`. Minimum width of a picked raster image in pixels; smaller images are rejected as `imageTooSmall` before the crop step and the upload.
- `minImageHeight`: `number`. Minimum height of a picked raster image in pixels, like {@link minImageWidth}.
- `crop`: `DropzoneCropConfig`; not set by default. Sends picked images through a crop step before they upload.
  - `aspectRatio`: `number`. Width divided by height of the crop, e.g. `1` for a square or `16 / 9`.
  - `shape`: `rect`, `round`; default `rect`. Shape of the crop frame.
  - `maxWidth`: `number`. Scales the cropped image down to at most this many pixels wide.
  - `maxHeight`: `number`. Scales the cropped image down to at most this many pixels high.
  - `type`: `string`. MIME type of the cropped file.
  - `quality`: `number`; default `0.92`. Encoder quality from 0 to 1 for lossy types.
- `color`: `ColorThemeInput`; not set by default.

## `et-dropzone-crop`

The default crop step of `et-dropzone`: the image with a crop frame, cancel and confirm.

- `file`: `File`; required.
- `config`: `DropzoneCropConfig`; required.
  - `aspectRatio`: `number`. Width divided by height of the crop, e.g. `1` for a square or `16 / 9`.
  - `shape`: `rect`, `round`; default `rect`. Shape of the crop frame.
  - `maxWidth`: `number`. Scales the cropped image down to at most this many pixels wide.
  - `maxHeight`: `number`. Scales the cropped image down to at most this many pixels high.
  - `type`: `string`. MIME type of the cropped file.
  - `quality`: `number`; default `0.92`. Encoder quality from 0 to 1 for lossy types.
- `areaLabel`: `string`; default `''`.
- `confirmLabel`: `string`; default `''`.
- `cancelLabel`: `string`; default `''`.
- `disabled`: `boolean`; default `false`.

## `[etDropzoneCrop]`

Crop state for one image file: a rect in image pixels, aspect-locked when the config has an `aspectRatio` and free otherwise, moved by `etDropzoneCropRect`, resized by `etDropzoneCropHandle` and by keyboard (arrows move, shift + arrows resize).

- `file`: `File`; required.
- `config`: `DropzoneCropConfig`; required.
  - `aspectRatio`: `number`. Width divided by height of the crop, e.g. `1` for a square or `16 / 9`.
  - `shape`: `rect`, `round`; default `rect`. Shape of the crop frame.
  - `maxWidth`: `number`. Scales the cropped image down to at most this many pixels wide.
  - `maxHeight`: `number`. Scales the cropped image down to at most this many pixels high.
  - `type`: `string`. MIME type of the cropped file.
  - `quality`: `number`; default `0.92`. Encoder quality from 0 to 1 for lossy types.

## `[etDropzoneCropHandle]`

A resize handle on one corner of the crop frame.

- `etDropzoneCropHandle`: `nw`, `ne`, `sw`, `se`; required.

## `[etDropzoneCropRect]`

The crop frame: starts a move on pointer down and takes keyboard focus.

## `et-dropzone[crop]`

Turns on the crop step of `et-dropzone`: with it imported, `<et-dropzone [crop]="{ aspectRatio: 1 }">` sends picked images through the crop step before they upload.

## `[etDropzone]`

Handles file selection, drag state and validation, and stores uploaded or existing values in `value`.

- `[(value)]`: `TValue | TValue[]`; not set by default. The control's current value.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`. View-only: the entries stay visible and the control stays focusable, nothing can be changed.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `upload`: `AnyDropzoneUploadConfig<TValue>`; not set by default. The upload workflow configuration.
  - `selectValue`: `(response: unknown) => TValue`. Maps the upload response to the value that gets pushed into the form control (e.g. `(media) => media.uuid`).
  - `resolveExisting`: `(value: TValue) => DropzoneExistingFileInfo`. Maps a value that is already part of the form control (edit forms) to display info.
  - `createUploadHandle`: `(options: DropzoneUploadHandleOptions) => DropzoneUploadHandle<TValue>`. Creates the upload handle for one file.
  - `executeDelete`: `(options: DropzoneDeleteOptions<TValue>) => Promise<DropzoneUploadError>`.
  - `deleteIncludesExisting`: `boolean`.
- `maxPreviewFileSize`: `number`. Images larger than this many bytes get no preview, so a large photo is not held in memory as a data URL.
- `accept`: `string`; default `''`. Accepted file types with the native `accept` semantics (`.png`, `image/png`, `image/*`), for a dropzone without a `dropzoneFiles()` rule.
- `maxFileSize`: `number`. Maximum size of a single file in bytes.
- `minFileSize`: `number`. Minimum size of a single file in bytes.
- `minImageWidth`: `number`. Minimum width of a picked raster image in pixels; smaller images are rejected as `imageTooSmall` before the crop step and the upload.
- `minImageHeight`: `number`. Minimum height of a picked raster image in pixels, like {@link minImageWidth}.
- `multiple`: `boolean`; default `false`. Whether multiple files can be uploaded.
- `crop`: `DropzoneCropConfig`; not set by default. Sends picked images through a crop step before they upload.
  - `aspectRatio`: `number`. Width divided by height of the crop, e.g. `1` for a square or `16 / 9`.
  - `shape`: `rect`, `round`; default `rect`. Shape of the crop frame.
  - `maxWidth`: `number`. Scales the cropped image down to at most this many pixels wide.
  - `maxHeight`: `number`. Scales the cropped image down to at most this many pixels high.
  - `type`: `string`. MIME type of the cropped file.
  - `quality`: `number`; default `0.92`. Encoder quality from 0 to 1 for lossy types.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## Variables

`--et-dropzone-border-color`, `--et-dropzone-border-radius`, `--et-dropzone-border-width`, `--et-dropzone-crop-handle-size`, `--et-dropzone-crop-max-height`, `--et-dropzone-disabled-opacity`, `--et-dropzone-error-font-size`, `--et-dropzone-gap`, `--et-dropzone-hint-font-size`, `--et-dropzone-label-font-size`, `--et-dropzone-min-height`, `--et-dropzone-readonly-min-height`, `--et-dropzone-row-height`, `--et-dropzone-support-duration`, `--et-dropzone-thumbnail-size`, `--et-dropzone-transition-duration`, `--et-dropzone-warning-font-size`, `--et-on-scrim-color`, `--et-scrim-color`, `--et-surface-control-text-hover`
