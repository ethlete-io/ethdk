import { Directive, inject, signal } from '@angular/core';
import { STREAM_PIP_TOKEN } from '../../stream-pip.token';
import { PIP_WINDOW_ASPECT_RATIO_TOKEN } from './pip-window-aspect-ratio.token';

/**
 * Holds the size limits and collapse settings of a picture-in-picture window, taken from the
 * stream pip options.
 */
@Directive({})
export class PipWindowParamsDirective {
  public aspectRatio = inject(PIP_WINDOW_ASPECT_RATIO_TOKEN);
  private streamPip = inject(STREAM_PIP_TOKEN);

  public minWidth = signal(this.streamPip.options.pipWindow.minWidth);
  public maxWidth = signal(this.streamPip.options.pipWindow.maxWidth);
  public desiredSize = signal(this.streamPip.options.pipWindow.desiredSize);
  public collapsePeek = signal(this.streamPip.options.pipWindow.collapsePeek);
  public viewportPadding = signal(this.streamPip.options.pipWindow.viewportPadding);
}
