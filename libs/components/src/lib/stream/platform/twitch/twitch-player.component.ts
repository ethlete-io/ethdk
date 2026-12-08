import { Component, ViewEncapsulation, inject } from '@angular/core';
import { TwitchPlayerParamsDirective } from './headless/twitch-player-params.directive';
import { TWITCH_PLAYER_TOKEN, TwitchPlayerDirective } from './headless/twitch-player.directive';

/**
 * The Twitch channel or video player itself, as rendered inside a slot or the picture-in-picture
 * window. Use `<et-twitch-player>` with `src`.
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
