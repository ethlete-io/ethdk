import { RegisteredSurfaceThemeName } from '@ethlete/core';
export type MoodId = 'frisch' | 'klar' | 'ruhig';

export type Mood = {
  id: MoodId;
  name: string;
  why: string;
  surface: RegisteredSurfaceThemeName;
  cardSurface: RegisteredSurfaceThemeName;
  headingFont: string;
  bodyFont: string;
};

export const MOODS: Mood[] = [
  {
    id: 'frisch',
    name: 'Frisch & verspielt',
    why: 'Familien mit Kindern: helle Farben und eine runde Schrift wirken freundlich und nicht medizinisch.',
    surface: 'frisch',
    cardSurface: 'frisch-card',
    headingFont: 'font-frisch',
    bodyFont: 'font-frisch',
  },
  {
    id: 'klar',
    name: 'Klar & vertrauenswürdig',
    why: 'Wirkt wie eine Zahnarztpraxis: sachlich und glaubwürdig, aber weniger nahbar.',
    surface: 'klar',
    cardSurface: 'klar-card',
    headingFont: 'font-klar',
    bodyFont: 'font-klar',
  },
  {
    id: 'ruhig',
    name: 'Natürlich & ruhig',
    why: 'Passt zu „ohne Mikroplastik“: ruhig, nachhaltig, etwas hochwertiger.',
    surface: 'ruhig',
    cardSurface: 'ruhig-card',
    headingFont: 'font-ruhig',
    bodyFont: 'font-klar',
  },
];

export const MOOD_IDS = MOODS.map((mood) => mood.id);

export const moodById = (id: string) => MOODS.find((mood) => mood.id === id) ?? (MOODS[0] as Mood);

export type GuideStep = 'start' | 'fragen' | 'richtung';

export const GUIDE_STEPS: { id: GuideStep; name: string; next: string }[] = [
  { id: 'start', name: 'Start', next: 'Los geht’s' },
  { id: 'fragen', name: 'Ein paar Fragen', next: 'Weiter' },
  { id: 'richtung', name: 'Richtung', next: '' },
];

export type StartCase = { id: string; name: string; hint: string; active: boolean };

export const START_CASES: StartCase[] = [
  { id: 'nichts', name: 'Noch nichts', hint: 'Wir fangen bei null an.', active: true },
  { id: 'logo', name: 'Ein Logo', hint: 'Farben und Schrift leiten wir daraus ab.', active: false },
  {
    id: 'figma',
    name: 'Einen Figma-Stand',
    hint: 'Wir übernehmen ihn und zeigen, was nicht sauber ist.',
    active: false,
  },
];

export const START_WHY =
  'Ohne Logo und Figma-Stand baut Studio Farben, Schrift und Logo mit dir Schritt für Schritt auf.';

export const AUDIENCES: { id: string; name: string; mood: MoodId }[] = [
  { id: 'familien', name: 'Familien mit Kindern', mood: 'frisch' },
  { id: 'bewusst', name: 'Leute, die auf Zutaten achten', mood: 'ruhig' },
  { id: 'praxen', name: 'Zahnarztpraxen', mood: 'klar' },
  { id: 'offen', name: 'Weiß ich nicht', mood: 'frisch' },
];

export const NO_FEELING = 'offen';
export const NO_AUDIENCE = 'offen';

export const recommendMood = (audiences: string[], feelings: string[]): Mood => {
  const votes = new Map<MoodId, number>();
  const vote = (id: MoodId) => votes.set(id, (votes.get(id) ?? 0) + 1);

  for (const feeling of feelings) {
    if (feeling !== NO_FEELING) vote(moodById(feeling).id);
  }
  for (const audience of audiences) {
    const mood = AUDIENCES.find((option) => option.id === audience)?.mood;
    if (mood && audience !== NO_AUDIENCE) vote(mood);
  }

  const top = Math.max(0, ...votes.values());
  if (!top) return moodById('frisch');

  const tied = [...votes].filter(([, count]) => count === top).map(([id]) => id);
  const firstFelt = feelings.map((feeling) => moodById(feeling).id).find((id) => tied.includes(id));

  return moodById(firstFelt ?? (tied.includes('frisch') ? 'frisch' : (tied[0] as MoodId)));
};

export const SAMPLE_BRAND = {
  name: 'Frischling',
  idea: 'Eine Website für meine Zahnpasta-Marke Frischling',
  nav: ['Produkte', 'Über uns', 'Shop'],
  headline: 'Putzen, das nach mehr schmeckt.',
  lead: 'Zahnpasta ohne Mikroplastik, mit Minze aus Bayern.',
  action: 'Jetzt entdecken',
  cards: [
    { title: 'Ohne Mikroplastik', text: 'Nur Zutaten, die du aussprechen kannst.' },
    { title: 'Bayerische Minze', text: 'Angebaut 40 km von unserer Abfüllung.' },
    { title: 'Zahnärztlich geprüft', text: 'Mit Fluorid, für die ganze Familie.' },
  ],
};
