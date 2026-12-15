import { notesOf } from './sketch-actions.mts';

const STUDIO_UI_LANGUAGE = 'German';

const MARKERS: Record<string, RegExp> = {
  German:
    /\b(?:und|nicht|aber|das|die|der|ist|ein|eine|mit|auf|zu|f[üu]r|bitte|noch|etwas|mehr|weniger|gef[äa]llt|sch[öo]n|gut)\b|[äöüß]/giu,
  English: /\b(?:and|not|but|the|is|a|an|with|on|to|for|please|still|some|more|less|like|nice|good|too|this|that)\b/giu,
};

const languageOfText = (text: string) => {
  let best: string | null = null;
  let bestCount = 0;

  for (const [language, marker] of Object.entries(MARKERS)) {
    const count = text.match(marker)?.length ?? 0;

    if (count > bestCount) [best, bestCount] = [language, count];
    else if (count === bestCount) best = null;
  }

  return best;
};

/** The language the user writes their notes in, newest note first; Studio's UI language when no note tells. */
export const userLanguageOf = (designRoot: string, products: string[]) => {
  const notes = products
    .flatMap((product) => notesOf(designRoot, product))
    .filter(({ note }) => note.by !== 'studio')
    .sort((a, b) => b.id.localeCompare(a.id));

  for (const { note } of notes) {
    const language = languageOfText(note.text ?? '');

    if (language) return { language, from: 'notes' as const };
  }

  return { language: STUDIO_UI_LANGUAGE, from: 'studio' as const };
};

export const userLanguageLineOf = (designRoot: string, products: string[]) => {
  const { language, from } = userLanguageOf(designRoot, products);
  const source =
    from === 'notes' ? "the language of the user's notes" : "Studio's language; the user wrote no note yet";

  return `Language: write every text the user reads (descriptions, costs, notes, answers, and your replies in this chat, also short progress lines) in ${language} (${source}).`;
};
