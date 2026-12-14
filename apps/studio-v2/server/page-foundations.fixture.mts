import { pageFoundationsOf } from './page-foundations.mts';

const PROPOSED_VALUES: Readonly<Record<string, string>> = {
  '--et-spacing': '0.5rem',
  '--et-radius-xs': '2px',
  '--et-radius-sm': '4px',
  '--et-radius-md': '8px',
  '--et-radius-lg': '12px',
  '--et-radius-xl': '16px',
  '--et-radius-full': '9999px',
  '--et-font-family': "'Inter', sans-serif",
  '--brand-background': '#101418',
  '--brand-text': '#f2f4f8',
  '--brand-accent': '#3d8bff',
};

export const withPageProposals = (source: string, designRoot: string, product: string) => {
  const declarations = pageFoundationsOf(designRoot, product)
    .flatMap(({ tokens }) => tokens)
    .map((token) => `${token}: ${PROPOSED_VALUES[token]};`)
    .join(' ');
  if (!declarations) return source;
  if (source.includes(':host {')) return source.replace(':host {', `:host { ${declarations}`);
  if (/styles:\s*`/u.test(source))
    return source.replace(/styles:\s*`/u, (styles) => `${styles}:host { ${declarations} } `);

  return source.replace('@Component({', `@Component({ styles: \`:host { ${declarations} }\`,`);
};
