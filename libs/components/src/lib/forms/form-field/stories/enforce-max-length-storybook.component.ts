import { booleanAttribute, Component, input, signal, ViewEncapsulation } from '@angular/core';
import { form, FormField, maxLength } from '@angular/forms/signals';
import { INPUT_IMPORTS, PASSWORD_INPUT_IMPORTS } from '../../input';
import { TEXTAREA_IMPORTS } from '../../textarea';
import { FORM_FIELD_IMPORTS } from '../form-field.imports';

@Component({
  selector: 'et-sb-enforce-max-length',
  template: `
    <div class="flex max-w-md flex-col gap-8 p-8 font-sans">
      <et-form-field>
        <et-label>Answer</et-label>
        <et-input [formField]="answerForm.answer" [enforceMaxLength]="enforceMaxLength()" />
        <et-counter />
      </et-form-field>

      <et-form-field>
        <et-label>Password</et-label>
        <et-password-input [formField]="answerForm.password" [enforceMaxLength]="enforceMaxLength()" />
        <et-counter />
      </et-form-field>

      <et-form-field>
        <et-label>Reason</et-label>
        <et-textarea [formField]="answerForm.reason" [enforceMaxLength]="enforceMaxLength()" />
        <et-counter />
      </et-form-field>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [...FORM_FIELD_IMPORTS, ...INPUT_IMPORTS, ...PASSWORD_INPUT_IMPORTS, ...TEXTAREA_IMPORTS, FormField],
})
export class EnforceMaxLengthStorybookComponent {
  public enforceMaxLength = input(true, { transform: booleanAttribute });

  private model = signal({ answer: '', password: '', reason: '' });

  public answerForm = form(this.model, (path) => {
    maxLength(path.answer, 10, { message: 'At most 10 characters' });
    maxLength(path.password, 10, { message: 'At most 10 characters' });
    maxLength(path.reason, 10, { message: 'At most 10 characters' });
  });
}
