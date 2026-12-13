import { describe, expect, it } from 'vitest';
import { surfaceRenamesOf, surfaceThemeNameOf } from './surface-names';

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
});
