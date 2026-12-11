import { describe, expect, it } from 'vitest';
import { literalSurfaceThemesOf, surfaceRenamesOf, surfaceThemeNameOf, withSurfaceNames } from './surface-names';

describe('surface names', () => {
  it('names a level after its type and elevation, as the SDK themes do', () => {
    expect([-2, -1, 0, 1, 2, 3].map((elevation) => surfaceThemeNameOf({ type: 'dark', elevation }))).toEqual([
      'dark-sunken-2',
      'dark-sunken',
      'dark',
      'dark-elevated',
      'dark-elevated-2',
      'dark-elevated-3',
    ]);
  });

  it('renames only themes off the scheme, and none whose level another theme of the type shares', () => {
    expect(
      surfaceRenamesOf([
        { name: 'page', type: 'light', elevation: 0 },
        { name: 'light-elevated', type: 'light', elevation: 1 },
        { name: 'a', type: 'dark', elevation: 0 },
        { name: 'b', type: 'dark', elevation: 0 },
      ]),
    ).toEqual([{ name: 'page', type: 'light', elevation: 0, to: 'light' }]);
  });

  it('renames the theme literals and every use of a name, also a swap, and leaves other text alone', () => {
    const themes = `export const surfaceThemes = [
  { name: 'card', type: 'light', elevation: 0, background: '1 1 1' },
  { name: 'light', type: 'light', elevation: -1, background: '2 2 2' },
];`;
    const renames = surfaceRenamesOf(literalSurfaceThemesOf(themes));

    expect(renames.map(({ name, to }) => [name, to])).toEqual([
      ['card', 'light'],
      ['light', 'light-sunken'],
    ]);
    expect(withSurfaceNames(themes, renames)).toContain(`{ name: 'light', type: 'light', elevation: 0`);
    expect(withSurfaceNames(themes, renames)).toContain(`{ name: 'light-sunken', type: 'light', elevation: -1`);

    const user = `template: \`<div class="card et-surface--card" etProvideSurface="card"></div>
<p [etProvideSurface]="'light'"></p><et-menu etMenuSurface="card" /><x-box surface="card" />
<i class="et-surface--card-x"></i>\`, styles: '.card { color: red }'`;

    expect(withSurfaceNames(user, renames))
      .toBe(`template: \`<div class="card et-surface--light" etProvideSurface="light"></div>
<p [etProvideSurface]="'light-sunken'"></p><et-menu etMenuSurface="light" /><x-box surface="light" />
<i class="et-surface--card-x"></i>\`, styles: '.card { color: red }'`);
  });
});
