export const MAX_SHOTS = 400;

/** Splits the views of a run into those that get a picture and those past `max`. */
export const splitViews = (views, max = MAX_SHOTS) => ({ judged: views.slice(0, max), unjudged: views.slice(max) });

const nameOf = (view) =>
  [
    view.part,
    view.sketch && `Sketch ${view.sketch}`,
    view.variant && `Variante ${view.variant}`,
    view.state && `Zustand ${view.state}`,
  ]
    .filter(Boolean)
    .join(' ');

/** The finding that keeps a run from passing while pictures were not judged; null when every view was judged. */
export const unjudgedFindingOf = (unjudged, max = MAX_SHOTS) =>
  unjudged.length === 0
    ? null
    : {
        seen: `${unjudged.length} Bilder nicht bewertet (Grenze ${max}): ${unjudged.map(nameOf).join('; ')}.`,
        cause: 'Der Lauf hat mehr Ansichten, als der Richter zeichnet; Befunde in diesen Bildern sind unsichtbar.',
      };
