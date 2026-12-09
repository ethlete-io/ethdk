import { PictureComponent as CdkPictureComponent } from '@ethlete/cdk';
import { PictureComponent } from '@ethlete/components';
import { Meta, StoryObj, moduleMetadata } from '@storybook/angular';

export default {
  title: 'Examples/Priority Picture',
} as Meta;

const pictureInputs = `
  [sources]="[
    {
      type: 'image/avif',
      srcset: '/assets/picture/avif-1x.svg?fm=avif&w=640 640w, /assets/picture/avif-2x.svg?fm=avif&w=1024 1024w, /assets/picture/avif-2x.svg?fm=avif&w=1600 1600w'
    }
  ]"
  sizes="(min-width: 768px) 50vw, 100vw"
  defaultSrc="/assets/picture/jpeg-fallback.svg?fm=webp"
  [width]="3200"
  [height]="1800"
  alt="A responsive image"
`;

export const Cdk: StoryObj = {
  decorators: [moduleMetadata({ imports: [CdkPictureComponent] })],
  render: () => ({ template: `<et-picture hasPriority ${pictureInputs} />` }),
};

export const Components: StoryObj = {
  decorators: [moduleMetadata({ imports: [PictureComponent] })],
  render: () => ({ template: `<et-picture priority ${pictureInputs} />` }),
};
