import { Component, TemplateRef, viewChild, ViewEncapsulation } from '@angular/core';

@Component({
  selector: 'ethlete-design-harness-system-shot',
  template: `
    <ng-template #shot>
      <div class="h-45 w-md"></div>
    </ng-template>
  `,
  encapsulation: ViewEncapsulation.None,
})
export class DesignHarnessSystemShotComponent {
  private shot = viewChild.required<TemplateRef<unknown>>('shot');

  public templates() {
    return { shot: this.shot() };
  }
}
