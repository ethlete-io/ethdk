export const SCOPE_SHEET_ATTRIBUTE = 'data-sk-scope-sheet';

/** `rules` scoped to every element whose scope-sheet attribute is `id`, as a prelude-less `@scope` in it would be. */
export const scopeSheetCssOf = (id: string, rules: string) =>
  `@scope ([${SCOPE_SHEET_ATTRIBUTE}="${id}"]) {\n${rules}\n}`;

export type ScopeSheet = { id: string; release: () => void };

/**
 * Shares one sheet per distinct `rules` between every scope that shows them: `attach` adds the sheet for the first
 * user and returns what removes it, which runs once the last user released it.
 */
export const scopeSheetsOf = (attach: (css: string) => () => void) => {
  const sheets = new Map<string, { id: string; users: number; detach: () => void }>();
  let made = 0;

  return (rules: string): ScopeSheet => {
    let sheet = sheets.get(rules);

    if (!sheet) {
      const id = `s${++made}`;

      sheet = { id, users: 0, detach: attach(scopeSheetCssOf(id, rules)) };
      sheets.set(rules, sheet);
    }

    const used = sheet;
    let released = false;

    used.users++;

    return {
      id: used.id,
      release: () => {
        if (released) return;

        released = true;
        if (--used.users) return;

        sheets.delete(rules);
        used.detach();
      },
    };
  };
};
