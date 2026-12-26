import { Component, ViewEncapsulation } from '@angular/core';
import {
  STREAM_PLAYER_COMPONENT_TOKEN,
  injectStreamPlayerSlot,
  StreamPlayerSlotDirective,
} from '../../stream-player-slot.directive';
import { VimeoPlayerParamsDirective } from './headless/vimeo-player-params.directive';
import { VimeoPlayerComponent } from './vimeo-player.component';

/**
 * Slot that plays a Vimeo video in the page layout and can hand it to picture-in-picture. Use
 * `<et-vimeo-player-slot>` with `videoId`.
 */
@Component({
  selector: 'et-vimeo-player-slot',
  template: '<ng-content />',
  encapsulation: ViewEncapsulation.None,
  providers: [{ provide: STREAM_PLAYER_COMPONENT_TOKEN, useValue: VimeoPlayerComponent }],
  hostDirectives: [
    {
      directive: VimeoPlayerParamsDirective,
      inputs: ['videoId', 'startTime', 'width', 'height'],
    },
    {
      directive: StreamPlayerSlotDirective,
      inputs: [
        'streamSlotPriority',
        'streamSlotOnPipBack',
        'streamSlotPipControlsColor',
        'streamSlotLoadingComponent',
        'streamSlotAutoPip',
      ],
    },
  ],
  host: {
    class: 'et-vimeo-player-slot et-stream-player-slot',
  },
})
export class VimeoPlayerSlotComponent {
  /** The slot handle: `currentState()`, `capabilities()`, the playback controls and `pipActivate()`. */
  public controls = injectStreamPlayerSlot();
}
