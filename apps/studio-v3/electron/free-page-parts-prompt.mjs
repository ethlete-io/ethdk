import { sdkPartsPromptOf } from './sdk-parts-prompt.mjs';

/** The SDK part kinds of a free-page session, in place of the section format it does not get. */
export const freePageCatalogOf = () => ['### SDK parts', '', sdkPartsPromptOf()].join('\n');
