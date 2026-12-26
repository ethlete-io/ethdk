import { Page } from '@playwright/test';

/**
 * Deletes the unlayered rules that name a class, which is how `@ethlete/cdk` ships its styles. Storybook loads the cdk
 * stylesheet for every story, so without this a rule missing from core or components goes unnoticed.
 */
export const dropCdkRules = (page: Page, className: string): Promise<number> =>
  page.evaluate((name) => {
    let dropped = 0;

    for (const sheet of Array.from(document.styleSheets)) {
      for (let index = sheet.cssRules.length - 1; index >= 0; index--) {
        const rule = sheet.cssRules[index];

        if (!(rule instanceof CSSStyleRule) || !rule.selectorText.includes(`.${name}`)) continue;

        sheet.deleteRule(index);
        dropped++;
      }
    }

    return dropped;
  }, className);
