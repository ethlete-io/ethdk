import { DOCUMENT, inject, InjectionToken } from '@angular/core';
import { fromEvent, map, share } from 'rxjs';

/** The font faces of `sheet` that apply, and the address of each sheet in it whose rules cannot be read. */
const facesIn = (sheet: CSSStyleSheet, view: Window) => {
  const faces: CSSFontFaceRule[] = [];
  const unread: string[] = [];
  // eslint-disable-next-line ethlete/prefer-match-media -- the query of a rule, read as it applies now
  const applies = (media: MediaList) => view.matchMedia(media.mediaText).matches;
  const walkSheet = (one: CSSStyleSheet) => {
    // Workaround: a sheet the canvas CSP blocks still stands in the document, and its `cssRules` throws a SecurityError.
    try {
      walk(one.cssRules);
    } catch {
      unread.push(one.href ?? '');
    }
  };
  const walk = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSFontFaceRule) faces.push(rule);
      // A rule that does not apply counts as absent: once it applies, its family has another source.
      else if (rule instanceof CSSImportRule) {
        if (rule.styleSheet && applies(rule.media)) walkSheet(rule.styleSheet);
      } else if (rule instanceof CSSGroupingRule && (!(rule instanceof CSSMediaRule) || applies(rule.media)))
        walk(rule.cssRules);
    }
  };
  walkSheet(sheet);

  return { faces, unread };
};

const familyOf = (name: string) => name.replaceAll(/["']/gu, '');

/** Each end of a font load in the document: whether it brought a font that was not loaded before. Chromium loads every font again when a sheet comes or goes. */
export const FONT_LOADS = new InjectionToken('FONT_LOADS', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    const known = new Map<string, string>();

    return fromEvent<FontFaceSetLoadEvent>(document.fonts, 'loadingdone').pipe(
      map(({ fontfaces }) => {
        const sheets = [...document.styleSheets].map((sheet) => facesIn(sheet, document.defaultView as Window));
        const faces = sheets.flatMap((sheet) => sheet.faces);
        const unread = sheets.flatMap((sheet) => sheet.unread);
        let hasNew = false;
        for (const { family, weight, style, stretch, unicodeRange } of fontfaces) {
          const key = [familyOf(family), weight, style, stretch, unicodeRange].join();
          const own = faces.filter((rule) => familyOf(rule.style.getPropertyValue('font-family')) === familyOf(family));
          const source = [...new Set([...own.map(({ cssText }) => cssText), ...unread])].sort().join('\n');
          if (source && known.get(key) === source) continue;
          known.set(key, source);
          hasNew = true;
        }

        return hasNew;
      }),
      share(),
    );
  },
});
