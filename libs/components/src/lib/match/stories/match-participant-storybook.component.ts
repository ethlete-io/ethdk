import { Component, ViewEncapsulation, input } from '@angular/core';
import { ProvideSurfaceDirective } from '@ethlete/core';
import { MATCH_CARD_IMPORTS } from '../match.imports';
import { NormalizedMatchParticipant } from '../match.types';

@Component({
  selector: 'et-sb-match-participant',
  template: `
    <div [etProvideSurface]="surface()" class="flex flex-col items-start gap-6 p-8 font-sans">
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
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [MATCH_CARD_IMPORTS, ProvideSurfaceDirective],
})
export class MatchParticipantStorybookComponent {
  public surface = input('dark');

  protected readonly TEAM = TEAM;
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
