# Dropzone

A file-upload form control with the upload workflow built in: files are picked via click or drag & drop, uploaded through a [@ethlete/query](https://www.npmjs.com/package/@ethlete/query) query you provide, and the resulting values (e.g. media uuids) land in the form control - with per-file progress, previews, error/retry and remove handling out of the box. Import `DROPZONE_IMPORTS`.

::: info Requires @ethlete/query
`@ethlete/components` has a peer dependency on `@ethlete/query`. The dropzone executes one query per file via the `upload` config - there is no other transport. Like the other [form controls](/components/forms), it implements Angular's signal forms contract and binds via `[formField]`.
:::

Define the upload route once with your query client (note `reportProgress: true`):

```ts
import { createPostQuery, createQueryClient } from '@ethlete/query';

type MediaView = { uuid: string; name: string };
type UploadMediaArgs = { response: MediaView; body: FormData };

const client = createQueryClient({ baseUrl: 'https://api.example.com', name: 'example' });

const uploadMedia = createPostQuery(client)<UploadMediaArgs>('/media', { reportProgress: true });
```

Then wire it into the component:

```ts
import { createDropzoneUpload, dropzoneFiles } from '@ethlete/components';

protected upload = createDropzoneUpload<UploadMediaArgs, string>({
  queryCreator: uploadMedia,
  selectValue: (media) => media.uuid,
  resolveExisting: (uuid) => ({
    name: `media-${uuid}.jpg`,
    previewUrl: `https://cdn.example.com/${uuid}/thumb.jpg`,
  }),
});

private formModel = signal<{ avatar: string | null }>({ avatar: null });

protected demoForm = form(this.formModel, (s) => {
  required(s.avatar, { message: 'Please upload a file' });
  dropzoneFiles(s.avatar, { accept: 'image/*', maxFileSize: 5 * 1024 * 1024 });
});
```

```html
<et-dropzone [formField]="demoForm.avatar" [upload]="upload">
  <et-label>Avatar</et-label>
  <et-hint>PNG or JPG.</et-hint>
</et-dropzone>
```

```ts
import { DROPZONE_IMPORTS } from '@ethlete/components';
```

The `<et-label>` and `<et-hint>` must come from `@ethlete/components` (`LabelDirective`). The legacy `@ethlete/cdk` `<et-label>` injects the cdk `FormFieldStateService`, which a components field never provides, so projecting it throws `NG0201`.

## Live demo

In single mode (the default) a successful upload replaces the drop area with a preview of the exact same size - no layout shift - plus replace/remove actions:

@example dropzone/dropzone-default 420px

## How uploads flow into the form value

The control value only ever contains the values of **successful uploads and existing entries, in entry order**. Files that are still uploading or have failed are visible in the UI (and in the headless `entries()` signal) but never appear in the value - a form submitted mid-upload simply doesn't contain the pending file. To block submission while uploads are running, read the headless directive's `anyUploading` signal (e.g. disable the submit button or use it in a schema validator).

- **Single mode** (`multiple` unset): the value is `TValue | null`. Selecting a new file replaces the current entry (and clears the value until the new upload succeeds).
- **Multiple mode** (`multiple`): the value is always an array (`[]` when empty). New uploads append on success; removing an entry removes its value.

The value type `TValue` is whatever your `selectValue` returns - typically a uuid string.

## Upload configuration

The `upload` input takes a config object; create it with the `createDropzoneUpload()` helper so `TArgs` and `TValue` are inferred:

| Property          | Required | Description                                                                                                                                                                                |
| ----------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `queryCreator`    | yes      | A `QueryCreator` for the upload route (usually `createPostQuery(client)<Args>('/route', { reportProgress: true })`). One query is created and executed per file.                           |
| `selectValue`     | yes      | Maps the upload response to the control value, e.g. `(media) => media.uuid`.                                                                                                               |
| `createArgs`      | no       | Builds the request args for a file. Default: `FormData` with the file appended under the field name `file`. Override to rename the field or add extra fields/params.                       |
| `resolveExisting` | no       | Maps a value already present in the control (edit forms) to display info (`name`, `size`, `mimeType`, `previewUrl`, `uploadedAt`). Required as soon as the control can start with a value. |
| `selectFileInfo`  | no       | Maps the upload response to display info for the uploaded entry - see [File data and server responses](#file-data-and-server-responses).                                                   |
| `delete`          | no       | Runs a request when an entry uploaded in this session is removed - see [Deleting on remove](#deleting-on-remove).                                                                          |

`resolveExisting` runs in a reactive context - it may read signals, so asynchronously loaded display data (e.g. an id → media map filled by another query) updates the entry as it arrives.

### Legacy V2 query

Apps still on the [legacy `V2QueryClient`](/query/legacy) build the config with `createV2DropzoneUpload` instead - same `upload` input, same `selectValue` / `resolveExisting`, but `queryCreator` takes a legacy creator (from `client.post(...)` or a `createLegacyQueryCreator` interop wrapper) and `createArgs` builds the `prepare()` arguments (default: `FormData` with the file under `file`). A fresh query is prepared and executed per file, and re-prepared on retry.

```ts
import { createV2DropzoneUpload } from '@ethlete/components';

protected upload = createV2DropzoneUpload({
  queryCreator: client.post({
    route: '/media',
    reportProgress: true,
    types: { args: def<{ body: FormData }>(), response: def<MediaLikeView>() },
  }),
  selectValue: (media) => media.uuid,
});
```

@example dropzone/dropzone-legacy-v-2-query 560px

The entry's `error()` then holds a `RequestError` (rather than the new query's `QueryErrorResponse`); the failure message and `uploadErrorMessage` handle both shapes. Prefer a genuine `V2QueryClient` creator over a `createLegacyQueryCreator` interop wrapper here - the interop query has a known teardown limitation that a native v2 creator avoids.

## Deleting on remove

Pass a `delete` config to clean up the file server-side when a user removes an entry, instead of only dropping it from the control value:

```ts
type DeleteMediaArgs = { response: void; pathParams: { id: string } };

const deleteMedia = createDeleteQuery(client)<DeleteMediaArgs>((p) => `/media/${p.id}`);

// in the component
protected upload = createDropzoneUpload<UploadMediaArgs, string, DeleteMediaArgs>({
  queryCreator: uploadMedia,
  selectValue: (media) => media.uuid,
  delete: {
    queryCreator: deleteMedia,
    createArgs: (id) => ({ pathParams: { id } }),
  },
});
```

`createArgs` builds the request args from the entry's control value, the same way the top-level `createArgs` builds them from a `File`. Removing an entry that's still uploading just cancels the in-flight request; nothing was persisted yet, so no delete request is made.

A delete request outlives the dropzone: navigating away right after a removal still lets it reach the server. Only `deleteSucceed` / `deleteFail` stay silent once the dropzone is destroyed.

Picking a new file in single mode is a removal too: the value it replaces is deleted under exactly the same rules, so "Replace file" and remove-then-pick leave the server in the same state.

### Existing values are not deleted by default

A `delete` runs for entries **uploaded in this session**. A value the control started with - one resolved through `resolveExisting` in an edit form - is only detached from the control; no request fires. Deleting a record the form was merely handed is destructive, and it usually belongs to something else: the same media may be rendered by another view, or attached to a submission that is still pending.

Where the control does own every value it shows, opt in:

```ts
delete: {
  queryCreator: deleteMedia,
  createArgs: (id) => ({ pathParams: { id } }),
  includeExisting: true,
},
```

`deleteSucceed` / `deleteFail` stay silent for a skipped delete, so an app reconciling its own state off those outputs is never told about a deletion that did not happen.

The entry disappears from the UI immediately; the delete request runs in the background afterwards. Its outcome surfaces through two more directive outputs: `deleteSucceed` (emits the deleted value) and `deleteFail` (emits `{ value, error }`, with the same `DropzoneUploadError` union as `uploadFail`). By the time either fires, the entry is already gone from `entries()`.

Without a `delete` config, removing an entry only updates the control locally, same as before.

### `removeAll()` vs `clear()`

Both empty the dropzone, but only one talks to the server:

- `removeAll()` removes every entry the way `removeEntry(id)` does: in-flight uploads are cancelled and each persisted value goes through the configured `delete` under the same rules (existing values only with `includeExisting`), reporting through `deleteSucceed` / `deleteFail`.
- `clear()` is a local reset. It drops the entries and the control value and never sends a `delete` request - use it when the form itself is discarded and the server state belongs to someone else.

`createV2DropzoneUpload` takes the same `delete` shape, with a legacy `queryCreator` in place of the new one.

## Options

On `et-dropzone` (forwarded to the headless `etDropzone` directive):

| Input                | Type                                         | Default            | Description                                                                                                              |
| -------------------- | -------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `upload`             | `AnyDropzoneUploadConfig<TValue>`            | -                  | The upload workflow config (required) - the result of `createDropzoneUpload()`.                                          |
| `multiple`           | `boolean`                                    | `false`            | Allow several files; the control value becomes an array.                                                                 |
| `maxPreviewFileSize` | `number`                                     | `10485760` (10 MB) | Images larger than this many bytes get no preview. `DEFAULT_DROPZONE_MAX_PREVIEW_FILE_SIZE`.                             |
| `accept`             | `string`                                     | `''`               | Accepted file types, native `accept` semantics. Also filters the native picker.                                          |
| `maxFileSize`        | `number \| undefined`                        | `undefined`        | Largest accepted file in bytes.                                                                                          |
| `minFileSize`        | `number \| undefined`                        | `undefined`        | Smallest accepted file in bytes.                                                                                         |
| `minImageWidth`      | `number \| undefined`                        | `undefined`        | Smallest accepted raster image width in pixels - see [minimum image size](#minimum-image-size).                          |
| `minImageHeight`     | `number \| undefined`                        | `undefined`        | Smallest accepted raster image height in pixels.                                                                         |
| `crop`               | `DropzoneCropConfig \| null`                 | `null`             | Sends picked images through a [crop step](#crop) before they upload. Needs `DROPZONE_CROP_IMPORTS`.                      |
| `layout`             | `'area' \| 'row'`                            | `'area'`           | `'row'` shrinks the drop area to one input-height row that holds a single file - see [compact row](#compact-row).        |
| `readonly`           | `boolean`                                    | `false`            | View-only: the entries stay visible, nothing can change.                                                                 |
| `hidden`             | `boolean`                                    | `false`            | Hides the whole field. A schema `hidden(...)` rule does the same without the input.                                      |
| `warnings`           | `string \| … \| null`                        | `null`             | Advisories for a dropzone not bound to signal forms - see [warnings](/components/forms#warnings-valid-but-worth-a-look). |
| `color`              | registered color theme name                  | -                  | Scopes a [color theme](/core/theming) to the control.                                                                    |
| `labels`             | `Partial<DropzoneLabels> \| null`            | `null`             | Overrides `DROPZONE_LABELS` for this instance, except the rejection messages.                                            |
| `uploadErrorMessage` | `((entry: DropzoneEntry) => string) \| null` | `null`             | Replaces the whole per-entry failure message.                                                                            |

Plus the shared control members: the `value` (`TValue \| TValue[] \| null`) and
`touched` models and the `disabled`, `invalid`, `errors`, `required`, `name` and
`aria-label`/`aria-labelledby` inputs - see [Forms](/components/forms).

`color`, `labels`, `layout`, `upload` and `uploadErrorMessage` are the component's own; the
rest is forwarded to the headless directive. `et-dropzone` takes its `TValue` from the
`upload` config, so the outputs below are typed by it (`deleteSucceed` emits a `string`
for a config whose `selectValue` returns one):

| Output          | Type                                            | Emits                                                     |
| --------------- | ----------------------------------------------- | --------------------------------------------------------- |
| `filesReject`   | `DropzoneFileRejection[]`                       | Every rejected file of one selection, in one batch.       |
| `uploadSucceed` | `DropzoneEntry<TValue>`                         | Per entry, after its value landed in the control.         |
| `uploadFail`    | `DropzoneEntry<TValue>`                         | Per entry whose upload failed.                            |
| `deleteSucceed` | `TValue`                                        | Per removed entry whose `delete` request succeeded.       |
| `deleteFail`    | `{ value: TValue; error: DropzoneUploadError }` | Per removed entry whose `delete` request failed or threw. |

`readonly` and `disabled` both come from the form schema (`readonly(s.media, …)` /
`disabled(s, …)`) and both stop every mutation - selecting, dropping, replacing,
retrying, removing, `removeAll()` and `clear()`. They differ in what the user sees: a **read-only** dropzone
keeps its entries at full contrast, because there is nothing to operate; a
**disabled** one dims and shows `not-allowed`. A file dropped on either is swallowed, so the
browser does not navigate away to it. See
[Forms](/components/forms#the-field-shell) for the shared convention.

A read-only dropzone also stops looking like a drop target, so it does not offer a
gesture it will refuse:

- The remove, replace and retry buttons are not rendered.
- The drop area stays focusable and reachable with Tab (it is `aria-disabled`, not `disabled`),
  so `focus()` and a screen reader still land on the field; activating it does nothing.
- The dashed border turns solid.
- With files in multiple mode the drop area is gone, leaving the file list alone. The list
  takes over as the Tab stop and `focus()` target, named by the field's label. A single file
  keeps its preview, which fills that area anyway.
- With no file at all the box shrinks to `--et-dropzone-readonly-min-height` and reads
  the `empty` label ("No files") in place of the prompt.

The built-in texts all come from [`DROPZONE_LABELS`](/components/localization) - the drop `prompt`, the read-only `empty` text, `retry` / `remove` / `replaceFile` for the action buttons, the `uploadFailed` wording, the `entryUploadFailed` text on a failed entry without a server message, the whole `uploadFailedMessage` sentence (called with `{ fileName, serverMessage, uploadFailed }`), the `uploading` live-region announcement, `cropArea` / `cropConfirm` / `cropCancel` for the crop step, and the `dropzoneFiles()` rejection messages `unsupportedFileType`, `fileTooLarge`, `fileTooSmall`, `imageTooSmall` and `tooManyFiles` (each called with the file name, the byte-size ones also with the limit in bytes, `imageTooSmall` with `{ width, height }` of the minimum in pixels). Per instance, the `labels` input overrides any of them, except that the five rejection messages of a `dropzoneFiles()` field error come from the token only, and `uploadErrorMessage` replaces the whole per-entry failure message. The `prompt` is the one that is also replaceable as markup: anything projected into `<et-dropzone>` other than `et-label` / `et-hint` renders in its place.

## Validation

All constraints live in the form schema, next to the rest of your validation:

- **Emptiness and count** are plain value validation - `required()` for "must upload something", `minLength()` / `maxLength()` for the number of files in multiple mode (type the model as `string[]` for that).
- **File constraints** use the `dropzoneFiles()` schema rule: `accept` (native semantics - `.png`, `image/png`, `image/*`, `*/*`; also filters the native picker), `maxFileSize` and `minFileSize` (bytes), `minImageWidth` and `minImageHeight` (pixels, see [minimum image size](#minimum-image-size)).
- **Without a form binding** (`[(value)]`, a custom composite control), set the same constraints as inputs: `<et-dropzone accept="image/*" [maxFileSize]="5 * 1024 * 1024" …>`. A rejected file is never uploaded and comes back through `filesReject`. With no `dropzoneFiles()` rule to turn it into a field error, `et-dropzone` shows the rejection itself below the drop area, worded by the same `DROPZONE_LABELS` messages, until the next selection, removal or `clear()`. This holds for a field bound with `[formField]` but no `dropzoneFiles()` rule too. A headless dropzone reads these from `unhandledRejections()`. When a `dropzoneFiles()` rule is bound too, each constraint it sets overrides the matching input.

```ts
form(model, (s) => {
  required(s.media, { message: 'Please upload a file' });
  maxLength(s.media, 5, { message: 'Upload at most 5 files' });
  dropzoneFiles(s.media, { accept: 'image/*', maxFileSize: 5 * 1024 * 1024 });
});
```

Files violating `dropzoneFiles()` constraints never start an upload. Each violation becomes a regular validation error on the field (`kind: 'dropzoneFiles'`, rendered like any other error below the field) until the next selection, removal or `clear()`. Override the built-in messages via the rule's `message` function, or localize them through `DROPZONE_LABELS`. Rejections are also emitted in one batch via the `filesReject` output (`{ file, reason }[]`, `reason` being `'accept' | 'maxFileSize' | 'minFileSize' | 'maxFiles' | 'imageTooSmall'`); `uploadSucceed` and `uploadFail` fire per entry.

### Minimum image size

`minImageWidth` and `minImageHeight` (inputs, or the same keys in `dropzoneFiles()`) reject a raster image whose
pixel size is below either one with the reason `'imageTooSmall'`, before the crop step and before any upload.
Files that are not raster images (a PDF, an SVG) and images the browser cannot decode skip the check. Reading the
size means decoding the image, so with either set, a selection that holds an image settles asynchronously: its
uploads, crop step and `filesReject` batch follow once all its images are decoded - still one batch per
selection. A newer selection, `clear()` or disabling the dropzone in the meantime drops the pending result.

```html
<et-dropzone [upload]="upload" [minImageWidth]="400" [minImageHeight]="400" accept="image/*" />
```

Dropping several files on a single-mode dropzone is the one count the control itself rejects: the first file is taken, the rest come back as `maxFiles` rejections.

## Multiple files

With `multiple`, entries render as a list below the drop area - image thumbnail (a `data:` URL, so a strict `img-src` without `blob:` still shows it; an image above `maxPreviewFileSize` shows the file icon instead), name, size, a progress bar while uploading and a remove button per entry:

@example dropzone/dropzone-multiple 560px

## Existing media

When the form starts with existing values (edit forms), the dropzone renders them as regular entries using your `resolveExisting` display info, with full remove support. Writing a new value into the control from outside is reconciled the same way:

@example dropzone/dropzone-existing-media 560px

Initializing the control with a value **without** providing `resolveExisting` throws `ET2401` in dev mode.

## File data and server responses

The control value is usually just an id, so the dropzone never re-downloads a file to describe it. Display info (`DropzoneExistingFileInfo`) comes from two places, and every field is optional:

- `resolveExisting(value)` describes a value the control started with.
- `selectFileInfo(response)` describes a file uploaded in this session, from the server's response. A field it sets overrides what the dropzone read from the picked file, so a server thumbnail replaces the local preview.

```ts
upload = createDropzoneUpload<UploadMediaArgs, string>({
  queryCreator: uploadMedia,
  selectValue: (media) => media.uuid,
  selectFileInfo: (media) => ({ previewUrl: media.thumbnailUrl, uploadedAt: media.createdAt }),
  resolveExisting: (uuid) => {
    const media = mediaById()[uuid];

    return {
      name: media?.fileName,
      size: media?.bytes,
      mimeType: media?.mimeType,
      previewUrl: media?.thumbnailUrl,
      uploadedAt: media?.createdAt,
    };
  },
});
```

| Field        | Type                               | Rendered as                                   |
| ------------ | ---------------------------------- | --------------------------------------------- |
| `name`       | `string`                           | the entry name                                |
| `size`       | `number \| null`                   | the size in bytes, formatted (`1.5 KB`)       |
| `mimeType`   | `string \| null`                   | not rendered; read it from `entry.mimeType()` |
| `previewUrl` | `string \| null`                   | the thumbnail                                 |
| `uploadedAt` | `Date \| string \| number \| null` | the date, formatted for `injectLocale()`      |

Each entry also carries the server's raw response as `entry.response()` - `null` until its upload succeeded, and for existing values. A failed upload whose body carries a message (`{ message }`, a list of `{ message }` items, or a `detail` string) shows that message on the entry (the list item, the single-file preview or the [compact row](#compact-row)), and in the `"name": <server message>` sentence below the field. Without one the entry shows the `entryUploadFailed` label (`Upload failed`):

@example dropzone/dropzone-file-data 560px

The single-file preview shows the same data: name, size and upload date, and on a failed upload the server message
or the `entryUploadFailed` label.

## Compact row

`layout="row"` turns a single-file dropzone into one input-height row, for forms where a 160px drop area is too much.
Empty, the row is the drop target and opens the file picker, with the prompt on one line. With a file in it, the row
shows the thumbnail (or the file icon), the name, size and upload date, a thin progress bar while uploading, and the
server message or `entryUploadFailed` label on a failed upload. Its actions are retry (on a failed upload) or replace
(`replaceFile`), and remove. Files can still be dropped onto the row; a new file replaces the current one.

```html
<et-dropzone [formField]="form.contract" [upload]="upload" layout="row">
  <et-label>Signed contract</et-label>
</et-dropzone>
```

@example dropzone/dropzone-compact-row 300px

With `multiple`, `layout="row"` only shrinks the drop area; the files still list below it. The row height is
`--et-dropzone-row-height`.

## Crop

The crop step is an add-on: import `DROPZONE_CROP_IMPORTS` next to `DROPZONE_IMPORTS`, so an app
without it pays nothing for cropping. Then set `crop` and every picked image opens a crop step before it
uploads. Files that are not raster images (an SVG, a PDF) skip it and upload right away. Without the
import, `crop` throws `ET2404` in dev mode.

```ts
imports: [DROPZONE_IMPORTS, DROPZONE_CROP_IMPORTS],

protected crop: DropzoneCropConfig = { aspectRatio: 1, maxWidth: 256, type: 'image/webp', quality: 0.85 };
```

| Option        | Type                | Default                                       | Description                                                               |
| ------------- | ------------------- | --------------------------------------------- | ------------------------------------------------------------------------- |
| `aspectRatio` | `number`            | -                                             | Width divided by height, e.g. `1` or `16 / 9`. Leave out for a free crop. |
| `shape`       | `'rect' \| 'round'` | `'rect'`                                      | Shape of the crop frame and its shade. `DROPZONE_CROP_SHAPES`.            |
| `maxWidth`    | `number`            | -                                             | Scales the cropped image down to at most this wide.                       |
| `maxHeight`   | `number`            | -                                             | Scales the cropped image down to at most this high.                       |
| `type`        | `string`            | the file's type, `image/png` if not encodable | MIME type of the cropped file.                                            |
| `quality`     | `number`            | `0.92`                                        | Encoder quality from 0 to 1 for lossy types.                              |

The crop frame starts as the largest centered rect of the aspect ratio. Drag it to move it, drag a
corner to resize it; the ratio stays locked. Without an `aspectRatio` the crop is free: the frame starts
as the whole image, and a corner drag resizes width and height independently. With the frame focused,
the arrow keys move it and <kbd>Shift</kbd> + arrow keys resize it (free crop: left/right change the
width, up/down the height).

`shape: 'round'` draws the frame and the shade around it as a circle - an ellipse when the frame is not
square, so pair it with `aspectRatio: 1` for a circular avatar. The cropped file is still the rectangle
around the frame, with no transparent corners; round it where you display it (`border-radius: 50%`).

While a crop is pending, `et-dropzone` hides its drop area and shows the crop step in its place; focus
moves to the crop frame once the image is ready, and back to the drop area after **Crop** or **Cancel**. **Crop** renders the frame into a new `File` (same name,
the extension follows `type`) and uploads that. **Cancel** drops the picked image: nothing
uploads, and in single mode the current value stays. Several images picked at once in multiple
mode are cropped one after another.

@example dropzone/dropzone-crop 620px

## Failed uploads & retry

A failed upload renders like a validation error: the message (`"name": <server message>`, falling back to `"name" failed to upload.` via the `uploadFailed` label; the sentence itself is the `uploadFailedMessage` label) appears below the field in the app's error color theme, and the entry gets a retry icon button. Retrying re-executes the query with the file's original request args and clears the message on success:

@example dropzone/dropzone-failing-uploads 420px

::: warning Upload progress needs XHR
Per-file progress requires `reportProgress: true` on the query creator **and** the XHR `HttpClient` backend - browsers do not deliver upload progress events with `provideHttpClient(withFetch())`. Without progress information the dropzone falls back to an indeterminate progress bar.
:::

## Headless usage

All behavior lives in the `etDropzone` directive (`FormValueControl` + drag & drop + upload orchestration); the `et-dropzone` component is template + tokens on top. For a custom UI, apply the directive yourself (grab it with `#zone="etDropzone"` or `viewChild(DropzoneDirective)`) and drive it via `selectFiles(files)`, `removeEntry(id)`, `retryEntry(id)`, `removeAll()` and `clear()` (see [`removeAll()` vs `clear()`](#removeall-vs-clear)), rendering from the `entries()` signal (each entry carries an `id` and its `source`, plus `name`, `size`, `mimeType`, `uploadedAt`, `previewUrl`, `status`, `progress`, `error`, `errorMessage`, `value` and `response` signals) plus `isDragOver`, `anyUploading`, `anyFailed`, `hasValue`, `interactive`, `lastRejections` and `unhandledRejections` (the rejections no `dropzoneFiles()` rule reports as field errors). Drag & drop is handled on the directive's host; the file-picker input is yours to wire - `resolvedAccept()` gives you the `accept` string in effect (the schema's, else the `accept` input) for it. With `crop` set, picked images wait in `pendingCrops()` (`{ id, file }`) until you call `confirmCrop(id, croppedFile)` or `cancelCrop(id)`. The `etDropzoneCrop` directive holds the crop state for one file (`file` and `config` inputs; `imageSrc()`, `rect()` in image pixels, `ready()`, `shape()`, and `export()` to render the crop into a `File`; its host carries `data-shape`); put `etDropzoneCropRect` on the frame and `etDropzoneCropHandle="nw|ne|sw|se"` on its corners, and position them with the left, top, right and bottom crop percentages the directive sets as custom properties on its host. Outputs: `filesReject`, `uploadSucceed` / `uploadFail` per entry, and - when the upload config has a `delete` option - `deleteSucceed` / `deleteFail` per removed entry (see [Deleting on remove](#deleting-on-remove)).

To build an entry outside the directive - an upload history, a paste target - create a handle from the
upload config and turn it into an entry with `createFileDropzoneEntry`. The handle uploads on
`execute()`, and `disposeDropzoneEntry(entry)` releases it again:

```ts
const handle = this.upload.createUploadHandle({ file, injector: this.injector });
const entry = createFileDropzoneEntry({ file, handle });

handle.execute();
```

## Accessibility

- The drop target is a native `<button>` - click and <kbd>Enter</kbd>/<kbd>Space</kbd> open the file picker; the actual `input[type=file]` is visually hidden and `aria-hidden`.
- Label/hint/error wiring comes from the shared form-field chrome: the trigger carries `aria-labelledby` (from `et-label`), `aria-describedby` (hint/error region) and `aria-invalid`.
- A polite live region announces upload activity ("Uploading 2 files"); rejected files surface as regular validation errors, upload failures render in a `role="alert"` region below the field.
- Remove, replace and retry buttons are regular [icon buttons](/components/button) carrying per-entry `aria-label`s including the file name; previews and thumbnails are `aria-hidden`/empty-`alt`.
- Removing a file from the keyboard moves focus to the next file's remove button, or to the drop area once the list is empty. Retrying moves it to the remove button of the same file.
- In single mode with a preview or a compact row shown, the (visually replaced) trigger is removed from the tab order in favor of the replace/remove actions.
- The crop frame is a focusable `role="group"` named by the `cropArea` label, which also tells how the arrow keys work. It takes focus when the crop step opens; the drop area, hidden meanwhile, gets it back when the step closes.
- Entry enter/leave animations (scale/fade plus a FLIP shift of the remaining list items on delete) are disabled under `prefers-reduced-motion`.

## Theming

Colors come from the app-registered [surface and color theme systems](/components/forms#theming) - the drag-over highlight and error states use the active color theme (`--et-tone-*`; the error state is scoped to the app's `type: 'error'` theme automatically). Public tokens:

| Token                               | Default               | Purpose                                                         |
| ----------------------------------- | --------------------- | --------------------------------------------------------------- |
| `--et-dropzone-min-height`          | `160px`               | Drop area height                                                |
| `--et-dropzone-readonly-min-height` | `96px`                | Height of an empty read-only box                                |
| `--et-dropzone-row-height`          | `56px`                | Height of the compact row layout                                |
| `--et-dropzone-border-radius`       | `12px`                | Drop area corner radius                                         |
| `--et-dropzone-border-width`        | `2px`                 | Dashed border width                                             |
| `--et-dropzone-border-color`        | `--et-surface-border` | Border color at rest; hover, drag-over and error keep their own |
| `--et-dropzone-gap`                 | `10px`                | Vertical gap between building blocks                            |
| `--et-dropzone-thumbnail-size`      | `48px`                | List thumbnail size (multiple mode)                             |
| `--et-dropzone-transition-duration` | `150ms`               | Hover/drag-over transition                                      |
| `--et-dropzone-disabled-opacity`    | `0.5`                 | Disabled dimming                                                |
| `--et-dropzone-label-font-size`     | `13px`                | Projected `et-label` font size                                  |
| `--et-dropzone-support-duration`    | `180ms`               | Hint/error region animation                                     |
| `--et-dropzone-error-font-size`     | `12px`                | Error text font size                                            |
| `--et-dropzone-warning-font-size`   | `12px`                | Warning text font size                                          |
| `--et-dropzone-hint-font-size`      | `12px`                | Hint text font size                                             |
| `--et-dropzone-crop-max-height`     | `320px`               | Largest image height in the crop step                           |
| `--et-dropzone-crop-handle-size`    | `14px`                | Crop frame corner handle size                                   |

## Error codes

The dropzone owns the `ET2400`–`ET2499` range - see [error codes](/components/error-codes#dropzone-et24xx).
