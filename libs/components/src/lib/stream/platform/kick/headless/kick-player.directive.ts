import { isPlatformBrowser } from '@angular/common';
import { Directive, InjectionToken, DOCUMENT, PLATFORM_ID, effect, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { injectHostElement, injectRenderer } from '@ethlete/core';
import { EMPTY, Observable } from 'rxjs';
import { STREAM_PLAYER_TOKEN, StreamPlayer } from '../../../stream-player';
import { DEFAULT_STREAM_PLAYER_STATE, StreamPlayerCapabilities, StreamPlayerState } from '../../../stream.types';
import { KickPlayerParamsDirective } from './kick-player-params.directive';
import { injectStreamLabels } from '../../../stream-labels';

export const KICK_PLAYER_TOKEN = new InjectionToken<KickPlayerDirective>('KICK_PLAYER_TOKEN');

/**
 * Headless Kick channel player: loads the embed and exposes the playback controls and state
 * through the stream player API.
 */
@Directive({
  providers: [
    { provide: KICK_PLAYER_TOKEN, useExisting: KickPlayerDirective },
    { provide: STREAM_PLAYER_TOKEN, useExisting: KickPlayerDirective },
  ],
})
export class KickPlayerDirective implements StreamPlayer {
  private streamLabels = injectStreamLabels();

  private platformId = inject(PLATFORM_ID);
  private document = inject(DOCUMENT);
  private params = inject(KickPlayerParamsDirective);
  private el = injectHostElement();
  private renderer = injectRenderer();

  public readonly CAPABILITIES: StreamPlayerCapabilities = {
    canPlay: false,
    canPause: false,
    canMute: false,
    canSeek: false,
    canGetDuration: false,
    isLiveCapable: true,
    hasThumbnail: false,
  };

  public state = signal<StreamPlayerState>({ ...DEFAULT_STREAM_PLAYER_STATE });
  public thumbnail = signal<string | null>(null);

  private playerResource = rxResource({
    params: () => (isPlatformBrowser(this.platformId) ? this.params.channel() : null),
    stream: ({ params: channel }) => {
      if (!channel) return EMPTY;

      return new Observable<void>((subscriber) => {
        const iframe = this.renderer.createElement('iframe');
        const qs = new URLSearchParams({ parent: this.document.defaultView?.location.hostname ?? '' });
        if (this.params.muted()) qs.set('muted', 'true');

        iframe.src = `https://player.kick.com/${encodeURIComponent(channel)}?${qs}`;
        iframe.title = this.streamLabels().playerFrame('Kick');
        iframe.width = String(this.params.width());
        iframe.height = String(this.params.height());
        this.renderer.setStyle(iframe, { border: 'none' });
        this.renderer.setAttribute(iframe, 'scrolling', 'no');
        iframe.allowFullscreen = true;
        iframe.allow = 'autoplay; encrypted-media';

        iframe.onload = () => {
          this.state.set({ ...DEFAULT_STREAM_PLAYER_STATE, isReady: true, isLoading: false });
          subscriber.next();
        };

        this.renderer.appendChild(this.el, iframe);

        return () => {
          if (this.el.contains(iframe)) {
            this.renderer.removeChild(this.el, iframe);
          }
          this.state.set({ ...DEFAULT_STREAM_PLAYER_STATE });
        };
      });
    },
  });

  constructor() {
    effect(() => {
      const isLoading = this.playerResource.isLoading();
      const error = isLoading ? undefined : this.playerResource.error();
      this.state.update((s) => ({
        ...s,
        isLoading: error !== undefined ? false : isLoading,
        error: error ?? null,
      }));
    });
  }

  public play() {
    // no-op
  }

  public pause() {
    // no-op
  }

  public mute() {
    // no-op
  }

  public unmute() {
    // no-op
  }

  public seek() {
    // no-op
  }

  public retry() {
    this.playerResource.reload();
  }
}
