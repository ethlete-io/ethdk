import { Component, computed, input, ViewEncapsulation } from '@angular/core';
import { aspectRatioOf, isVideoFile } from '../app/studio-image';
import { injectStudioAssets } from './design-assets';
import { DesignVideoDirective } from './design-video';
import { PlaceholderLabelComponent } from './placeholder-label.component';

/** `<studio-media>`: the product's picture or video `asset`, or a placeholder of the `kind` until it has a file. */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- the design templates name this element
  selector: 'studio-media',
  template: `
    @if (isRealVideo()) {
      <video
        [src]="media().url"
        [poster]="still()"
        [attr.aria-label]="label() || null"
        [attr.data-image]="asset()"
        data-image-state="real"
        studioVideo
      ></video>
    } @else if (!isVideo()) {
      <img
        [src]="media().url"
        [alt]="label() ?? ''"
        [title]="about()"
        [attr.data-image]="asset() || null"
        [attr.data-image-state]="media().state"
      />
    }
    @if (tagText(); as text) {
      <studio-media-label [text]="text" />
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [DesignVideoDirective, PlaceholderLabelComponent],
  host: {
    '[attr.data-media]': "kind() === 'video' ? 'video' : null",
    '[attr.data-media-placeholder]': "media().state === 'placeholder' ? '' : null",
    '[attr.data-image]': 'isVideo() ? asset() || null : null',
    '[attr.data-image-state]': 'isVideo() ? media().state : null',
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
  protected ratio = computed(() => aspectRatioOf(this.aspect()));
  protected media = computed(() =>
    this.resolve(this.asset(), {
      aspect: this.kind() === 'video' && !this.ratio() ? '16:9' : this.aspect(),
    }),
  );
  protected isRealVideo = computed(() => this.media().state === 'real' && isVideoFile(this.media().url));
  protected isVideo = computed(() => this.kind() === 'video' && this.media().state === 'placeholder');
  protected still = computed(() => this.resolve(`assets/stills/${this.asset()}-1.jpg`).url);
  protected tagText = computed(() =>
    this.media().state === 'placeholder' ? this.label()?.trim() || this.purpose().trim() : '',
  );
  protected about = computed(() =>
    [this.label(), [this.purpose(), this.aspect()].join(' ').trim()].filter(Boolean).join(' · '),
  );
  protected poster = computed(() => (this.isVideo() ? `url('${this.media().url}')` : null));
}
