export const FARN_PRODUCT = 'farn';

export const FARN_PART = 'quantity-stepper';

export const FARN_OPEN_POINTS_COUNT = 48;

export const FARN_HOLD_REASON = `Wartet auf Freigabe: ${FARN_PART}`;

export const FARN_TREE = {
  layers: [
    { title: 'Foundations', open: false, parts: [] },
    {
      title: 'Components',
      open: true,
      parts: [
        { name: 'shop-bar', leaf: true },
        { name: 'product-card' },
        { name: 'pot-picker', warns: true },
        { name: FARN_PART, selected: true, states: [{ name: 'grid' }, { name: 'stepper' }] },
      ],
    },
    { title: 'Elements', open: false, parts: [] },
    { title: 'Pages', open: false, parts: [] },
  ],
};

export const AGENT_REPORT = 'Variante b: Zustände für leere Liste und langen Namen';

export const AGENT_REPORT_LONG =
  'Variante c: Kopfzeile mit Suchfeld, Filter-Chips und Sortierung; prüfe den Umbruch bei 320 px und den Fokusring im Suchfeld';

export const BUILD_READY_REASONS = {
  label: 'Gründe',
  items: [
    { group: 'Offene Punkte', text: '2 offene Kommentare' },
    { group: 'Regeln', text: 'Fokusring fehlt im Zustand xs' },
  ],
};

export const UNCHANGED_VARIANTS = 'Unverändert: Variante b, Variante c';
