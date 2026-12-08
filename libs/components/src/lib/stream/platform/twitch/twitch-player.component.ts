import { Component, ViewEncapsulation, inject } from '@angular/core';
import { TwitchPlayerParamsDirective } from './headless/twitch-player-params.directive';
import { TWITCH_PLAYER_TOKEN, TwitchPlayerDirective } from './headless/twitch-player.directive';

/**
 * Embeds a Twitch channel or video from `src`, with optional chat and autoplay.
 */
@Component({
  selector: 'et-twitch-player',
  template: '',
  encapsulation: ViewEncapsulation.None,
  hostDirectives: [
    {
      directive: TwitchPlayerParamsDirective,
      inputs: ['src', 'width', 'height', 'autoplay', 'chat', 'startTime'],
    },
    TwitchPlayerDirective,
  ],
  host: {
    class: 'et-twitch-player et-stream-player',
    '[style.display]': '"block"',
    '[style.width]': '"100%"',
    '[style.height]': '"100%"',
  },
})
export class TwitchPlayerComponent {
  public player = inject(TWITCH_PLAYER_TOKEN);
}
