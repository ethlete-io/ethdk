import { reflectComponentType, Type } from '@angular/core';

// An icon foundation also owns each icon that resolves to nothing: its rename or removal must keep the crop on that element.
const LOST_ICON = '.et-icon:empty';

export const ownPartSelectorOf = (types: Type<unknown>[], icons: string[]) =>
  [
    ...types.map((type) => reflectComponentType(type)?.selector ?? ''),
    ...icons.map((name) => `.et-icon--${CSS.escape(name)}`),
    ...(icons.length ? [LOST_ICON] : []),
  ]
    .filter(Boolean)
    .join(',');
