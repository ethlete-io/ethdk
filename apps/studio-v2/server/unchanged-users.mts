import { type Pixels, samePixels } from './picture-compare.mts';

export type UserCrops = { part: string; crops: { before: Pixels | null; after: Pixels | null }[] };

/** The users whose crop looks the same before and after at every width; a user without a crop at some width stays. */
export const foldedUsersOf = (users: UserCrops[]) =>
  users
    .filter(
      ({ crops }) =>
        crops.length > 0 && crops.every(({ before, after }) => !!before && !!after && samePixels(before, after)),
    )
    .map(({ part }) => part);
