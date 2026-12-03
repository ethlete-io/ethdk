import { booleanAttribute, Component, computed, input, numberAttribute, ViewEncapsulation } from '@angular/core';
import {
  BracketDataSource,
  PlaceholderBracketShape,
  SWISS_BRACKET_ROUND_TYPE,
  TOURNAMENT_MODE,
} from '@ethlete/components/bracket';
import { SCROLLABLE_IMPORTS, SCROLLABLE_NAVIGATION_IMPORTS } from '../../scrollable/scrollable.imports';
import { BRACKET_DEFAULT_CARDS } from '../bracket-default-cards';
import { BRACKET_DENSITY, BracketDensity } from '../bracket-density';
import { BracketSkeletonComponent } from '../bracket-skeleton.component';
import { BracketComponent } from '../bracket.component';
import { BRACKET_DEFAULTS, provideBracketConfig } from '../bracket.config';
import { doubleEliminationBracketLayout, singleEliminationBracketLayout, swissBracketLayout } from '../layouts';
import { demoMatchNormalizer } from './demo-match-normalizer';
import { ET_DUMMY_DATA_SWISS_NO_ELIMINATION } from './dummy-data/ET_DUMMY_DATA_SWISS_NO_ELIMINATION';
import { generateDoubleEliminationBracket, generateSingleEliminationBracket } from './generate-bracket';

type SkeletonMode = PlaceholderBracketShape['mode'];

@Component({
  selector: 'et-sb-bracket-skeleton',
  template: `
    <et-scrollable [etScrollableButtons]="{ sticky: true }">
      @if (loaded()) {
        <et-bracket
          [source]="source()"
          [density]="density()"
          [showSectionTitles]="showSectionTitles()"
          [showContinueElement]="showContinueElement()"
          [finalColumnWidth]="finalColumnWidth()"
          [finalMatchHeight]="finalMatchHeight()"
          [finalMatchComponent]="useRegularFinalMatch() ? REGULAR_MATCH_COMPONENT : undefined"
          [matchNormalizer]="MATCH_NORMALIZER"
        />
      } @else {
        <et-bracket-skeleton
          [shape]="shape()"
          [density]="density()"
          [showSectionTitles]="showSectionTitles()"
          [showContinueElement]="showContinueElement()"
          [finalColumnWidth]="finalColumnWidth()"
          [finalMatchHeight]="finalMatchHeight()"
          [useRegularFinalMatch]="useRegularFinalMatch()"
          [animated]="animated()"
        />
      }
    </et-scrollable>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BracketComponent, BracketSkeletonComponent, ...SCROLLABLE_IMPORTS, ...SCROLLABLE_NAVIGATION_IMPORTS],
  providers: [
    provideBracketConfig({
      layouts: [singleEliminationBracketLayout(), doubleEliminationBracketLayout(), swissBracketLayout()],
      ...BRACKET_DEFAULT_CARDS,
    }),
  ],
})
export class StorybookBracketSkeletonComponent {
  public mode = input<SkeletonMode>(TOURNAMENT_MODE.SINGLE_ELIMINATION);
  public participantCount = input(8, { transform: numberAttribute });
  public density = input<BracketDensity>(BRACKET_DENSITY.DEFAULT);
  public animated = input(true, { transform: booleanAttribute });
  public showSectionTitles = input(false, { transform: booleanAttribute });
  public showContinueElement = input(false, { transform: booleanAttribute });
  public useRegularFinalMatch = input(false, { transform: booleanAttribute });
  public includeFinal = input(true, { transform: booleanAttribute });

  /** Swaps in the real bracket of the same shape, to check that nothing moves. */
  public loaded = input(false, { transform: booleanAttribute });

  protected finalColumnWidth = computed(() => (this.useRegularFinalMatch() ? BRACKET_DEFAULTS.columnWidth : undefined));
  protected finalMatchHeight = computed(() => (this.useRegularFinalMatch() ? BRACKET_DEFAULTS.matchHeight : undefined));

  protected shape = computed<PlaceholderBracketShape>(() => {
    const mode = this.mode();
    const participantCount = this.participantCount();

    switch (mode) {
      case TOURNAMENT_MODE.SWISS:
        return { mode, participantCount: (SWISS_ROUNDS[0]?.length ?? 0) * 2, roundCount: SWISS_ROUNDS.length };
      case TOURNAMENT_MODE.DOUBLE_ELIMINATION:
        return { mode, participantCount, includeFinal: this.includeFinal() };
      case TOURNAMENT_MODE.SINGLE_ELIMINATION:
        return { mode, participantCount };
    }
  });

  protected source = computed(() => {
    const shape = this.shape();

    switch (shape.mode) {
      case TOURNAMENT_MODE.SWISS:
        return SWISS_SOURCE;
      case TOURNAMENT_MODE.DOUBLE_ELIMINATION:
        return generateDoubleEliminationBracket(shape);
      case TOURNAMENT_MODE.SINGLE_ELIMINATION:
        return generateSingleEliminationBracket(shape.participantCount);
    }
  });

  protected readonly MATCH_NORMALIZER = demoMatchNormalizer;
  protected readonly REGULAR_MATCH_COMPONENT = BRACKET_DEFAULT_CARDS.matchComponent;
}

// In the first four rounds of this fixture, all pairings fit within their record groups.
const SWISS_ROUNDS = ET_DUMMY_DATA_SWISS_NO_ELIMINATION.slice(0, 4);

const SWISS_SOURCE: BracketDataSource<null, null> = {
  mode: TOURNAMENT_MODE.SWISS,
  rounds: SWISS_ROUNDS.map((_, index) => ({
    id: `r${index}`,
    type: SWISS_BRACKET_ROUND_TYPE.SWISS,
    name: `Round ${index + 1}`,
    data: null,
  })),
  matches: SWISS_ROUNDS.flatMap((matches, index) =>
    matches.map(([id, home, away, winner]) => ({
      id,
      roundId: `r${index}`,
      home,
      away,
      winner,
      status: 'completed',
      data: null,
    })),
  ),
};
