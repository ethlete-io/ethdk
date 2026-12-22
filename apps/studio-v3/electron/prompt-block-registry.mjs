import { sdkPartsPromptOf, sdkTagsPromptOf } from './sdk-parts-prompt.mjs';
import { VOCABULARY_BLOCKS } from './vocabulary-prompt.mjs';

/** The blocks `agent-prompt.md` fills at run time, keyed by marker name. */
export const PROMPT_BLOCKS = {
  'sdk-parts': () => sdkPartsPromptOf(),
  'sdk-tags': () => sdkTagsPromptOf(),
  ...VOCABULARY_BLOCKS,
};
