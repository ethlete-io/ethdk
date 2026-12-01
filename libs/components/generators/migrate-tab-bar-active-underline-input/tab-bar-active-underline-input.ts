const TAG = /<(?:et-tab-group|et-nav-tabs)\b[^>]*>/g;
const INPUT = /[ \t]*\r?\n?[ \t]*(\[activeUnderline\]|activeUnderline)(?:\s*=\s*"([^"]*)")?(?=[\s/>])/;

export const isTabBarTemplateCandidate = (filePath: string) =>
  (filePath.endsWith('.html') || (filePath.endsWith('.ts') && !filePath.endsWith('.d.ts'))) &&
  !filePath.includes('node_modules');

export const importsEthleteComponents = (content: string) =>
  /from\s*['"]@ethlete\/components(?:\/[^'"]*)?['"]/.test(content);

export type RemovedActiveUnderlineInput = { content: string; disabled: boolean };

/**
 * Returns the source without the `activeUnderline` input on `<et-tab-group>` and `<et-nav-tabs>`, or `null` when
 * there is none. `disabled` is true when a removed value was not literally `true`.
 */
export const removeActiveUnderlineInput = (content: string): RemovedActiveUnderlineInput | null => {
  let disabled = false;

  const next = content.replace(TAG, (tag) => {
    const match = INPUT.exec(tag);
    if (!match) return tag;

    const value = match[2]?.trim();
    if (!(match[1] === '[activeUnderline]' && value === 'true')) disabled = true;

    return tag.replace(INPUT, '');
  });

  return next === content ? null : { content: next, disabled };
};
