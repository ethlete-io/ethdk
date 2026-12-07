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
  it('draws one block per page with where each drawing went as words and the drawing name below unless the words name it', async () => {
    const root = await render([
      PAGE('pages/home', [{ drawing: 'hero', to: { kind: 'switch', name: 'mode', value: 'hero' } }]),
      PAGE('pages/a-very-long-page-name-for-the-settings-of-the-player', [
        { drawing: 'open', to: { kind: 'sub-part', part: 'components/player-panel' } },
        { drawing: 'closed', to: null },
        { drawing: 'muted', to: { kind: 'checker' } },
      ]),
    ]);
    const pages = [...root.querySelectorAll('[data-mc-page]')];

    expect(pages.map((page) => textOf(page.querySelector('[data-mc-line]') as Element))).toEqual([
      'pages/homeHeute 1 Zeichnung, danach 1 Zeichnung',
      'pages/a-very-long-page-name-for-the-settings-of-the-playerHeute 3 Zeichnungen, danach 1 Zeichnung',
    ]);
    expect([...(pages[0]?.querySelectorAll('dt, dd') ?? [])].map(textOf)).toEqual(['Schalter mode auf hero', '']);
    expect([...(pages[1]?.querySelectorAll('dt, dd') ?? [])].map(textOf)).toEqual([
      'Unterteil components/player-panel',
      'open',
      'noch nicht sortiert',
      'closed',
      'an den Checker',
      'muted',
    ]);
    expect(root.textContent).not.toContain('=');
  });

  it('draws nothing without a migrated page', async () => {
    const root = await render([]);

    expect(root.querySelector('[data-mc-page]')).toBeNull();
  });
});
