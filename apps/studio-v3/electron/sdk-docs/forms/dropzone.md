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
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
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

## Functions

Called in the class, imported from `@ethlete/components`.

- `createDefaultDropzoneArgs(file: File): { body: FormData }` Builds the default upload args for one file: a `FormData` body with the file appended as `"file"`.
- `createExistingDropzoneEntry<TValue>(options: CreateExistingDropzoneEntryOptions<TValue>): DropzoneEntry<TValue>`
- `createFileDropzoneEntry<TValue>(options: CreateFileDropzoneEntryOptions<TValue>): DropzoneEntry<TValue>`
- `defaultDropzoneRejectionMessage(rejection: DropzoneFileRejection, constraints: DropzoneFileConstraints | undefined): string`
- `disposeDropzoneEntry<TValue>(entry: DropzoneEntry<TValue>): void` Releases all resources held by an entry (preview read, in-flight upload).
- `dropzoneFiles<TValue, TPathKind extends PathKind = PathKind.Root>(path: SchemaPath<TValue, SchemaPathRules.Supported, TPathKind>, constraints: DropzoneFileConstraints | (() => DropzoneFileConstraints)): void` Schema rule that validates the files selected in a dropzone bound to this field. Files violating the constraints are never uploaded; each violation surfaces as a regular validation error (`kind: 'dropzoneFiles'`) on the field until the next selection, removal or clear. Count and emptiness constraints are plain value validation - use `required()`, `minLength()` and `maxLength()` for those.
- `formatFileSize(bytes: number): string` Formats a byte count as a short human readable string (e.g. `1.5 MB`).
- `isFileAccepted(file: File, accept: string): boolean` Checks a file against the native `accept` attribute semantics (`.ext`, `type/subtype`, `type/*`).

## Types

- `AnyDropzoneUploadConfig`:
  - `selectValue`: `(response: unknown) => TValue`. Maps the upload response to the value that gets pushed into the form control (e.g. `(media) => media.uuid`).
  - `resolveExisting?`: `(value: TValue) => DropzoneExistingFileInfo`. Maps a value that is already part of the form control (edit forms) to display info.
  - `createUploadHandle`: `(options: DropzoneUploadHandleOptions) => DropzoneUploadHandle<TValue>`. Creates the upload handle for one file.
- `CreateExistingDropzoneEntryOptions`:
  - `value`: `TValue`.
  - `upload`: `Signal<AnyDropzoneUploadConfig<TValue>>`.
- `CreateFileDropzoneEntryOptions`:
  - `file`: `File`.
  - `handle`: `DropzoneUploadHandle<TValue>`.
  - `maxPreviewFileSize?`: `number`; default `DEFAULT_DROPZONE_MAX_PREVIEW_FILE_SIZE`. Images larger than this many bytes get no preview.
- `DropzoneEntry`: Made by `createExistingDropzoneEntry`, `createFileDropzoneEntry`.
  - `id`: `string`. Unique id of this entry.
  - `source`: `DropzoneEntrySource<TValue>`. What this entry was created from - a picked/dropped file or an existing form control value.
  - `name`: `Signal<string>`. Human readable name (file name or resolved from the existing value).
  - `size`: `Signal<number | null>`. File size in bytes.
  - `mimeType`: `Signal<string | null>`. The file's MIME type, e.g. `image/png`.
  - `uploadedAt`: `Signal<Date | null>`. When the file was uploaded, as far as the server's display info says.
  - `previewUrl`: `Signal<string | null>`. Preview URL: a `data:` URL for image files, read asynchronously so it starts as `null`, or the resolver-provided URL for existing values.
  - `status`: `Signal<DropzoneEntryStatus>`.
  - `progress`: `Signal<number | null>`. Upload progress in percent.
  - `error`: `Signal<DropzoneUploadError | null>`. The upload error, if the last upload attempt failed.
  - `errorMessage`: `Signal<string | null>`. The first human readable error message of a failed upload, normalized across query flavors.
  - `value`: `Signal<TValue | null>`. The form control value of this entry.
  - `response`: `Signal<TResponse | null>`. The server's response to this entry's upload.
- `DropzoneEntrySource`: `{ type: 'file'; file: File } | { type: 'existing'; value: TValue }`.
- `DropzoneEntryStatus`: `error`, `existing`, `success`, `uploading`.
- `DropzoneExistingFileInfo`: Display information for a file: one already part of the form control (from `resolveExisting`, e.g. media uploaded in a previous session inside an edit form) or one uploaded in this session (from `selectFileInfo`).
  - `previewUrl?`: `string | null`. URL rendered as a preview thumbnail.
  - `name?`: `string`. Human readable name of the file.
  - `size?`: `number | null`. File size in bytes.
  - `mimeType?`: `string | null`. The file's MIME type, e.g. `image/png`.
  - `uploadedAt?`: `Date | string | number | null`. When the file was uploaded, as a `Date`, an ISO string or epoch milliseconds.
- `DropzoneFileConstraints`:
  - `accept?`: `string`. Accepted file types using the native `accept` attribute semantics (`.png`, `image/png`, `image/*`).
  - `maxFileSize?`: `number`. Maximum size of a single file in bytes.
  - `minFileSize?`: `number`. Minimum size of a single file in bytes.
  - `minImageWidth?`: `number`. Minimum width of a picked raster image in pixels.
  - `minImageHeight?`: `number`. Minimum height of a picked raster image in pixels.
  - `message?`: `(rejection: DropzoneFileRejection) => string`. Overrides the built-in per-rejection error message (e.g. for i18n).
- `DropzoneFileRejection`:
  - `file`: `File`.
  - `reason`: `accept`, `imageTooSmall`, `maxFileSize`, `maxFiles`, `minFileSize`.
- `DropzoneFileRejectionReason`: `accept`, `imageTooSmall`, `maxFileSize`, `maxFiles`, `minFileSize`.
- `DropzoneUploadError`: `QueryErrorResponse | RequestError`. The upload error of a failed entry.
- `DropzoneUploadHandle`: A per-file upload handle.
  - `state`: `Signal<DropzoneUploadState>`.
  - `progress`: `Signal<number | null>`. Upload progress in percent.
  - `error`: `Signal<DropzoneUploadError | null>`. The raw upload error of the last failed attempt.
  - `errorMessage`: `Signal<string | null>`. The first human readable error message, normalized across query flavors.
  - `value`: `Signal<TValue | null>`. The resolved form control value.
  - `response?`: `Signal<unknown>`. The server's response to the upload.
  - `fileInfo?`: `Signal<DropzoneExistingFileInfo | null>`. Display information mapped from the response by `selectFileInfo`.
  - `execute`: `() => void`. (Re)runs the upload with the frozen request args.
  - `dispose`: `() => void`. Releases the underlying query (aborts an in-flight request).
- `DropzoneUploadHandleOptions`:
  - `file`: `File`.
  - `injector`: `Injector`.
- `DropzoneUploadState`: `error`, `success`, `uploading`. The lifecycle state of a single file upload, abstracted away from the query flavor.

## Variables

`--et-dropzone-border-color`, `--et-dropzone-border-radius`, `--et-dropzone-border-width`, `--et-dropzone-crop-handle-size`, `--et-dropzone-crop-max-height`, `--et-dropzone-disabled-opacity`, `--et-dropzone-error-font-size`, `--et-dropzone-gap`, `--et-dropzone-hint-font-size`, `--et-dropzone-label-font-size`, `--et-dropzone-min-height`, `--et-dropzone-readonly-min-height`, `--et-dropzone-row-height`, `--et-dropzone-support-duration`, `--et-dropzone-thumbnail-size`, `--et-dropzone-transition-duration`, `--et-dropzone-warning-font-size`, `--et-on-scrim-color`, `--et-scrim-color`, `--et-surface-control-text-hover`
