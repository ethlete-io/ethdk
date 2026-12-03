import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import '../../test-helpers';
import { mountControl } from '../testing/control-driver';
import { directiveAt, query, queryAll, textOf } from '../testing/driver-core';
import { PlaceholderBracketShape } from '@ethlete/components/bracket';
import { BRACKET_DEFAULT_CARDS } from './bracket-default-cards';
import { BracketSkeletonComponent } from './bracket-skeleton.component';
import { BracketComponent } from './bracket.component';
import { BracketConfig, provideBracketConfig } from './bracket.config';
import { swissBracketLayout } from './layouts/swiss/swiss-bracket-layout';
import { testBracketLayouts } from './testing/bracket-driver';

@Component({
  template: `
    <et-bracket-skeleton
      [shape]="shape()"
      [layouts]="layouts"
      [loadingAllyText]="loadingAllyText()"
      [columnWidth]="columnWidth()"
      [swissGroupPadding]="swissGroupPadding()"
      [swissGroupBorderWidth]="swissGroupBorderWidth()"
      [showContinueElement]="showContinueElement()"
      [useRegularFinalMatch]="useRegularFinalMatch()"
    />
  `,
  imports: [BracketSkeletonComponent],
})
class BracketSkeletonTestHost {
  public readonly layouts = [...testBracketLayouts, swissBracketLayout()];
  public readonly shape = signal<PlaceholderBracketShape>({ mode: 'single-elimination', participantCount: 8 });
  public readonly loadingAllyText = signal<string | null>(null);
  public readonly columnWidth = signal<number | undefined>(undefined);
  public readonly swissGroupPadding = signal<number | undefined>(undefined);
  public readonly swissGroupBorderWidth = signal<number | undefined>(undefined);
  public readonly showContinueElement = signal<boolean | undefined>(undefined);
  public readonly useRegularFinalMatch = signal(false);
}

const mountBracketSkeleton = (config: BracketConfig = {}) => {
  TestBed.resetTestingModule();

  const fixture = mountControl(BracketSkeletonTestHost, [provideBracketConfig(config)]);

  return {
    fixture,
    host: fixture.componentInstance,
    bracket: () => directiveAt(fixture, BracketComponent, 'et-bracket'),
    matchCells: () => queryAll(fixture, '.et-bracket-element--match'),
    detectChanges: () => fixture.detectChanges(),
  };
};

describe('BracketSkeletonComponent', () => {
  it('draws a skeleton card in every cell without any registered cards', () => {
    const driver = mountBracketSkeleton();

    expect(driver.matchCells()).toHaveLength(7);
    expect(queryAll(driver.fixture, '.et-bracket-element--match .et-bracket-skeleton-match')).toHaveLength(7);
    expect(queryAll(driver.fixture, '.et-bracket-skeleton-final-match')).toHaveLength(1);
    expect(queryAll(driver.fixture, '.et-bracket-element--header .et-bracket-skeleton-round-header')).toHaveLength(3);
  });

  it('follows a new shape', () => {
    const driver = mountBracketSkeleton();

    driver.host.shape.set({ mode: 'double-elimination', participantCount: 8 });
    driver.detectChanges();

    expect(driver.matchCells()).toHaveLength(15);
  });

  it('draws its own bone in every enabled section title slot', () => {
    const driver = mountBracketSkeleton({
      showSectionTitles: true,
      sectionTitleComponent: BRACKET_DEFAULT_CARDS.sectionTitleComponent,
    });

    driver.host.shape.set({ mode: 'double-elimination', participantCount: 8 });
    driver.detectChanges();

    const titles = queryAll(driver.fixture, '.et-bracket-section-title');

    expect(titles.map((title) => title.dataset['section'])).toEqual(['upper', 'lower', 'finals']);
    expect(titles.map((title) => title.style.height)).toEqual(['40px', '40px', '40px']);
    expect(
      driver
        .bracket()
        .sectionTitles()
        .map(({ dimensions, titleDimensions }) => dimensions.top - titleDimensions.top - titleDimensions.height),
    ).toEqual([12, 12, 12]);
    for (const title of titles) {
      expect(title.querySelector('et-bracket-skeleton-section-title et-skeleton-item')).not.toBeNull();
      expect(title.querySelector('et-bracket-default-section-title')).toBeNull();
    }
  });

  it('draws a regular match bone in the final only when requested', () => {
    const driver = mountBracketSkeleton({ matchHeight: 82, finalMatchHeight: 82 });
    const final = () => query(driver.fixture, '[data-match-id="final-m0"]');

    expect(final()?.querySelector('et-bracket-skeleton-final-match')).toBeTruthy();

    driver.host.useRegularFinalMatch.set(true);
    driver.detectChanges();

    expect(final()?.querySelectorAll('et-bracket-skeleton-match et-skeleton-item')).toHaveLength(2);
    expect(final()?.querySelector('et-bracket-skeleton-final-match')).toBeNull();
  });

  it('draws a skeleton header and match cards for each Swiss record group', () => {
    const driver = mountBracketSkeleton();

    driver.host.shape.set({ mode: 'swiss', participantCount: 8, roundCount: 3 });
    driver.host.swissGroupPadding.set(8);
    driver.host.swissGroupBorderWidth.set(3);
    driver.detectChanges();

    expect(queryAll(driver.fixture, '.et-bracket-element--header .et-bracket-skeleton-round-header')).toHaveLength(6);
    expect(queryAll(driver.fixture, '.et-bracket-element--match .et-bracket-skeleton-match')).toHaveLength(12);
    expect(driver.bracket().settings().swissGroupPadding).toBe(8);
    expect(driver.bracket().settings().swissGroupBorderWidth).toBe(3);
  });

  it('announces the wait once and hides the drawing from assistive tech', () => {
    const driver = mountBracketSkeleton();

    expect(query(driver.fixture, 'et-skeleton')?.getAttribute('role')).toBe('status');
    expect(textOf(query(driver.fixture, '.et-skeleton-ally-text'))).toBe('Loading…');
    expect(query(driver.fixture, 'et-bracket')?.getAttribute('aria-hidden')).toBe('true');

    driver.host.loadingAllyText.set('Loading the bracket');
    driver.detectChanges();

    expect(textOf(query(driver.fixture, '.et-skeleton-ally-text'))).toBe('Loading the bracket');
  });

  it('keeps journey highlight off', () => {
    const driver = mountBracketSkeleton();

    expect(driver.bracket().settings().disableJourneyHighlight).toBe(true);
  });

  it('draws a skeleton continue card only when the continue element is on', () => {
    const driver = mountBracketSkeleton();

    expect(queryAll(driver.fixture, '.et-bracket-skeleton-continue')).toHaveLength(0);

    driver.host.shape.set({ mode: 'double-elimination', participantCount: 8, includeFinal: false });
    driver.host.showContinueElement.set(true);
    driver.detectChanges();

    expect(driver.bracket().settings().showContinueElement).toBe(true);
    expect(queryAll(driver.fixture, '.et-bracket-skeleton-continue').length).toBeGreaterThan(0);
  });

  it('forwards the layout inputs to the bracket it draws', () => {
    const driver = mountBracketSkeleton();

    driver.host.columnWidth.set(180);
    driver.detectChanges();

    expect(driver.bracket().settings().columnWidth).toBe(180);
    expect(driver.matchCells()[0]?.style.width).toBe('180px');
  });
});
