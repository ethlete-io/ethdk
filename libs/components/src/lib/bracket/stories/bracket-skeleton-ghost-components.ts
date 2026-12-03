import { Component, input, ViewEncapsulation } from '@angular/core';
import { BracketGridSection, BracketMatch, BracketRound, BracketRoundSwissGroup } from '@ethlete/components/bracket';
import { SkeletonItemComponent } from '../../skeleton/skeleton-item.component';

@Component({
  selector: 'et-sb-bracket-match-ghost',
  template: `
    @for (side of SIDES; track side) {
      <div class="grid grid-cols-[24px_minmax(0,1fr)_20px] items-center gap-[8px]">
        <et-skeleton-item [style.--et-skeleton-size.px]="24" shape="circle" />
        <et-skeleton-item class="max-w-[96px]" shape="text" />
        <et-skeleton-item shape="text" />
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [SkeletonItemComponent],
  host: {
    class:
      'grid h-full content-center gap-[6px] rounded-[8px] border border-(--et-surface-border) bg-(--et-surface-background) px-[10px]',
  },
})
export class StorybookBracketMatchGhostComponent {
  public bracketRound = input.required<BracketRound<null, null>>();
  public bracketMatch = input.required<BracketMatch<null, null>>();
  public bracketRoundSwissGroup = input.required<BracketRoundSwissGroup<null, null> | null>();

  protected readonly SIDES = ['home', 'away'] as const;
}

@Component({
  selector: 'et-sb-bracket-section-title-ghost',
  template: `<et-skeleton-item class="w-[112px] text-[16px]" shape="text" />`,
  encapsulation: ViewEncapsulation.None,
  imports: [SkeletonItemComponent],
  host: {
    class: 'flex h-full items-center',
  },
})
export class StorybookBracketSectionTitleGhostComponent {
  public bracketSection = input.required<BracketGridSection<null, null>>();
}
