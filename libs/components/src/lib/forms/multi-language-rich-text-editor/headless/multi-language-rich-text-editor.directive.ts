import { booleanAttribute, computed, Directive, effect, input, linkedSignal, model } from '@angular/core';
import { outputFromObservable } from '@angular/core/rxjs-interop';
import { FormValueControl, ValidationError } from '@angular/forms/signals';
import { RuntimeError } from '@ethlete/core';
import {
  MultiLanguageRichTextEditorLanguage,
  MultiLanguageRichTextEditorValue,
} from '../multi-language-rich-text-editor-config';
import { FieldStateControlDirective } from '../../form-field/headless/field-state-control.directive';
import { RichTextEditorLabels } from '../../rich-text-editor/rich-text-editor-labels';
import { MULTI_LANGUAGE_RICH_TEXT_EDITOR_ERROR_CODES } from '../multi-language-rich-text-editor-errors';
import { injectReportError } from '../../../internals/report-error';
import { controlTouches } from '../../../internals/touch-output';

/**
 * Headless rich text editor that holds one value per language as a single form control.
 */
@Directive({
  selector: '[etMultiLanguageRichTextEditor]',
})
export class MultiLanguageRichTextEditorDirective
  extends FieldStateControlDirective
  implements FormValueControl<MultiLanguageRichTextEditorValue>
{
  private reportError = injectReportError();
  public value = model<MultiLanguageRichTextEditorValue>({});
  public touched = model(false);
  public disabled = input(false, { transform: booleanAttribute });
  public readonly = input(false, { transform: booleanAttribute });
  public invalid = input(false, { transform: booleanAttribute });
  public errors = input<readonly ValidationError.WithOptionalFieldTree[]>([]);
  public required = input(false, { transform: booleanAttribute });
  public name = input('');

  /** Per-instance overrides of the editor's strings, merged over the injected label set. */
  public labels = input<Partial<RichTextEditorLabels> | null>(null);

  /** The languages to offer, in switcher order. Consumer-provided - no languages are hard-wired. */
  public languages = input.required<readonly MultiLanguageRichTextEditorLanguage[]>();
  public touch = outputFromObservable(controlTouches(this.touched));

  private record = computed(() => this.value() ?? {});

  /** The problem with `languages` - none given, or a duplicate code - or `null`. The editor renders nothing while set. */
  public languagesError = computed(() => findLanguagesError(this.languages()));

  /** The language currently being edited. Kept valid across `languages` changing: if the active code
   *  is removed, it falls back to the first remaining language. */
  public activeLanguage = linkedSignal<readonly MultiLanguageRichTextEditorLanguage[], string>({
    source: this.languages,
    computation: (languages, previous) =>
      previous && languages.some((language) => language.code === previous.value)
        ? previous.value
        : (languages[0]?.code ?? ''),
  });

  /** Markdown of the active language - bound one-way into the embedded editor. */
  public activeMarkdown = computed(() => this.record()[this.activeLanguage()] ?? '');

  /** Languages configured but still without content - what the switcher flags as "missing". */
  public missingLanguages = computed(() => this.languages().filter((language) => !this.isFilled(language.code)));

  public filledCount = computed(() => this.languages().length - this.missingLanguages().length);
  public totalCount = computed(() => this.languages().length);

  /** Any language holds content (used e.g. for form-field label float). */
  public hasValue = computed(() => Object.values(this.record()).some((markdown) => (markdown ?? '').trim().length > 0));

  constructor() {
    super();

    effect(() => {
      const error = this.languagesError();

      if (error) this.reportError(error);
    });
  }

  /** Whether the given language's stored Markdown is non-empty (trimmed). */
  public isFilled(code: string) {
    return (this.record()[code] ?? '').trim().length > 0;
  }

  /** Writes Markdown for the active language, preserving every other key - including translations
   *  whose code isn't currently in `languages()` (never dropped). */
  public writeActiveMarkdown(markdown: string) {
    const code = this.activeLanguage();

    const record = this.record();

    if (record[code] !== markdown) this.value.set({ ...record, [code]: markdown });
  }
}

const findLanguagesError = (languages: readonly MultiLanguageRichTextEditorLanguage[]) => {
  if (languages.length === 0) {
    return new RuntimeError(
      MULTI_LANGUAGE_RICH_TEXT_EDITOR_ERROR_CODES.NO_LANGUAGES_CONFIGURED,
      '[etMultiLanguageRichTextEditor] requires at least one language in its `languages` input.',
    );
  }

  const seen = new Set<string>();

  for (const language of languages) {
    if (seen.has(language.code)) {
      return new RuntimeError(
        MULTI_LANGUAGE_RICH_TEXT_EDITOR_ERROR_CODES.DUPLICATE_LANGUAGE_CODE,
        `[etMultiLanguageRichTextEditor] has a duplicate language code "${language.code}". Codes must be unique.`,
      );
    }

    seen.add(language.code);
  }

  return null;
};
