import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { outputFromObservable, outputToObservable } from '@angular/core/rxjs-interop';
import {
  createCanAnimateSignal,
  createFlipAnimationGroup,
  injectHostElement,
  injectPrefersReducedMotion,
  injectRenderer,
  injectStyleManager,
  ProvideColorDirective,
  mountVisuallyHidden,
  RuntimeError,
} from '@ethlete/core';
import { IconButtonComponent } from '../../button/icon-button.component';
import { FocusRingDirective } from '../../focus-ring/focus-ring.directive';
import {
  FILE_ICON,
  IconDirective,
  provideIcons,
  ROTATE_RIGHT_ICON,
  TIMES_ICON,
  UPLOAD_ICON,
} from '../../icon/headless';
import { ProgressBarComponent } from '../../loader/progress-bar/progress-bar.component';
import { FormSupportComponent } from '../form-field/partials/form-support.component';
import {
  ACCESSIBLE_NAME_INPUTS,
  FormFieldDirective,
  injectFormSupport,
  provideFormSupport,
} from '../form-field/headless';
import { DROPZONE_CROP_STEP_TOKEN } from './dropzone-crop-step.token';
import { DropzoneItemComponent } from './dropzone-item.component';
import { DropzonePreviewStylesComponent } from './dropzone-preview-styles.component';
import { DropzoneReadonlyStylesComponent } from './dropzone-readonly-styles.component';
import { DropzoneRowStylesComponent } from './dropzone-row-styles.component';
import { injectUploadedAtFormatter } from './dropzone-uploaded-at';
import { DropzoneEntry, DROPZONE_ENTRY_STATUSES, formatFileSize } from './headless/dropzone-entry';
import { DropzoneDirective } from './headless/dropzone.directive';
import { DROPZONE_ERROR_CODES } from './headless/dropzone-errors';
import { AnyDropzoneUploadConfig } from './headless/dropzone-upload';
import { rejectionMessage } from './headless/dropzone-validation';
import { DropzoneLabels, injectDropzoneLabels } from './dropzone-labels';
import { FIELD_STATE_INPUTS } from '../form-field/headless/field-state-control.directive';

export const DROPZONE_LAYOUTS = {
  AREA: 'area',
  ROW: 'row',
} as const;

export type DropzoneLayout = (typeof DROPZONE_LAYOUTS)[keyof typeof DROPZONE_LAYOUTS];

/**
 * Accepts files by drop or file picker, validates them and handles uploads. Project `et-label` and
 * `et-hint` directly into `<et-dropzone>`.
 */
@Component({
  selector: 'et-dropzone',
  templateUrl: './dropzone.component.html',
  styleUrl: './dropzone.component.css',
  encapsulation: ViewEncapsulation.None,
  imports: [
    NgComponentOutlet,
    DropzoneItemComponent,
    FocusRingDirective,
    FormSupportComponent,
    IconButtonComponent,
    IconDirective,
    ProgressBarComponent,
    ProvideColorDirective,
  ],
  providers: [provideFormSupport(), provideIcons(UPLOAD_ICON, FILE_ICON, ROTATE_RIGHT_ICON, TIMES_ICON)],
  hostDirectives: [
    FormFieldDirective,
    {
      directive: DropzoneDirective,
      inputs: [
        'value',
        'touched',
        'disabled',
        'readonly',
        'invalid',
        'errors',
        'required',
        'name',
        'multiple',
        'maxPreviewFileSize',
        'accept',
        'maxFileSize',
        'minFileSize',
        'minImageWidth',
        'minImageHeight',
        'crop',
        ...ACCESSIBLE_NAME_INPUTS,
        ...FIELD_STATE_INPUTS,
      ],
      outputs: ['valueChange', 'touchedChange', 'touch', 'filesReject'],
    },
    { directive: ProvideColorDirective, inputs: ['etProvideColor:color'] },
  ],
  host: {
    class: 'et-dropzone',
    '[style.display]': 'dropzoneDir.hidden() ? "none" : null',
    '[attr.data-error]': 'support.displaysError() || null',
    '[attr.data-warning]': 'support.displaysWarning() || null',
    '[attr.data-multiple]': 'dropzoneDir.multiple() || null',
    '[attr.data-layout]': 'layout()',
    '[attr.data-can-animate]': 'canAnimate.state() || null',
  },
})
export class DropzoneComponent<TValue = unknown> {
  public dropzoneLabels = injectDropzoneLabels();

  protected dropzoneDir = inject<DropzoneDirective<TValue>>(DropzoneDirective);
  public support = injectFormSupport();
  private injector = inject(Injector);
  private renderer = injectRenderer();
  private prefersReducedMotion = injectPrefersReducedMotion();
  private formatUploadedAt = injectUploadedAtFormatter();
  private hostElement = injectHostElement();
  protected cropStep = inject(DROPZONE_CROP_STEP_TOKEN, { optional: true, self: true });

  /**
   * The upload workflow configuration. Create it via `createDropzoneUpload()`. Its value type is the
   * type the upload and delete outputs emit.
   */
  public upload = input.required<AnyDropzoneUploadConfig<TValue>>();

  /**
   * `'area'` is the large drop area with a single file previewed inside it. `'row'` shrinks the drop area to
   * one input-height row that shows a single file's thumbnail, data, status and actions in place.
   */
  public layout = input<DropzoneLayout>(DROPZONE_LAYOUTS.AREA);

  /** Per-instance overrides of the dropzone labels, merged over `provideDropzoneLabels()`. */
  public labels = input<Partial<DropzoneLabels> | null>(null);

  /** Overrides the built-in per-entry upload failure message (e.g. for i18n). */
  public uploadErrorMessage = input<((entry: DropzoneEntry) => string) | null>(null);

  /** Emits when the upload of an entry succeeded (after the control value was updated). */
  public uploadSucceed = outputFromObservable(outputToObservable(this.dropzoneDir.uploadSucceed));

  public uploadFail = outputFromObservable(outputToObservable(this.dropzoneDir.uploadFail));

  /** Emits when the delete request for a removed entry's persisted value succeeded. */
  public deleteSucceed = outputFromObservable(outputToObservable(this.dropzoneDir.deleteSucceed));

  /** Emits when that delete request failed. The entry is already gone by then. */
  public deleteFail = outputFromObservable(outputToObservable(this.dropzoneDir.deleteFail));

  private fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');
  private browseButton = viewChild<ElementRef<HTMLButtonElement>>('browseButton');
  private fileList = viewChild<ElementRef<HTMLUListElement>>('fileList');
  private entryElements = viewChildren<unknown, ElementRef<HTMLElement>>('entryEl', { read: ElementRef });

  private items = viewChildren(DropzoneItemComponent);
  private previewRemoveButton = viewChild<unknown, ElementRef<HTMLButtonElement>>('previewRemoveButton', {
    read: ElementRef,
  });

  public resolvedLabels = computed<DropzoneLabels>(() => ({ ...this.dropzoneLabels(), ...this.labels() }));

  private removingEntryIds = new Set<string>();
  private filePickerOpen = false;
  public canAnimate = createCanAnimateSignal();

  protected singleEntry = computed(() =>
    this.dropzoneDir.multiple() ? null : (this.dropzoneDir.entries()[0] ?? null),
  );

  protected singleEntryUploadedAt = computed(() => this.formatUploadedAt(this.singleEntry()?.uploadedAt() ?? null));

  public pendingCrop = computed(() => this.dropzoneDir.pendingCrops()[0] ?? null);

  protected cropOpen = computed(() => !!this.cropStep && !!this.pendingCrop());

  protected readonlyList = computed(
    () => this.dropzoneDir.readonly() && this.dropzoneDir.multiple() && this.dropzoneDir.entries().length > 0,
  );

  protected liveStatusMessage = computed(() => {
    const entries = this.dropzoneDir.entries();
    const uploading = entries.filter((entry) => entry.status() === DROPZONE_ENTRY_STATUSES.UPLOADING).length;

    return uploading > 0 ? this.resolvedLabels().uploading(uploading) : '';
  });

  protected internalErrorMessages = computed(() => {
    const messages: string[] = [];

    for (const entry of this.dropzoneDir.entries()) {
      if (entry.status() === DROPZONE_ENTRY_STATUSES.ERROR) {
        messages.push(this.uploadErrorMessage()?.(entry) ?? this.defaultUploadErrorMessage(entry));
      }
    }

    const labels = this.resolvedLabels();
    const constraints = this.dropzoneDir.fileConstraints();

    for (const rejection of this.dropzoneDir.unhandledRejections()) {
      messages.push(rejectionMessage(rejection, { constraints, labels }));
    }

    return messages;
  });

  protected readonly FORMAT_FILE_SIZE = formatFileSize;

  constructor() {
    mountVisuallyHidden();

    this.dropzoneDir.bindUploadSource(this.upload);

    if (ngDevMode) {
      effect(() => {
        if (this.dropzoneDir.crop() && !this.cropStep) {
          throw new RuntimeError(
            DROPZONE_ERROR_CODES.MISSING_CROP_STEP,
            '[DropzoneComponent] The "crop" input needs the crop step. Add DROPZONE_CROP_IMPORTS to the imports ' +
              'of the component that renders this et-dropzone.',
            { element: this.hostElement },
          );
        }
      });
    }

    const styleManager = injectStyleManager();

    effect(() => {
      if (this.dropzoneDir.readonly()) styleManager.mount(DropzoneReadonlyStylesComponent);
    });

    effect(() => {
      if (this.singleEntry() && this.layout() === DROPZONE_LAYOUTS.AREA)
        styleManager.mount(DropzonePreviewStylesComponent);
    });

    effect(() => {
      if (this.layout() === DROPZONE_LAYOUTS.ROW) styleManager.mount(DropzoneRowStylesComponent);
    });

    let wasCropOpen = false;

    effect(() => {
      if (this.cropOpen()) {
        wasCropOpen = true;

        return;
      }

      if (!wasCropOpen) return;

      wasCropOpen = false;
      afterNextRender(() => this.restoreFocusAfterCrop(), { injector: this.injector });
    });

    effect(() => {
      const target = this.readonlyList() ? this.fileList() : this.browseButton();

      this.dropzoneDir.focusTarget.set(target?.nativeElement ?? null);
    });
  }

  protected openFilePicker() {
    if (!this.dropzoneDir.interactive()) {
      return;
    }

    this.filePickerOpen = true;
    this.fileInput()?.nativeElement.click();
  }

  /**
   * Opening the system file picker blurs the trigger - the control must not be
   * marked as touched (and show validation errors) while the dialog is open.
   */
  protected markTriggerTouched() {
    if (this.filePickerOpen) {
      return;
    }

    this.dropzoneDir.touched.set(true);
  }

  protected resetFilePickerState() {
    this.filePickerOpen = false;
  }

  protected uploadPickedFiles(event: Event) {
    this.filePickerOpen = false;

    const inputElement = event.target as HTMLInputElement;

    if (inputElement.files?.length) {
      this.dropzoneDir.selectFiles(inputElement.files);
    }

    // reset so picking the same file again re-triggers the change event
    inputElement.value = '';
  }

  protected retryEntry(entry: DropzoneEntry) {
    // moved before the retry removes the pressed button, or focus falls back to the body
    const item = this.items().find((candidate) => candidate.entry() === entry);

    if (item) {
      item.focusRemoveButton();
    } else {
      this.previewRemoveButton()?.nativeElement.focus();
    }

    this.dropzoneDir.retryEntry(entry.id);
  }

  protected removeEntryAnimated(entry: DropzoneEntry, entryElement: HTMLElement) {
    if (this.removingEntryIds.has(entry.id)) {
      return;
    }

    const shouldAnimate =
      typeof entryElement.animate === 'function' && this.canAnimate.state() && !this.prefersReducedMotion();

    if (!shouldAnimate) {
      this.removeEntryKeepingFocus(entry, entryElement);

      return;
    }

    this.removingEntryIds.add(entry.id);
    this.renderer.setStyle(entryElement, { pointerEvents: 'none' });

    // animate the real element and remove the entry only afterwards - Angular unloads
    // component styles once their last instance is destroyed, so a detached clone
    // would lose the button/progress-bar styling mid-animation
    const animation = entryElement.animate(
      [
        { opacity: 1, transform: 'scale(1)' },
        { opacity: 0, transform: 'scale(0.9)' },
      ],
      { duration: 180, easing: 'ease-in', fill: 'forwards' },
    );

    animation.finished
      .catch(() => undefined)
      .finally(() => {
        this.removingEntryIds.delete(entry.id);

        if (!this.dropzoneDir.interactive()) {
          animation.cancel();
          this.renderer.removeStyle(entryElement, 'pointerEvents');

          return;
        }

        const siblings = this.entryElements()
          .map((ref) => ref.nativeElement)
          .filter((element) => element !== entryElement);
        const flip = siblings.length ? createFlipAnimationGroup({ elements: siblings, duration: 200 }) : null;

        this.removeEntryKeepingFocus(entry, entryElement);

        if (flip) {
          afterNextRender(() => flip.play(), { injector: this.injector });
        }
      });
  }

  public focus(options?: FocusOptions) {
    this.dropzoneDir.focus(options);
  }

  private removeEntryKeepingFocus(entry: DropzoneEntry, entryElement: HTMLElement) {
    const hadFocus = entryElement.contains(this.hostElement.ownerDocument.activeElement);
    const index = this.items().findIndex((item) => item.entry() === entry);

    this.dropzoneDir.removeEntry(entry.id);

    if (!hadFocus) {
      return;
    }

    afterNextRender(
      () => {
        const items = this.items();
        const neighbor = items[index] ?? items.at(-1);

        if (neighbor) {
          neighbor.focusRemoveButton();
        } else {
          this.dropzoneDir.focus();
        }
      },
      { injector: this.injector },
    );
  }

  private restoreFocusAfterCrop() {
    const active = this.hostElement.ownerDocument.activeElement;

    if (!active || active === this.hostElement.ownerDocument.body || this.hostElement.contains(active)) {
      this.dropzoneDir.focus();
    }
  }

  private defaultUploadErrorMessage(entry: DropzoneEntry) {
    return this.resolvedLabels().uploadFailedMessage({
      fileName: entry.name(),
      serverMessage: entry.errorMessage(),
      uploadFailed: this.resolvedLabels().uploadFailed,
    });
  }
}
