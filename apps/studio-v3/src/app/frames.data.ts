export type FrameId = 'guided' | 'preview' | 'conversation';

export type FlowId = 'start' | 'startseite' | 'aenderungen';

export type FlowStep = {
  id: string;
  title: string;
  question: string;
  options: string[];
};

export type Flow = {
  id: FlowId;
  title: string;
  summary: string;
  steps: FlowStep[];
};

export type Product = {
  id: string;
  name: string;
  status: string;
};

export type Round = {
  label: string;
  variants: string[];
};

export const FRAMES: { id: FrameId; label: string }[] = [
  { id: 'guided', label: 'a · Geführt' },
  { id: 'preview', label: 'b · Vorschau' },
  { id: 'conversation', label: 'c · Gespräch' },
];

const step = (fields: Omit<FlowStep, 'options'> & { options?: string[] }): FlowStep => ({
  ...fields,
  options: fields.options ?? ['A', 'B', 'C'],
});

export const START_FLOW: Flow = {
  id: 'start',
  title: 'Start',
  summary: 'Vom ersten Satz bis zum fertigen Grundgerüst',
  steps: [
    step({
      id: 'start',
      title: 'Start',
      question: 'Worum geht es in deinem Produkt?',
      options: ['Beschreibung eingeben'],
    }),
    step({
      id: 'fragen',
      title: 'Ein paar Fragen',
      question: 'Wer nutzt es, und wo?',
      options: ['Vor allem am Handy', 'Vor allem am Desktop', 'Beides'],
    }),
    step({
      id: 'richtung',
      title: 'Richtung',
      question: 'Welche Richtung passt?',
      options: ['Ruhig', 'Kräftig', 'Verspielt'],
    }),
    step({ id: 'farben', title: 'Farben', question: 'Welche Farben?' }),
    step({ id: 'schrift', title: 'Schrift', question: 'Welche Schrift?' }),
    step({ id: 'logo', title: 'Logo', question: 'Welches Logo?' }),
    step({ id: 'form', title: 'Form', question: 'Wie rund, wie dicht?' }),
    step({ id: 'icons', title: 'Icons', question: 'Welche Icons?' }),
    step({ id: 'fertig', title: 'Fertig', question: 'Das Grundgerüst steht.', options: [] }),
  ],
};

export const FLOWS: Flow[] = [
  START_FLOW,
  {
    id: 'startseite',
    title: 'Startseite',
    summary: 'Die erste Seite aus dem Grundgerüst',
    steps: [
      step({ id: 'aufbau', title: 'Aufbau', question: 'Wie ist die Seite aufgebaut?' }),
      step({ id: 'inhalte', title: 'Inhalte', question: 'Was steht oben?' }),
      step({ id: 'feinschliff', title: 'Feinschliff', question: 'Welche Fassung nehmen wir?' }),
      step({ id: 'fertig', title: 'Fertig', question: 'Die Startseite steht.', options: [] }),
    ],
  },
  {
    id: 'aenderungen',
    title: 'Änderungen',
    summary: 'Etwas Bestehendes anders machen',
    steps: [
      step({ id: 'wunsch', title: 'Wunsch', question: 'Was soll sich ändern?', options: ['Wunsch eingeben'] }),
      step({ id: 'vorschlag', title: 'Vorschlag', question: 'Welcher Vorschlag passt?' }),
      step({
        id: 'vergleich',
        title: 'Vergleich',
        question: 'Vorher und nachher: übernehmen?',
        options: ['Übernehmen', 'Verwerfen'],
      }),
      step({ id: 'fertig', title: 'Fertig', question: 'Die Änderung ist übernommen.', options: [] }),
    ],
  },
];

export const PRODUCTS: Product[] = [
  { id: 'laufclub', name: 'Laufclub', status: 'Startseite in Arbeit' },
  { id: 'baeckerei', name: 'Bäckerei', status: 'Start fertig' },
  { id: 'werkstatt', name: 'Werkstatt', status: '2 Änderungen offen' },
];

export const PARTS: { group: string; items: string[] }[] = [
  { group: 'Seiten', items: ['Startseite', 'Über uns', 'Kontakt'] },
  { group: 'Bausteine', items: ['Kopfzeile', 'Karte', 'Fußzeile'] },
  { group: 'Grundlagen', items: ['Farben', 'Schrift', 'Logo', 'Form', 'Icons'] },
];

export const COMMENTS: { author: string; text: string }[] = [
  { author: 'Du', text: 'Die Kopfzeile wirkt zu schwer.' },
  { author: 'Agent', text: 'Runde 2 hat eine leichtere Kopfzeile.' },
];

export const roundsOf = (flowStep: FlowStep): Round[] =>
  flowStep.options.length < 2
    ? []
    : [
        { label: 'Runde 1', variants: flowStep.options.map((option) => `${flowStep.title} ${option}`) },
        { label: 'Runde 2', variants: [`${flowStep.title} B + C`, `${flowStep.title} B, leichter`] },
      ];

export const flowOf = (id: FlowId) => FLOWS.find((flow) => flow.id === id) ?? START_FLOW;
