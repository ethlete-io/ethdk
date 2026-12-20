import { sdkPartsPromptOf } from './sdk-parts-prompt.mjs';

/** The blocks `agent-prompt.md` fills at run time, keyed by marker name. */
export const PROMPT_BLOCKS = { 'sdk-parts': () => sdkPartsPromptOf() };
