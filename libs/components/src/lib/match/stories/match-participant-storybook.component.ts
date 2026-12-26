import { Component, ViewEncapsulation, input } from '@angular/core';
import { ProvideSurfaceDirective } from '@ethlete/core';
import { MATCH_CARD_IMPORTS } from '../match.imports';
import { NormalizedMatchParticipant } from '../match.types';

@Component({
  selector: 'et-sb-match-participant',
  template: `
    <div
      [etProvideSurface]="surface()"
      class="bg-et-surface-background text-et-surface-text flex flex-col items-start gap-6 p-8 font-sans"
    >
      <section class="flex flex-col gap-2">
        <p class="text-small m-0 opacity-60">Emblem alone</p>
        <div class="flex items-center gap-4" data-case="alone">
          <et-match-participant [participant]="TEAM" hideNames />
          <et-match-participant [participant]="NO_EMBLEM" hideNames />
          <et-match-participant [participant]="null" hideNames />
        </div>
      </section>

      <section class="flex flex-col gap-2">
        <p class="text-small m-0 opacity-60">Emblem background: default, none, own color</p>
        <div class="flex items-center gap-4" data-case="background">
          <et-match-participant [participant]="TEAM" />
          <et-match-participant [participant]="TEAM" class="[--et-match-participant-emblem-background:transparent]" />
          <et-match-participant
            [participant]="TEAM"
            class="[--et-match-participant-emblem-background:var(--et-surface-border)]"
          />
        </div>
      </section>

      <section class="flex flex-col gap-2">
        <p class="text-small m-0 opacity-60">Player photo: contain, cover, cover with the flag on the emblem</p>
        <div class="flex items-center gap-4 [--et-match-participant-emblem-size:48px]" data-case="player">
          <et-match-participant [participant]="PLAYER" />
          <et-match-participant [participant]="PLAYER" emblemFit="cover" />
          <et-match-participant [participant]="PLAYER" emblemFit="cover" flagPlacement="emblem" />
          <et-match-participant [participant]="PLAYER" compact emblemFit="cover" flagPlacement="emblem" />
          <et-match-participant [participant]="PLAYER" emblemFit="cover" flagPlacement="emblem" hideNames />
        </div>
      </section>

      <section class="flex flex-col gap-2">
        <p class="text-small m-0 opacity-60">National team: contain, natural, natural without an image</p>
        <div class="flex items-center gap-4 [--et-match-participant-emblem-size:48px]" data-case="nation">
          <et-match-participant [participant]="NATION" />
          <et-match-participant [participant]="NATION" emblemFit="natural" />
          <et-match-participant [participant]="BROKEN_NATION" emblemFit="natural" />
        </div>
      </section>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [MATCH_CARD_IMPORTS, ProvideSurfaceDirective],
})
export class MatchParticipantStorybookComponent {
  public surface = input('dark');

  protected readonly TEAM = TEAM;
  protected readonly PLAYER = PLAYER;
  protected readonly NATION = NATION;
  protected readonly BROKEN_NATION: NormalizedMatchParticipant = {
    ...NATION,
    emblem: { defaultSrc: '/story-missing-emblem.png' },
  };
  protected readonly NO_EMBLEM: NormalizedMatchParticipant = { ...TEAM, emblem: null };
}

const svg = (config: { width: number; height: number; content: string }) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${config.width}" height="${config.height}" ` +
      `viewBox="0 0 ${config.width} ${config.height}">${config.content}</svg>`,
  );

const TEAM: NormalizedMatchParticipant = {
  id: 'fcb',
  name: 'FC Berlin',
  code: 'FCB',
  subtitle: null,
  emblem: {
    defaultSrc: svg({
      width: 96,
      height: 96,
      content: '<path d="M48 8 84 20v28c0 20-16 34-36 42C28 82 12 68 12 48V20z" fill="#00b87a"/>',
    }),
  },
  seed: 1,
};

const GERMANY = svg({
  width: 60,
  height: 40,
  content:
    '<path d="M0 0h60v14H0z" fill="#111"/><path d="M0 13h60v14H0z" fill="#d00"/><path d="M0 27h60v13H0z" fill="#fc0"/>',
});

const PLAYER: NormalizedMatchParticipant = {
  id: 'kai',
  name: 'kai_10',
  code: 'KAI',
  subtitle: null,
  emblem: {
    defaultSrc: svg({
      width: 80,
      height: 120,
      content:
        '<path d="M0 0h80v120H0z" fill="#3a6ea5"/><circle cx="40" cy="52" r="18" fill="#f0c8a0"/>' +
        '<path d="M8 120c0-28 14-42 32-42s32 14 32 42z" fill="#123"/>',
    }),
  },
  seed: null,
  country: { code: 'DE', name: 'Germany', flag: { defaultSrc: GERMANY } },
};

const NATION: NormalizedMatchParticipant = {
  id: 'de',
  name: 'Germany',
  code: 'GER',
  subtitle: null,
  emblem: { defaultSrc: GERMANY },
  seed: null,
};
