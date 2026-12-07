import { signal } from '@angular/core';
import { Meta, moduleMetadata } from '@storybook/angular';
import { STREAM_PLAYER_ERROR_CONTEXT_TOKEN, StreamPlayerErrorComponent } from '../error';

export default {
  title: 'Components/Media/Stream/Player Error',
  component: StreamPlayerErrorComponent,
  decorators: [
    moduleMetadata({
      imports: [StreamPlayerErrorComponent],
      providers: [
        { provide: STREAM_PLAYER_ERROR_CONTEXT_TOKEN, useValue: { error: signal(null), retry: () => undefined } },
      ],
    }),
  ],
} as Meta<StreamPlayerErrorComponent>;

const heightTemplate = (height: number) => ({
  template: `<div style="inline-size: 390px; block-size: ${height}px; position: relative"><et-stream-player-error /></div>`,
});

export const Default = { render: () => heightTemplate(360) };

export const SmallPlayer = { render: () => heightTemplate(200) };
