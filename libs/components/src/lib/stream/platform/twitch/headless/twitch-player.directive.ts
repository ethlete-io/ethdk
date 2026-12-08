import { isPlatformBrowser } from '@angular/common';
import { DOCUMENT, Directive, ErrorHandler, InjectionToken, PLATFORM_ID, effect, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RuntimeError, injectHostElement } from '@ethlete/core';
import { EMPTY, Observable, Subscription, interval, switchMap, tap, throwError } from 'rxjs';
import { STREAM_ERROR_CODES, missingStreamSourceError } from '../../../stream-errors';
import { STREAM_PLAYER_TOKEN, StreamPlayer } from '../../../stream-player';
import { injectStreamScriptLoader } from '../../../stream-script-loader';
import { DEFAULT_STREAM_PLAYER_STATE, StreamPlayerCapabilities, StreamPlayerState } from '../../../stream.types';
import { TwitchPlayerParamsDirective } from './twitch-player-params.directive';
import { TwitchEmbedPlayer, TwitchPlayerParams, TwitchWindow } from './twitch-player.types';

const TWITCH_EMBED_URL = 'https://embed.twitch.tv/embed/v1.js';

export const TWITCH_PLAYER_TOKEN = new InjectionToken<TwitchPlayerDirective>('TWITCH_PLAYER_TOKEN');

/**
 * Headless Twitch channel or video player: loads the embed and exposes the playback controls and
 * state through the stream player API.
 */
@Directive({
  providers: [
    { provide: TWITCH_PLAYER_TOKEN, useExisting: TwitchPlayerDirective },
    { provide: STREAM_PLAYER_TOKEN, useExisting: TwitchPlayerDirective },
  ],
})
export class TwitchPlayerDirective implements StreamPlayer {
  private platformId = inject(PLATFORM_ID);
  private document = inject(DOCUMENT);
  private errorHandler = inject(ErrorHandler);
  private params = inject(TwitchPlayerParamsDirective);
  private el = injectHostElement();
  private scriptLoader = injectStreamScriptLoader();

  public readonly CAPABILITIES: StreamPlayerCapabilities = {
    canPlay: true,
    canPause: true,
    canMute: true,
    canSeek: true,
    canGetDuration: true,
    isLiveCapable: true,
    hasThumbnail: false,
  };

  public state = signal<StreamPlayerState>({ ...DEFAULT_STREAM_PLAYER_STATE });
  public thumbnail = signal<string | null>(null);

  private playerResource = rxResource({
    params: (): TwitchPlayerParams | null => {
      if (!isPlatformBrowser(this.platformId)) return null;
      return { channel: this.params.channel(), video: this.params.video() };
    },
    stream: ({ params }) => {
      if (!params) return EMPTY;

      if (!params.channel && !params.video) {
        const error = missingStreamSourceError(
          'EtTwitchPlayer',
          '`src` to a channel name, a twitch.tv/<channel> URL, a numeric video id or a twitch.tv/videos/<id> URL',
        );

        if (ngDevMode) this.errorHandler.handleError(error);

        return throwError(() => error);
      }

      return this.scriptLoader.load(TWITCH_EMBED_URL).pipe(
        switchMap(
          () =>
            new Observable<TwitchEmbedPlayer>((subscriber) => {
              const win = this.document.defaultView as unknown as TwitchWindow;
              const TwitchEmbed = win.Twitch?.Embed;

              if (!TwitchEmbed) {
                subscriber.error(
                  new RuntimeError(
                    STREAM_ERROR_CODES.TWITCH_SDK_NOT_AVAILABLE,
                    '[EtTwitchPlayer] Twitch Embed SDK not available after script load. Ensure the Twitch Embed SDK URL is accessible.',
                  ),
                );

                return;
              }

              let active = true;
              let twitchPlayer: TwitchEmbedPlayer | null = null;
              let currentTimeSub: Subscription | null = null;

              const clearCurrentTimeInterval = () => {
                currentTimeSub?.unsubscribe();
                currentTimeSub = null;
              };

              const startSeconds = this.params.startTime();

              const embed = new TwitchEmbed(this.el, {
                width: this.params.width(),
                height: this.params.height(),
                parent: [this.document.defaultView?.location.hostname ?? ''],
                autoplay: this.params.autoplay(),
                layout: this.params.chat() ? 'video-with-chat' : 'video',
                ...(params.channel ? { channel: params.channel } : {}),
                ...(params.video ? { video: params.video } : {}),
                ...(startSeconds ? { time: secondsToTimestamp(startSeconds) } : {}),
              });

              // eslint-disable-next-line ethlete/prefer-rxjs-timer
              embed.addEventListener(TwitchEmbed.READY, () => {
                if (!active) return;
                twitchPlayer = embed.getPlayer();
                const duration = twitchPlayer.getDuration();
                this.state.set({
                  ...DEFAULT_STREAM_PLAYER_STATE,
                  isReady: true,
                  isLoading: false,
                  isMuted: twitchPlayer.getMuted(),
                  duration: duration > 0 ? duration : null,
                });
                subscriber.next(twitchPlayer);
              });

              // eslint-disable-next-line ethlete/prefer-rxjs-timer
              embed.addEventListener(TwitchEmbed.PLAY, () => {
                if (!active || !twitchPlayer) return;
                clearCurrentTimeInterval();
                const player = twitchPlayer;
                currentTimeSub = interval(250)
                  .pipe(
                    tap(() => {
                      this.state.update((s) => ({ ...s, currentTime: player.getCurrentTime() }));
                    }),
                  )
                  .subscribe();
                const duration = player.getDuration();
                this.state.update((s) => ({
                  ...s,
                  isPlaying: true,
                  isEnded: false,
                  duration: duration > 0 ? duration : s.duration,
                  currentTime: player.getCurrentTime(),
                }));
              });

              // eslint-disable-next-line ethlete/prefer-rxjs-timer
              embed.addEventListener(TwitchEmbed.PAUSE, () => {
                if (!active) return;
                clearCurrentTimeInterval();
                this.state.update((s) => ({ ...s, isPlaying: false }));
              });

              // eslint-disable-next-line ethlete/prefer-rxjs-timer
              embed.addEventListener(TwitchEmbed.ENDED, () => {
                if (!active) return;
                clearCurrentTimeInterval();
                this.state.update((s) => ({ ...s, isPlaying: false, isEnded: true }));
              });

              return () => {
                active = false;
                clearCurrentTimeInterval();
                this.el.innerHTML = '';
                this.state.set({ ...DEFAULT_STREAM_PLAYER_STATE });
              };
            }),
        ),
      );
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
    this.playerResource.value()?.play();
  }

  public pause() {
    this.playerResource.value()?.pause();
  }

  public mute() {
    this.playerResource.value()?.setMuted(true);
    this.state.update((s) => ({ ...s, isMuted: true }));
  }

  public unmute() {
    this.playerResource.value()?.setMuted(false);
    this.state.update((s) => ({ ...s, isMuted: false }));
  }

  public seek(seconds: number) {
    this.playerResource.value()?.seek(seconds);
  }

  public retry() {
    this.playerResource.reload();
  }
}

const secondsToTimestamp = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${h}h${m}m${s}s`;
};
