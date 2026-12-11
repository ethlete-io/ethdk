import { describe, expect, it } from 'vitest';
import { pageOfPath } from './page-paths';

describe('pageOfPath', () => {
  it('opens the page of its name, / opens pages/start, a declared route wins', () => {
    const pages = [
      { part: 'pages/start' },
      { part: 'pages/kontakt' },
      { part: 'pages/leistungen', route: '/preise' },
      { part: 'components/site-header' },
    ];

    expect(pageOfPath('/', pages)?.part).toBe('pages/start');
    expect(pageOfPath('/kontakt', pages)?.part).toBe('pages/kontakt');
    expect(pageOfPath('/kontakt/', pages)?.part).toBe('pages/kontakt');
    expect(pageOfPath('/preise', pages)?.part).toBe('pages/leistungen');
    expect(pageOfPath('/leistungen', pages)).toBeNull();
    expect(pageOfPath('/impressum', pages)).toBeNull();
    expect(pageOfPath('/site-header', pages)).toBeNull();
  });
});
