import { fontsPrompt } from './fonts.mjs';
import { sdkTagsPromptOf } from './sdk-parts-prompt.mjs';
import { VOCABULARY_BLOCKS } from './vocabulary-prompt.mjs';

/** The blocks `agent-prompt.md` fills at run time, keyed by marker name. */
export const PROMPT_BLOCKS = {
  fonts: fontsPrompt,
  'sdk-tags': () => sdkTagsPromptOf(),
  ...VOCABULARY_BLOCKS,
};
