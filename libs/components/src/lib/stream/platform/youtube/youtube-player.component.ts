import { Component, ViewEncapsulation, inject } from '@angular/core';
import { YoutubePlayerParamsDirective } from './headless/youtube-player-params.directive';
import { YOUTUBE_PLAYER_TOKEN, YoutubePlayerDirective } from './headless/youtube-player.directive';

/**
 * Embeds a YouTube video identified by `videoId` and accepts `startTime`, `autoplay` and
 * `playerVars`.
 */
@Component({
  selector: 'et-youtube-player',
  template: '',
  encapsulation: ViewEncapsulation.None,
  hostDirectives: [
    {
      directive: YoutubePlayerParamsDirective,
      inputs: ['videoId', 'startTime', 'width', 'height', 'autoplay', 'host', 'playerVars'],
    },
    YoutubePlayerDirective,
  ],
  host: {
    class: 'et-youtube-player et-stream-player',
    '[style.display]': '"block"',
    '[style.width]': '"100%"',
    '[style.height]': '"100%"',
  },
})
export class YoutubePlayerComponent {
  public player = inject(YOUTUBE_PLAYER_TOKEN);
}
