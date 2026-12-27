import { Component, signal, ViewEncapsulation } from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { BUTTON_IMPORTS } from '../../../button';
import { OverlayBodyComponent } from '../../../overlay/overlay-body.component';
import { OverlayCloseDirective } from '../../../overlay/overlay-close.directive';
import { defineOverlay } from '../../../overlay/overlay-definition';
import { OverlayFooterDirective } from '../../../overlay/overlay-footer.directive';
import { OverlayHeaderDirective } from '../../../overlay/overlay-header.directive';
import { OverlayMainDirective } from '../../../overlay/overlay-main.directive';
import { createOverlayOpener } from '../../../overlay/overlay-opener';
import { OverlayTitleDirective } from '../../../overlay/overlay-title.directive';
import {
  anchoredDialogOverlayStrategy,
  dialogOverlayStrategy,
  rightSheetOverlayStrategy,
} from '../../../overlay/strategies';
import { FORM_FIELD_IMPORTS } from '../../form-field';
import { RICH_TEXT_EDITOR_IMPORTS } from '../rich-text-editor.imports';
import { provideRichTextEditorDefaultTools } from '../tools/rich-text-editor-default-tools.provider';

@Component({
  selector: 'et-sb-rich-text-editor-overlay-content',
  template: `
    <div etOverlayHeader>
      <h2 class="text-h6 font-title" etOverlayTitle>Season summary</h2>
    </div>

    <et-overlay-body dividers="dynamic">
      <et-form-field>
        <et-label>Summary</et-label>
        <et-rich-text-editor [formField]="demoForm.value" placeholder="Write something…" />
      </et-form-field>
    </et-overlay-body>

    <div class="flex justify-end" etOverlayFooter>
      <button et-button etOverlayClose size="sm" variant="outline">Close</button>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    BUTTON_IMPORTS,
    FORM_FIELD_IMPORTS,
    RICH_TEXT_EDITOR_IMPORTS,
    FormField,
    OverlayBodyComponent,
    OverlayCloseDirective,
    OverlayFooterDirective,
    OverlayHeaderDirective,
    OverlayTitleDirective,
  ],
  providers: [provideRichTextEditorDefaultTools()],
  hostDirectives: [OverlayMainDirective],
})
export class RichTextEditorOverlayContentStorybookComponent {
  public demoForm = form(signal({ value: '' }));
}

const component = RichTextEditorOverlayContentStorybookComponent;

const dialog = defineOverlay({ component, strategies: dialogOverlayStrategy({ maxWidth: '560px' }) });
const sheet = defineOverlay({ component, strategies: rightSheetOverlayStrategy() });
const anchored = defineOverlay({ component, strategies: anchoredDialogOverlayStrategy() });

@Component({
  selector: 'et-sb-rich-text-editor-overlay',
  template: `
    <div class="flex gap-3 p-8 font-sans">
      <button (click)="dialog.open()" et-button type="button">Dialog</button>
      <button (click)="sheet.open()" et-button type="button">Sheet</button>
      <button (click)="anchored.open({ origin: $event })" et-button type="button">Anchored</button>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
})
export class RichTextEditorOverlayStorybookComponent {
  protected dialog = createOverlayOpener(dialog);
  protected sheet = createOverlayOpener(sheet);
  protected anchored = createOverlayOpener(anchored);
}
