import { checkedPrincipleOf, checkedProposalOf } from './principles.mjs';
import { isPageId } from './page.mjs';
import { GUIDE_STEPS as NAMED_STEPS } from '../src/app/studio-state.ts';

export const GUIDE_STEPS = NAMED_STEPS.map(({ id }) => id);

/** The later of two guide steps; null counts as before every step. */
export const laterStepOf = (a, b) => (GUIDE_STEPS.indexOf(a) >= GUIDE_STEPS.indexOf(b) ? a : b);

const isText = (value) => typeof value === 'string' && value.trim() !== '';

const pictureSetOf = ({ picturesFor, text, step, questions }) => {
  const wording = text ?? questions?.[0]?.text;
  if (step !== 'startseite' || !isPageId(picturesFor) || !isText(wording)) {
    throw new Error('Eine Bilderfrage braucht "step": "startseite", eine Seiten-id in "picturesFor" und "text"');
  }

  return {
    step,
    picturesFor,
    questions: [
      {
        id: `pictures:${picturesFor}`,
        text: wording,
        options: [
          { id: 'add', label: 'Mit Bildern weiter' },
          { id: 'skip', label: 'Ohne Bilder weiter' },
        ],
        recommended: [],
        why: '',
        choice: 'single',
        freeText: false,
      },
    ],
  };
};

const optionOf = (option, index) => {
  if (!option || !isText(option.id) || !isText(option.label)) {
    throw new Error(`Antwort ${index + 1} braucht "id" und "label"`);
  }

  return { id: option.id, label: option.label, ...(option.alone === true ? { alone: true } : {}) };
};

const PICTURED_ID = 'pictured';

/** The open question every product gets; Studio words it, so nothing in it steers the answer. */
const PICTURED_QUESTION = {
  id: PICTURED_ID,
  text: 'Wie stellst du es dir vor?',
  options: [],
  recommended: [],
  why: '',
  choice: 'single',
  freeText: true,
};

/** What the person pictures, as they typed it, from the `answers` of `start/answers.json`; null when they skipped it. */
export const picturedWordsOf = (answers) => {
  const words = answers?.[PICTURED_ID]?.[0];

  return isText(words) ? words : null;
};

/** `stored` with `answers` over it; a skipped question keeps the words given to it before. */
export const withAnswers = (stored, answers) => ({
  ...stored,
  ...Object.fromEntries(Object.entries(answers).filter(([id, given]) => given.length || !stored?.[id]?.length)),
});

/** `stored` without `answers`; a skipped question leaves the words given to it before. */
export const withoutAnswers = (stored, answers) =>
  Object.fromEntries(
    Object.entries(stored ?? {}).filter(([id, given]) => !answers[id] || (given.length && !answers[id].length)),
  );

const questionOf = (question, index) => {
  if (question?.pictured === true) return PICTURED_QUESTION;
  if (!question || !isText(question.id) || !isText(question.text)) {
    throw new Error(`Frage ${index + 1} braucht "id" und "text"`);
  }
  if (!Array.isArray(question.options) || question.options.length === 0) {
    throw new Error(`Frage "${question.id}" hat keine Antworten`);
  }

  const options = question.options.map(optionOf).filter(({ id }) => id !== 'unsure' && id !== '__own');
  if (options.length === 0) {
    throw new Error(`Frage "${question.id}" hat keine Antworten`);
  }
  const ids = new Set(options.map((option) => option.id));
  if (ids.size !== options.length) {
    throw new Error(`Frage "${question.id}": Antwort-IDs müssen eindeutig sein`);
  }
  const recommended = Array.isArray(question.recommended) ? question.recommended.filter((id) => ids.has(id)) : [];
  if (question.choice !== 'single' && question.choice !== 'multiple') {
    throw new Error(`Frage "${question.id}" braucht "choice": "single" oder "multiple"`);
  }
  if (question.choice === 'single' && recommended.length > 1) {
    throw new Error(
      `Frage "${question.id}" ist Einzelauswahl ("choice": "single") und hat höchstens eine Empfehlung, nicht ${recommended.length}`,
    );
  }

  if (recommended.length > 1 && options.some(({ id, alone }) => alone && recommended.includes(id))) {
    throw new Error(`Frage "${question.id}" empfiehlt eine Antwort mit "alone" zusammen mit einer anderen`);
  }

  if (question.principle !== undefined) return principleQuestionOf(question, options);

  return {
    id: question.id,
    text: question.text,
    options,
    recommended,
    why: recommended.length > 0 && isText(question.why) ? question.why : '',
    choice: question.choice,
    freeText: true,
  };
};

const PRINCIPLE_ANSWERS = ['ja', 'nein'];

const principleQuestionOf = (question, options) => {
  const ids = options.map(({ id }) => id);
  if (question.choice !== 'single' || ids.length !== 2 || !PRINCIPLE_ANSWERS.every((id) => ids.includes(id))) {
    throw new Error(`Frage "${question.id}" schlägt einen Grundsatz vor: "choice": "single" mit genau "ja" und "nein"`);
  }
  const principle = { text: checkedPrincipleOf(question.principle?.text) };
  if (question.principle.replaces !== undefined) principle.replaces = question.principle.replaces;

  return {
    id: question.id,
    text: question.text,
    options,
    recommended: [],
    why: '',
    choice: 'single',
    freeText: false,
    principle,
  };
};

/** The principles the person confirmed with „ja“ in `answers` to the principle questions of `set`, in question order. */
export const confirmedPrinciplesOf = (set, answers) =>
  set.questions
    .filter((question) => question.principle && answers?.[question.id]?.[0] === 'ja')
    .map((question) => question.principle);

/** Parses `start/questions.json`, the agent's current step and question round; with the current `principles` it also checks each proposed one against the list. */
export function questionSetOf(text, { principles = null } = {}) {
  const data = JSON.parse(text);
  if (!data || !GUIDE_STEPS.includes(data.step)) {
    throw new Error(`"step" muss ${GUIDE_STEPS.join(', ')} sein`);
  }
  if (data.picturesFor !== undefined) return pictureSetOf(data);
  const questions = (Array.isArray(data.questions) ? data.questions : []).map(questionOf);
  if (principles) {
    for (const question of questions) {
      if (question.principle) checkedProposalOf(question.principle, principles);
    }
  }

  const isBeside = data.whileDrawing === true && questions.length > 0 && !questions.some(({ principle }) => principle);

  return { step: data.step, questions, ...(isBeside ? { whileDrawing: true } : {}) };
}

/** The text of a questions file, or null when Studio cannot read it: the check after the next turn then sends it back to the agent. */
export const readableQuestionsOf = (text) => {
  try {
    questionSetOf(text);

    return text;
  } catch {
    return null;
  }
};
