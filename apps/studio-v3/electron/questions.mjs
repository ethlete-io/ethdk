export const GUIDE_STEPS = [
  'start',
  'fragen',
  'richtung',
  'farben',
  'schrift',
  'abstaende',
  'icons',
  'logo',
  'startseite',
];

/** The later of two guide steps; null counts as before every step. */
export const laterStepOf = (a, b) => (GUIDE_STEPS.indexOf(a) >= GUIDE_STEPS.indexOf(b) ? a : b);

const isText = (value) => typeof value === 'string' && value.trim() !== '';

const optionOf = (option, index) => {
  if (!option || !isText(option.id) || !isText(option.label)) {
    throw new Error(`Antwort ${index + 1} braucht "id" und "label"`);
  }

  return { id: option.id, label: option.label };
};

const questionOf = (question, index) => {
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

/** Parses `start/questions.json`, the agent's current step and question round. */
export function questionSetOf(text) {
  const data = JSON.parse(text);
  if (!data || !GUIDE_STEPS.includes(data.step)) {
    throw new Error(`"step" muss ${GUIDE_STEPS.join(', ')} sein`);
  }

  return { step: data.step, questions: (Array.isArray(data.questions) ? data.questions : []).map(questionOf) };
}
