import { layoutRoundFixtureData } from './layout-round.mjs';

/** A section round fixture folder as one object: `note`, `replies` and `replace` of the round and its `alternatives`, each with its file name as `id`. */
export const sectionRoundFixture = (name) => {
  const alternatives = layoutRoundFixtureData(name).map(({ id, data }) => ({ id, ...data }));
  const named = alternatives.find((alternative) => alternative.recommended) ?? alternatives[0];

  return {
    ...(alternatives.some((alternative) => alternative.replace) ? { replace: true } : {}),
    ...(named.note ? { note: named.note } : {}),
    ...(named.replies ? { replies: named.replies } : {}),
    alternatives: alternatives.map((alternative) => {
      const copy = { ...alternative };
      for (const key of ['replace', 'note', 'replies']) delete copy[key];

      return copy;
    }),
  };
};

/** The alternative files (`[{ id, text }]`) of a round object as `sectionRoundFixture` returns it; the round's `note` and `replies` go into the recommended one. */
export const sectionRoundFilesOf = ({ note, replies, replace, alternatives }) => {
  const named = alternatives.find((alternative) => alternative.recommended) ?? alternatives[0];

  return alternatives.map(({ id, ...alternative }) => ({
    id,
    text: JSON.stringify({
      ...alternative,
      ...(replace ? { replace: true } : {}),
      ...(id === named.id ? { ...(note ? { note } : {}), ...(replies ? { replies } : {}) } : {}),
    }),
  }));
};
