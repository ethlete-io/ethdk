import { Component, ViewEncapsulation, input } from '@angular/core';
import { provideStreamConfig } from '../../stream-config';
import { STREAM_DEFAULT_COMPONENTS } from '../../stream-default-components';
import { provideStreamPip } from '../../stream-pip.provider';
import { STREAM_IMPORTS, STREAM_YOUTUBE_IMPORTS } from '../../stream.imports';
import { STREAM_SLOT_DEMO_STYLES } from './stream-slot-demo-styles';

@Component({
  selector: 'et-sb-youtube-player-slot-auto-pip',
  template: `
    <div class="p-5 text-white bg-neutral-900">
      <p class="mb-4 text-sm font-semibold">Scroll down while the video plays</p>
      <et-youtube-player-slot
        [videoId]="videoId()"
        class="block relative w-full aspect-video bg-black rounded mb-4"
        autoplay
        streamSlotAutoPip
      />
      <div class="min-h-[2000px]">The video goes on in the picture-in-picture window.</div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [STREAM_IMPORTS, STREAM_YOUTUBE_IMPORTS],
  providers: [...provideStreamConfig({ ...STREAM_DEFAULT_COMPONENTS }), ...provideStreamPip()],
  styles: [
    `
      et-sb-youtube-player-slot-auto-pip {
        display: block;
        max-width: 700px;
      }
    `,
    STREAM_SLOT_DEMO_STYLES,
  ],
})
export class YoutubePlayerSlotAutoPipStorybookComponent {
  public videoId = input<string>('dQw4w9WgXcQ');
}
