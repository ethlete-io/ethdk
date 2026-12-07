import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideColorThemesWithTailwind4 } from '@ethlete/core';
import { MigrationCounts } from '../../../host/design';
import { THEMES } from '../../../themes';
import { MigrationCountsComponent } from './migration-counts.component';

const PAGE = (page: string, went: MigrationCounts['went']): MigrationCounts => ({
  page,
  today: went.length,
  switches: went.filter(({ to }) => to?.kind === 'switch').length,
  subParts: went.filter(({ to }) => to?.kind === 'sub-part').length,
  checker: went.filter(({ to }) => to?.kind === 'checker').length,
  unsorted: went.filter(({ to }) => to === null).length,
  went,
});

const render = async (counts: MigrationCounts[]) => {
  TestBed.configureTestingModule({
    providers: [provideZonelessChangeDetection(), ...provideColorThemesWithTailwind4(THEMES)],
  });

  const fixture = TestBed.createComponent(MigrationCountsComponent);

  fixture.componentRef.setInput('counts', counts);
  await fixture.whenStable();

  return fixture.nativeElement as HTMLElement;
};

const textOf = (element: Element) => element.textContent?.replace(/\s+/g, ' ').trim();

describe('MigrationCountsComponent', () => {
  it('draws one block per page and leaves the unsorted parts out of a sorted counts line', async () => {
    const root = await render([
      PAGE('pages/home', [{ drawing: 'hero', to: { kind: 'switch', name: 'mode', value: 'hero' } }]),
      PAGE('pages/a-very-long-page-name-for-the-settings-of-the-player', [
        { drawing: 'open', to: null },
        { drawing: 'closed', to: null },
      ]),
    ]);
    const pages = [...root.querySelectorAll('[data-mc-page]')];

    expect(pages.map((page) => textOf(page.querySelectorAll('p')[1] as Element))).toEqual([
      'Neu 1, 1 Schalter',
      'Neu 1, 0 Schalter, 2 nicht sortiert',
    ]);
    expect([...(pages[0]?.querySelectorAll('p:first-child span') ?? [])].map(textOf)).toEqual([
      'pages/home',
      'Heute 1 Zeichnung',
    ]);
    expect([...(pages[1]?.querySelectorAll('dt, dd') ?? [])].map(textOf)).toEqual([
      'open',
      'noch nicht sortiert',
      'closed',
      'noch nicht sortiert',
    ]);
  });

  it('gives every page the term column of the longest drawing name', async () => {
    const root = await render([
      PAGE('pages/home', [{ drawing: 'hero', to: null }]),
      PAGE('pages/player', [{ drawing: 'settings-open', to: null }]),
    ]);
    const widths = [...root.querySelectorAll<HTMLElement>('[data-mc-went]')].map((list) =>
      list.style.getPropertyValue('--et-description-list-term-min-width'),
    );

    expect(widths).toEqual(['13ch', '13ch']);
  });

  it('draws nothing without a migrated page', async () => {
    const root = await render([]);

    expect(root.querySelector('[data-mc-page]')).toBeNull();
  });
});
