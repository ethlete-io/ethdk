export const OVERLAP = -24;
export const SECTION_CSS =
  ':host { display: block; min-height: 100px; padding: 8px; box-sizing: border-box; background: #eff3fb; border: 1px solid #8797aa; }';

export const SPACING_PAGES = [
  {
    name: 'tischlerei',
    sections: ['auftakt', 'werke', 'leistungen', 'fragen'],
    labels: ['Auftakt', 'Arbeiten', 'Leistungen', 'Fragen'],
    moveAt: 1,
    delta: -1,
  },
  {
    name: 'lagerleitstand',
    sections: ['werkzeuge', 'kennzahlen', 'auftraege', 'einzelheit'],
    labels: ['Werkzeugleiste', 'Kennzahlen', 'Aufträge', 'Einzelheit'],
    moveAt: 2,
    delta: 1,
  },
];

export const spacingPageOf = ({ sections, labels }, prefix = '') => {
  const ids = sections.map((id) => prefix + id);
  const [, left, right] = ids;
  const css = SECTION_CSS.replace(':host', '[data-section]');
  const pair = `[data-section="${left}"] + [data-section="${right}"]`;
  const rule = `${pair} { --pair-offset: ${OVERLAP}px; margin-block-start: var(--pair-offset); }`;

  return {
    ids,
    left,
    right,
    html: ids
      .map(
        (id, index) =>
          `<section data-section="${id}" data-name="${labels[index]}"><strong>${labels[index]}</strong></section>`,
      )
      .join('\n'),
    css: `${css}\n${rule}`,
    rule,
  };
};
