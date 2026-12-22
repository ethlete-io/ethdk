import { Component, computed, input, ViewEncapsulation } from '@angular/core';
import { aspectRatioOf } from '../app/studio-image';
import { injectStudioAssets } from './design-assets';

/** `<studio-media>`: the product's image `asset` or a placeholder, and with `kind="video"` the placeholder of a video. */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- the design templates name this element
  selector: 'studio-media',
  template: `
    @if (!isVideo()) {
      <img
        [src]="media().url"
        [alt]="label() ?? ''"
        [title]="about()"
        [attr.data-image]="asset() || null"
        [attr.data-image-state]="media().state"
      />
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    '[attr.data-media]': "isVideo() ? 'video' : null",
    '[attr.role]': "isVideo() ? 'img' : null",
    '[attr.aria-label]': 'isVideo() ? label() || null : null',
    '[attr.title]': 'isVideo() ? label() || null : null',
    '[style.--studio-media-ratio]': 'ratio()',
    '[style.--studio-media-fit]': 'fit()',
    '[style.background-image]': 'poster()',
  },
})
export class StudioMediaComponent {
  private resolve = injectStudioAssets();
  public asset = input('', { transform: (value: string | null | undefined) => value?.trim() ?? '' });
  public label = input<string | null | undefined>('');
  public aspect = input('');
  public fit = input('cover');
  public kind = input<'image' | 'video'>('image');
  public purpose = input('');
  protected isVideo = computed(() => this.kind() === 'video');
  protected ratio = computed(() => aspectRatioOf(this.aspect()));
  protected media = computed(() =>
    this.resolve(this.isVideo() ? '' : this.asset(), {
      label: this.label() ?? '',
      aspect: this.isVideo() && !this.ratio() ? '16:9' : this.aspect(),
    }),
  );
  protected about = computed(() =>
    [this.label(), [this.purpose(), this.aspect()].join(' ').trim()].filter(Boolean).join(' · '),
  );
  protected poster = computed(() => (this.isVideo() ? `url('${this.media().url}')` : null));
}
