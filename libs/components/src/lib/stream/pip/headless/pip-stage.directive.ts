import { Directive, inject } from '@angular/core';
import { mountPipStageStyles } from '../pip-stage-styles.component';
import { PIP_CHROME_REF_TOKEN } from './pip-chrome-ref.token';

/**
 * The stage of the picture-in-picture chrome that lays its streams out as one view or a grid.
 */
@Directive({
  selector: '[etPipStage]',
  host: {
    class: 'et-stream-pip-chrome__stage',
    '[class.et-stream-pip-chrome__stage--grid]': 'chrome.state.multiView()',
    '[style.--et-pip-grid-cols]': 'chrome.state.gridCols()',
    '[style.--et-pip-grid-rows]': 'chrome.state.gridRows()',
  },
})
export class PipStageDirective {
  protected chrome = inject(PIP_CHROME_REF_TOKEN);

  constructor() {
    mountPipStageStyles();
  }
}
