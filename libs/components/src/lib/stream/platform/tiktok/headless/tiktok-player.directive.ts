import { isPlatformBrowser } from '@angular/common';
import { Directive, InjectionToken, PLATFORM_ID, effect, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RuntimeError, injectHostElement, injectRenderer } from '@ethlete/core';
import { EMPTY, Observable } from 'rxjs';
import { STREAM_ERROR_CODES } from '../../../stream-errors';
import { STREAM_PLAYER_TOKEN, StreamPlayer } from '../../../stream-player';
import { DEFAULT_STREAM_PLAYER_STATE, StreamPlayerCapabilities, StreamPlayerState } from '../../../stream.types';
import { TikTokPlayerParamsDirective } from './tiktok-player-params.directive';
import { injectStreamLabels } from '../../../stream-labels';

export const TIKTOK_PLAYER_TOKEN = new InjectionToken<TikTokPlayerDirective>('TIKTOK_PLAYER_TOKEN');

const TIKTOK_ORIGIN = 'https://www.tiktok.com';

const TIKTOK_PLAYER_STATE = { INIT: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 } as const;

/**
 * Headless TikTok video player: loads the embed and exposes the playback controls and state
 * through the stream player API.
 */
@Directive({
  providers: [
    { provide: TIKTOK_PLAYER_TOKEN, useExisting: TikTokPlayerDirective },
    { provide: STREAM_PLAYER_TOKEN, useExisting: TikTokPlayerDirective },
  ],
})
export class TikTokPlayerDirective implements StreamPlayer {
  private streamLabels = injectStreamLabels();

  private platformId = inject(PLATFORM_ID);
  private params = inject(TikTokPlayerParamsDirective);
  private el = injectHostElement();
  private renderer = injectRenderer();

  public readonly CAPABILITIES: StreamPlayerCapabilities = {
    canPlay: true,
    canPause: true,
    canMute: true,
    canSeek: true,
    canGetDuration: true,
    isLiveCapable: false,
    hasThumbnail: false,
  };

  public state = signal<StreamPlayerState>({ ...DEFAULT_STREAM_PLAYER_STATE });
  public thumbnail = signal<string | null>(null);

  private iframe: HTMLIFrameElement | null = null;

  private playerResource = rxResource({
    params: () => (isPlatformBrowser(this.platformId) ? this.params.videoId() : null),
    stream: ({ params: videoId }) => {
      if (!videoId) return EMPTY;

      return new Observable<void>((subscriber) => {
        const iframe = this.renderer.createElement('iframe');
        const w = this.params.width();
        const h = this.params.height();

        iframe.src = `${TIKTOK_ORIGIN}/player/v1/${encodeURIComponent(videoId)}?rel=0`;
        iframe.title = this.streamLabels().playerFrame('TikTok');
        iframe.width = typeof w === 'number' ? String(w) : w;
        iframe.height = typeof h === 'number' ? String(h) : h;
        this.renderer.setStyle(iframe, { border: 'none' });
        this.renderer.setAttribute(iframe, 'scrolling', 'no');
        iframe.allowFullscreen = true;
        iframe.allow = 'accelerometer; autoplay; fullscreen; encrypted-media; gyroscope; picture-in-picture';

        this.iframe = iframe;

        const handleMessage = (event: Event) => {
          const e = event as MessageEvent;
          if (!iframe || e.source !== iframe.contentWindow) return;
          const msg = e.data as Record<string, unknown> | null;
          if (!msg?.['x-tiktok-player']) return;

          switch (msg['type']) {
            case 'onPlayerReady':
              this.state.update((s) => ({ ...s, isReady: true, isLoading: false }));
              break;
            case 'onStateChange': {
              const value = msg['value'] as number;
              this.state.update((s) => ({
                ...s,
                isPlaying: value === TIKTOK_PLAYER_STATE.PLAYING || value === TIKTOK_PLAYER_STATE.BUFFERING,
                isEnded: value === TIKTOK_PLAYER_STATE.ENDED,
              }));
              break;
            }
            case 'onCurrentTime': {
              const val = msg['value'] as { currentTime: number; duration: number };
              this.state.update((s) => ({ ...s, currentTime: val.currentTime, duration: val.duration }));
              break;
            }
            case 'onMute': {
              const muted = !!msg['value'];
              this.state.update((s) => ({ ...s, isMuted: muted }));
              break;
            }
            case 'onError': {
              const tiktokError = new RuntimeError(
                STREAM_ERROR_CODES.TIKTOK_PLAYER_ERROR,
                `[EtTikTokPlayer] TikTok player error: ${msg['value'] ?? 'unknown error'}`,
              );
              this.state.update((s) => ({ ...s, error: tiktokError, isLoading: false }));
              subscriber.error(tiktokError);
              break;
            }
          }
        };

        const unlisten = this.renderer.listen('window', 'message', handleMessage);

        iframe.onload = () => {
          this.state.update((s) => ({ ...s, isReady: true, isLoading: false }));
          subscriber.next();
        };

        this.renderer.appendChild(this.el, iframe);

        return () => {
          unlisten();
          this.iframe = null;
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
    this.post('play');
  }

  public pause() {
    this.post('pause');
  }

  public mute() {
    this.post('mute');
  }

  public unmute() {
    this.post('unMute');
  }

  public seek(seconds: number) {
    this.post('seekTo', seconds);
  }

  public retry() {
    this.playerResource.reload();
  }

  private post(type: string, value?: unknown) {
    if (!this.iframe?.contentWindow) return;
    const message: Record<string, unknown> = { 'x-tiktok-player': true, type };
    if (value !== undefined) message['value'] = value;
    this.iframe.contentWindow.postMessage(message, TIKTOK_ORIGIN);
  }
}
