import { createQueryErrorResponse } from '@ethlete/query';
import { catchError, defer, forkJoin, of, Subscription, tap } from 'rxjs';
import {
  afterNextRender,
  booleanAttribute,
  computed,
  DestroyRef,
  Directive,
  effect,
  EffectRef,
  EnvironmentInjector,
  inject,
  Injector,
  input,
  model,
  output,
  Signal,
  signal,
  untracked,
} from '@angular/core';
import { outputFromObservable } from '@angular/core/rxjs-interop';
import { FORM_FIELD, FormValueControl, ValidationError } from '@angular/forms/signals';
import { injectHostElement, randomId, RuntimeError } from '@ethlete/core';
import { FORM_FIELD_CONTROL_TYPES, FORM_FIELD_TOKEN, FormFieldControl } from '../../form-field/headless';
import { FieldStateControlDirective } from '../../form-field/headless/field-state-control.directive';
import {
  createExistingDropzoneEntry,
  createFileDropzoneEntry,
  DEFAULT_DROPZONE_MAX_PREVIEW_FILE_SIZE,
  disposeDropzoneEntry,
  DROPZONE_ENTRY_STATUSES,
  DropzoneEntry,
  isFileAccepted,
} from './dropzone-entry';
import { DROPZONE_ERROR_CODES } from './dropzone-errors';
import { DropzoneCropConfig, isDropzoneCroppableFile } from './internals/dropzone-crop-math';
import { readDropzoneImageSize } from './internals/dropzone-image-size';
import { AnyDropzoneUploadConfig, DropzoneUploadError } from './dropzone-upload';
import {
  DROPZONE_FILE_CONSTRAINTS,
  DROPZONE_FILE_REJECTION_REASONS,
  DropzoneFileRejection,
} from './dropzone-validation';
import { optionalNumberAttribute } from '../../../internals/number-attributes';
import { controlTouches } from '../../../internals/touch-output';
import { injectDropzoneLabels } from '../dropzone-labels';

const isValueInControl = <TValue>(entry: DropzoneEntry<TValue>) => {
  const status = entry.status();

  return status === DROPZONE_ENTRY_STATUSES.SUCCESS || status === DROPZONE_ENTRY_STATUSES.EXISTING;
};

/** An image file waiting in the crop step. It becomes an entry once the crop is confirmed. */
export type DropzonePendingCrop = { id: string; file: File };

const valuesEqual = (a: unknown, b: unknown) => {
  if (a === b) {
    return true;
  }

  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => item === b[index]);
  }

  return false;
};

/**
 * Headless file dropzone form control: the selected files as `value`, drag state and validation,
 * without styling.
 */
@Directive({
  selector: '[etDropzone]',
  exportAs: 'etDropzone',
  host: {
    '[attr.data-drag-over]': 'isDragOver() || null',
    '[attr.data-disabled]': 'disabled() || null',
    '[attr.data-readonly]': 'readonly() || null',
    '(dragenter)': 'handleDragEnter($event)',
    '(dragover)': 'handleDragOver($event)',
    '(dragleave)': 'handleDragLeave()',
    '(drop)': 'handleDrop($event)',
  },
})
export class DropzoneDirective<TValue = unknown>
  extends FieldStateControlDirective
  implements FormValueControl<TValue | TValue[] | null>, FormFieldControl
{
  private formField = inject(FORM_FIELD_TOKEN, { optional: true });
  private signalFormField = inject(FORM_FIELD, { optional: true });
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);
  private environmentInjector = inject(EnvironmentInjector);
  private hostElement = injectHostElement();
  private dropzoneLabels = injectDropzoneLabels();

  public value = model<TValue | TValue[] | null>(null);
  public touched = model(false);
  public disabled = input(false, { transform: booleanAttribute });
  /** View-only: the entries stay visible and the control stays focusable, nothing can be changed. */
  public readonly = input(false, { transform: booleanAttribute });
  public invalid = input(false, { transform: booleanAttribute });
  public errors = input<readonly ValidationError.WithOptionalFieldTree[]>([]);
  public required = input(false, { transform: booleanAttribute });
  public name = input('');

  /** The upload workflow configuration. Create it via `createDropzoneUpload()`. */
  public upload = input<AnyDropzoneUploadConfig<TValue>>();

  /** Images larger than this many bytes get no preview, so a large photo is not held in memory as a data URL. */
  public maxPreviewFileSize = input(DEFAULT_DROPZONE_MAX_PREVIEW_FILE_SIZE);

  /**
   * Accepted file types with the native `accept` semantics (`.png`, `image/png`, `image/*`), for a
   * dropzone without a `dropzoneFiles()` rule. A bound field's rule overrides it.
   */
  public accept = input('');

  /** Maximum size of a single file in bytes. A bound field's `dropzoneFiles()` rule overrides it. */
  public maxFileSize = input(undefined, { transform: optionalNumberAttribute });

  /** Minimum size of a single file in bytes. A bound field's `dropzoneFiles()` rule overrides it. */
  public minFileSize = input(undefined, { transform: optionalNumberAttribute });

  /**
   * Minimum width of a picked raster image in pixels; smaller images are rejected as `imageTooSmall` before the crop
   * step and the upload. A bound field's `dropzoneFiles()` rule overrides it.
   */
  public minImageWidth = input(undefined, { transform: optionalNumberAttribute });

  /** Minimum height of a picked raster image in pixels, like {@link minImageWidth}. */
  public minImageHeight = input(undefined, { transform: optionalNumberAttribute });

  /** Whether multiple files can be uploaded. The control value becomes an array. */
  public multiple = input(false, { transform: booleanAttribute });

  /** Sends picked images through a crop step before they upload. Other files upload right away. */
  public crop = input<DropzoneCropConfig | null>(null);
  public touch = outputFromObservable(controlTouches(this.touched));

  /** Emits all files of a selection that were rejected, with the reason per file. */
  public filesReject = output<DropzoneFileRejection[]>();

  /** Emits when the upload of an entry succeeded (after the control value was updated). */
  public uploadSucceed = output<DropzoneEntry<TValue>>();

  public uploadFail = output<DropzoneEntry<TValue>>();

  /**
   * Emits when the delete request for a removed entry's persisted value succeeded. Only fires for
   * entries removed while the upload config has a `delete` option and the entry was already
   * persisted (a successful upload or an existing value).
   */
  public deleteSucceed = output<TValue>();

  /** Emits when that delete request failed. The entry is already gone from `entries()` by then. */
  public deleteFail = output<{ value: TValue; error: DropzoneUploadError }>();

  private uploadSource = signal<Signal<AnyDropzoneUploadConfig<TValue>> | null>(null);
  // ET2400 (thrown after the first render) reports a missing config, so the reads past it may assume one
  private uploadConfig = computed(() => (this.uploadSource()?.() ?? this.upload()) as AnyDropzoneUploadConfig<TValue>);
  private internalEntries = signal<DropzoneEntry<TValue>[]>([]);
  private internalPendingCrops = signal<DropzonePendingCrop[]>([]);
  private internalLastRejections = signal<DropzoneFileRejection[]>([]);
  private dragDepth = signal(0);
  private entryWatchers = new Map<string, EffectRef>();
  private lastSyncedValue: TValue | TValue[] | null = null;
  private hasSyncedValue = false;
  private imageMeasurement: Subscription | null = null;

  /** Whether files can still be added, replaced or removed. */
  public interactive = computed(() => !this.disabled() && !this.readonly());

  /** All entries currently managed by the dropzone, including uploading and failed ones. */
  public entries = this.internalEntries.asReadonly();

  /** Images waiting for {@link confirmCrop} or {@link cancelCrop}, in pick order. */
  public pendingCrops = this.internalPendingCrops.asReadonly();

  /** The rejections of the most recent file selection. Reset by the next selection, removal or clear. */
  public lastRejections = this.internalLastRejections.asReadonly();

  private fileValidation = computed(() => {
    const state = this.signalFormField?.state();

    return state?.metadata(DROPZONE_FILE_CONSTRAINTS) ?? null;
  });

  /** The rejections no bound `dropzoneFiles()` rule turns into field errors - the dropzone reports these itself. */
  public unhandledRejections = computed(() => (this.fileValidation() ? [] : this.lastRejections()));

  /** @internal */
  public fileConstraints = computed(() => {
    const schema = this.fileValidation()?.constraints();

    return {
      accept: schema?.accept ?? this.accept(),
      maxFileSize: schema?.maxFileSize ?? this.maxFileSize(),
      minFileSize: schema?.minFileSize ?? this.minFileSize(),
      minImageWidth: schema?.minImageWidth ?? this.minImageWidth(),
      minImageHeight: schema?.minImageHeight ?? this.minImageHeight(),
    };
  });

  /**
   * The `accept` in effect: the bound field's `dropzoneFiles()` rule, else the `accept` input. Empty
   * accepts everything.
   */
  public resolvedAccept = computed(() => this.fileConstraints().accept);

  public isDragOver = computed(() => this.dragDepth() > 0);

  public anyUploading = computed(() =>
    this.entries().some((entry) => entry.status() === DROPZONE_ENTRY_STATUSES.UPLOADING),
  );
  public anyFailed = computed(() => this.entries().some((entry) => entry.status() === DROPZONE_ENTRY_STATUSES.ERROR));
  public hasValue = computed(() => this.entries().some(isValueInControl));

  public shouldDisplayError = computed(() => this.touched() && this.invalid());

  public describedBy = signal<string | null>(null);
  public controlType = signal(FORM_FIELD_CONTROL_TYPES.DROPZONE);

  /** @internal */
  public focusTarget = signal<HTMLElement | null>(null);

  constructor() {
    super();

    this.formField?.registerControl(this);
    this.destroyRef.onDestroy(() => {
      this.imageMeasurement?.unsubscribe();
      this.formField?.unregisterControl(this);

      for (const entry of this.internalEntries()) {
        this.disposeEntry(entry);
      }
    });

    effect(() => {
      const channel = this.fileValidation();
      const labels = this.dropzoneLabels();

      untracked(() => channel?.labels.set(labels));
    });

    effect(() => {
      const channel = this.fileValidation();
      const constraints = this.fileConstraints();

      untracked(() => channel?.effectiveConstraints.set(constraints));
    });

    effect(() => {
      const incoming = this.value();

      untracked(() => this.reconcileValue(incoming));
    });

    if (ngDevMode) {
      afterNextRender(() => {
        const config = this.uploadConfig();

        if (typeof config?.createUploadHandle !== 'function' || typeof config?.selectValue !== 'function') {
          throw new RuntimeError(
            DROPZONE_ERROR_CODES.INVALID_UPLOAD_CONFIG,
            '[DropzoneDirective] The "upload" input must be a config created via createDropzoneUpload({ queryCreator, selectValue, ... }) ' +
              'or createV2DropzoneUpload({ queryCreator, selectValue, ... }).',
            { element: this.hostElement },
          );
        }
      });
    }
  }

  /** @internal Lets a wrapper component that declares `upload` itself supply the config. */
  public bindUploadSource(source: Signal<AnyDropzoneUploadConfig<TValue>>) {
    this.uploadSource.set(source);
  }

  /**
   * Validates the given files and uploads all accepted ones. With a minimum image size, the images are decoded first,
   * so the rejections and uploads of that selection follow asynchronously.
   */
  public selectFiles(files: FileList | readonly File[]) {
    if (!this.interactive()) {
      return;
    }

    const list = Array.from(files);

    if (!list.length) {
      return;
    }

    this.touched.set(true);

    const rejections: DropzoneFileRejection[] = [];
    const accepted: File[] = [];
    const { accept, maxFileSize, minFileSize, minImageWidth, minImageHeight } = this.fileConstraints();
    const multiple = this.multiple();

    this.imageMeasurement?.unsubscribe();
    this.imageMeasurement = null;

    const candidates = multiple ? list : list.slice(0, 1);

    for (const file of list.slice(candidates.length)) {
      rejections.push({ file, reason: DROPZONE_FILE_REJECTION_REASONS.MAX_FILES });
    }

    for (const file of candidates) {
      if (accept && !isFileAccepted(file, accept)) {
        rejections.push({ file, reason: DROPZONE_FILE_REJECTION_REASONS.ACCEPT });
      } else if (maxFileSize !== undefined && file.size > maxFileSize) {
        rejections.push({ file, reason: DROPZONE_FILE_REJECTION_REASONS.MAX_FILE_SIZE });
      } else if (minFileSize !== undefined && file.size < minFileSize) {
        rejections.push({ file, reason: DROPZONE_FILE_REJECTION_REASONS.MIN_FILE_SIZE });
      } else {
        accepted.push(file);
      }
    }

    const toMeasure =
      minImageWidth !== undefined || minImageHeight !== undefined ? accepted.filter(isDropzoneCroppableFile) : [];

    if (!toMeasure.length) {
      this.finishSelection(accepted, rejections);

      return;
    }

    this.imageMeasurement = forkJoin(toMeasure.map(readDropzoneImageSize))
      .pipe(
        tap((sizes) => {
          if (!this.interactive()) {
            return;
          }

          const tooSmall = toMeasure.filter((_file, index) => {
            const size = sizes[index];

            return (
              !!size &&
              ((minImageWidth !== undefined && size.width < minImageWidth) ||
                (minImageHeight !== undefined && size.height < minImageHeight))
            );
          });

          this.finishSelection(
            accepted.filter((file) => !tooSmall.includes(file)),
            [
              ...rejections,
              ...tooSmall.map((file) => ({ file, reason: DROPZONE_FILE_REJECTION_REASONS.IMAGE_TOO_SMALL })),
            ],
          );
        }),
      )
      .subscribe();
  }

  /** Replaces a pending crop with the cropped file, which then uploads like a picked one. */
  public confirmCrop(id: string, file: File) {
    if (!this.interactive() || !this.internalPendingCrops().some((item) => item.id === id)) {
      return;
    }

    this.internalPendingCrops.update((list) => list.filter((item) => item.id !== id));
    this.addFiles([file]);
  }

  /** Drops a pending crop. Nothing uploads, and the current value stays. */
  public cancelCrop(id: string) {
    this.internalPendingCrops.update((list) => list.filter((item) => item.id !== id));
  }

  /** Removes an entry. Cancels its upload if it is still in flight. */
  public removeEntry(id: string) {
    if (!this.interactive()) {
      return;
    }

    const entry = this.internalEntries().find((item) => item.id === id);

    if (!entry) {
      return;
    }

    const wasInControl = isValueInControl(entry);
    const deletableValue = this.deletableValueOf(entry);

    this.internalEntries.update((entries) => entries.filter((item) => item !== entry));
    this.setRejections([]);
    this.disposeEntry(entry);
    this.touched.set(true);

    if (wasInControl) {
      this.syncValue();

      if (deletableValue !== null) {
        this.executeDelete(deletableValue);
      }
    }
  }

  /** Retries the upload of a failed entry with its original request args. */
  public retryEntry(id: string) {
    if (!this.interactive()) {
      return;
    }

    const entry = this.internalEntries().find((item) => item.id === id);

    if (!entry || entry.status() !== DROPZONE_ENTRY_STATUSES.ERROR || !entry.handle) {
      return;
    }

    entry.handle.execute();
  }

  /**
   * Removes every entry the way {@link removeEntry} does, including the upload config's `delete`
   * request for each persisted value. Use {@link clear} for a local reset that leaves the server alone.
   */
  public removeAll() {
    const entries = this.internalEntries();

    if (!this.interactive() || !entries.length) {
      return;
    }

    const deletableValues = entries
      .map((entry) => this.deletableValueOf(entry))
      .filter((value): value is TValue => value !== null);

    for (const entry of entries) {
      this.disposeEntry(entry);
    }

    this.internalEntries.set([]);
    this.setRejections([]);
    this.touched.set(true);
    this.syncValue();

    for (const value of deletableValues) {
      this.executeDelete(value);
    }
  }

  /** Removes all entries and resets the control value locally. Never sends a `delete` request - see {@link removeAll}. */
  public clear() {
    if (!this.interactive()) {
      return;
    }

    this.imageMeasurement?.unsubscribe();
    this.imageMeasurement = null;
    this.internalPendingCrops.set([]);

    if (!this.internalEntries().length) {
      return;
    }

    for (const entry of this.internalEntries()) {
      this.disposeEntry(entry);
    }

    this.internalEntries.set([]);
    this.setRejections([]);
    this.syncValue();
  }

  public activate() {
    this.focus();
  }

  public focus(options?: FocusOptions) {
    if (this.disabled()) {
      return;
    }

    this.focusTarget()?.focus(options);
  }

  protected handleDragEnter(event: DragEvent) {
    if (!this.interactive() || !event.dataTransfer?.types.includes('Files')) {
      return;
    }

    event.preventDefault();
    this.dragDepth.update((depth) => depth + 1);
  }

  protected handleDragOver(event: DragEvent) {
    if (!event.dataTransfer?.types.includes('Files')) {
      return;
    }

    // a file dropped on a page that did not cancel the drag makes the browser navigate to it
    event.preventDefault();

    if (!this.interactive()) {
      event.dataTransfer.dropEffect = 'none';
    }
  }

  protected handleDragLeave() {
    this.dragDepth.update((depth) => Math.max(0, depth - 1));
  }

  protected handleDrop(event: DragEvent) {
    if (event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
    }

    this.dragDepth.set(0);

    if (!this.interactive()) {
      return;
    }

    const files = event.dataTransfer?.files;

    if (files?.length) {
      this.selectFiles(files);
    }
  }

  private finishSelection(accepted: File[], rejections: DropzoneFileRejection[]) {
    const multiple = this.multiple();

    this.setRejections(rejections);

    if (rejections.length) {
      this.filesReject.emit(rejections);
    }

    const crop = this.crop();
    const toCrop = crop ? accepted.filter(isDropzoneCroppableFile) : [];
    const direct = accepted.filter((file) => !toCrop.includes(file));

    if (toCrop.length || (!multiple && direct.length)) {
      const pending = toCrop.map((file) => ({ id: randomId(), file }));

      this.internalPendingCrops.update((list) => (multiple ? [...list, ...pending] : pending));
    }

    this.addFiles(direct);
  }

  private addFiles(files: File[]) {
    if (!files.length) {
      return;
    }

    const multiple = this.multiple();
    const newEntries = files.map((file) => this.createFileEntry(file));

    if (multiple) {
      this.internalEntries.update((entries) => [...entries, ...newEntries]);
    } else {
      const replaced = this.internalEntries();
      // read before disposing - `disposeEntry` tears the upload handle down, resetting entry.value()
      const deletableValues = replaced.map((entry) => this.deletableValueOf(entry));

      for (const entry of replaced) {
        this.disposeEntry(entry);
      }

      this.internalEntries.set(newEntries);
      this.syncValue();

      for (const value of deletableValues) {
        if (value !== null) {
          this.executeDelete(value);
        }
      }
    }
  }

  private setRejections(rejections: DropzoneFileRejection[]) {
    this.internalLastRejections.set(rejections);
    this.fileValidation()?.rejections.set(rejections);
  }

  private createFileEntry(file: File): DropzoneEntry<TValue> {
    const config = this.uploadConfig();
    const handle = config.createUploadHandle({ file, injector: this.injector });
    const entry = createFileDropzoneEntry({ file, handle, maxPreviewFileSize: this.maxPreviewFileSize() });

    let previousStatus: string | null = null;

    const watcher = effect(
      () => {
        const status = entry.status();

        if (status === previousStatus) {
          return;
        }

        previousStatus = status;

        untracked(() => {
          if (status === DROPZONE_ENTRY_STATUSES.SUCCESS) {
            this.syncValue();
            this.uploadSucceed.emit(entry);
          } else if (status === DROPZONE_ENTRY_STATUSES.ERROR) {
            this.uploadFail.emit(entry);
          }
        });
      },
      { injector: this.injector },
    );

    this.entryWatchers.set(entry.id, watcher);

    handle.execute();

    return entry;
  }

  private disposeEntry(entry: DropzoneEntry<TValue>) {
    this.entryWatchers.get(entry.id)?.destroy();
    this.entryWatchers.delete(entry.id);
    disposeDropzoneEntry(entry);
  }

  private deletableValueOf(entry: DropzoneEntry<TValue>) {
    if (!isValueInControl(entry)) {
      return null;
    }

    const mayDelete =
      entry.status() !== DROPZONE_ENTRY_STATUSES.EXISTING || (this.uploadConfig().deleteIncludesExisting ?? false);

    return mayDelete ? entry.value() : null;
  }

  private executeDelete(value: TValue) {
    const execute = this.uploadConfig().executeDelete;

    if (!execute) {
      return;
    }

    defer(() => execute({ value, injector: this.environmentInjector }))
      .pipe(
        catchError((error: unknown) => of(createQueryErrorResponse(error))),
        tap((error) => {
          if (this.destroyRef.destroyed) {
            return;
          }

          if (error) {
            this.deleteFail.emit({ value, error });
          } else {
            this.deleteSucceed.emit(value);
          }
        }),
      )
      .subscribe();
  }

  private syncValue() {
    const values = this.internalEntries()
      .filter(isValueInControl)
      .map((entry) => entry.value() as TValue);

    const next = this.multiple() ? values : (values[0] ?? null);

    this.lastSyncedValue = next;
    this.hasSyncedValue = true;
    this.value.set(next);
  }

  private reconcileValue(incoming: TValue | TValue[] | null) {
    if (this.hasSyncedValue && valuesEqual(incoming, this.lastSyncedValue)) {
      return;
    }

    this.lastSyncedValue = incoming;
    this.hasSyncedValue = true;

    let values: TValue[];

    if (incoming === null || incoming === undefined) {
      values = [];
    } else if (Array.isArray(incoming)) {
      if (ngDevMode && !this.multiple()) {
        throw new RuntimeError(
          DROPZONE_ERROR_CODES.VALUE_MODE_MISMATCH,
          '[DropzoneDirective] The form control value is an array but the dropzone is in single mode. ' +
            'Set the "multiple" input to true or write a single value.',
          { element: this.hostElement },
        );
      }

      values = this.multiple() ? incoming : incoming.slice(0, 1);
    } else {
      if (ngDevMode && this.multiple()) {
        throw new RuntimeError(
          DROPZONE_ERROR_CODES.VALUE_MODE_MISMATCH,
          '[DropzoneDirective] The form control value is not an array but the dropzone is in multiple mode. ' +
            'Write an array of values or remove the "multiple" input.',
          { element: this.hostElement },
        );
      }

      values = [incoming];
    }

    const currentEntries = this.internalEntries();
    const usedEntries = new Set<DropzoneEntry<TValue>>();
    const valueEntries: DropzoneEntry<TValue>[] = [];

    for (const value of values) {
      const match = currentEntries.find(
        (entry) => !usedEntries.has(entry) && isValueInControl(entry) && entry.value() === value,
      );

      if (match) {
        usedEntries.add(match);
        valueEntries.push(match);
        continue;
      }

      if (ngDevMode && !this.uploadConfig().resolveExisting) {
        throw new RuntimeError(
          DROPZONE_ERROR_CODES.MISSING_EXISTING_RESOLVER,
          '[DropzoneDirective] The form control was initialized with a value but the upload config has no "resolveExisting" function. ' +
            'Add one to createDropzoneUpload() so existing values can be displayed.',
          { element: this.hostElement },
        );
      }

      valueEntries.push(createExistingDropzoneEntry({ value, upload: this.uploadConfig }));
    }

    const pendingEntries = currentEntries.filter((entry) => !usedEntries.has(entry) && !isValueInControl(entry));
    const droppedEntries = currentEntries.filter((entry) => !usedEntries.has(entry) && isValueInControl(entry));

    for (const entry of droppedEntries) {
      this.disposeEntry(entry);
    }

    const nextEntries = [...valueEntries, ...pendingEntries];
    const changed =
      nextEntries.length !== currentEntries.length ||
      nextEntries.some((entry, index) => entry !== currentEntries[index]);

    if (changed) {
      this.internalEntries.set(nextEntries);
    }
  }
}
