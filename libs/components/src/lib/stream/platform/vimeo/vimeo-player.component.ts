import { Component, ViewEncapsulation, inject } from '@angular/core';
import { VimeoPlayerParamsDirective } from './headless/vimeo-player-params.directive';
import { VIMEO_PLAYER_TOKEN, VimeoPlayerDirective } from './headless/vimeo-player.directive';

/**
 * The Vimeo video player itself, as rendered inside a slot or the picture-in-picture window. Use
 * `<et-vimeo-player>` with `videoId`.
 */
@Component({
  selector: 'et-vimeo-player',
  template: '',
  encapsulation: ViewEncapsulation.None,
  hostDirectives: [
    {
      directive: VimeoPlayerParamsDirective,
      inputs: ['videoId', 'startTime', 'width', 'height'],
    },
    VimeoPlayerDirective,
  ],
  host: {
    class: 'et-vimeo-player et-stream-player',
    '[style.display]': '"block"',
    '[style.width]': '"100%"',
    '[style.height]': '"100%"',
  },
})
export class VimeoPlayerComponent {
  public player = inject(VIMEO_PLAYER_TOKEN);
}
