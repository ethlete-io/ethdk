import { definePart, html, measureContrastPairs, tokenSheet, type Drawing } from '@design-system';
import css from './colors.css?inline';

type Surface = 'dark';

type Props = { group: 'surface' | 'accent' | 'contrast'; surface: Surface };

const STATE_ENDS = ['-rest', '-hover', '-focus', '-active', '-disabled'];

const THEMES = ['error', 'warning'];

const AA = 4.5;

const SURFACE_TOKEN =
  /^et-(surface-(background|next-background|text(-muted|-subtle)?|border|(tint|control-text(-hover|-focus|-active|-disabled)?))|shadow-color)$/u;

const COLOR_TOKEN = /^et-tone-(fill|on-fill|text)-(rest|hover|focus|active|disabled)$/u;

const TEXT_TOKEN = /^et-(surface-(background|text(-muted|-subtle)?)|tone-text-rest)$/u;

const labelOf = (end: string) => end.slice(1);

const disabledOf = (name: string) => (name.endsWith('-disabled') ? 'aria-disabled="true"' : '');

const swatch = (token: string) => html`<span class="colors-swatch" data-fill="--${token}"></span>`;

const ink = (token: string, label = 'Aa') =>
  html`<span class="colors-ink" ${disabledOf(token)} data-ink="--${token}">${label}</span>`;

const surfaceSample = (name: string) => {
  if (name === 'et-shadow-color') return html`<span class="colors-swatch colors-shadow"></span>`;
  if (/^et-(surface-text|tone-text)/u.test(name)) return ink(name);

  return swatch(name);
};

const colorSample = (name: string) => {
  const onFill = /^et-tone-on-fill(.*)$/u.exec(name);

  if (onFill)
    return html`<span
      class="colors-fill"
      ${disabledOf(name)}
      data-fill="--et-tone-fill${onFill[1]}"
      data-ink="--${name}"
      >Aa</span
    >`;
  if (name.startsWith('et-tone-text')) return ink(name, 'Ink');

  return swatch(name);
};

const surfacePanel = html`<div class="colors-card">
    <span>Text</span>
    <span class="colors-muted">Muted text</span>
    <span class="colors-subtle">Subtle text</span>
  </div>
  <div class="colors-states">
    ${STATE_ENDS.map(
      (end) =>
        html`<span class="colors-state"
          ><span class="colors-swatch" data-fill="--et-surface-control-text${end === '-rest' ? '' : end}"></span
          >${labelOf(end)}</span
        >`,
    ).join('')}
  </div>
  <div class="colors-states">
    <span class="colors-elevation colors-shadow">Raised</span>
  </div>`;

const fillsAndInks = html`<div class="colors-states">
    ${STATE_ENDS.map(
      (end) =>
        html`<span
          class="colors-fill colors-fill--wide"
          ${disabledOf(end)}
          data-fill="--et-tone-fill${end}"
          data-ink="--et-tone-on-fill${end}"
          >${labelOf(end)}</span
        >`,
    ).join('')}
  </div>
  <div class="colors-states">
    ${STATE_ENDS.map(
      (end) =>
        html`<span class="colors-link" ${disabledOf(end)} data-ink="--et-tone-text${end}">Ink ${labelOf(end)}</span>`,
    ).join('')}
  </div>`;

const accentPanel = [
  fillsAndInks,
  ...THEMES.map(
    (theme) =>
      html`<div class="colors-theme et-color--${theme}">
        <h2 class="colors-title">Theme of type ${theme}: et-color--${theme}</h2>
        ${fillsAndInks}
      </div>`,
  ),
].join('');

const pair = (label: string, text: string, on: string, surface: Surface, theme = '') =>
  html`<div class="colors-pair-row ${theme}">
    <span class="colors-pair" data-fill="${on}" data-ink="${text}">Aa</span>
    <span class="colors-pair-label">${label}</span>
    <code class="colors-value">${text} / ${on}</code>
    <strong
      class="colors-ratio"
      data-et-contrast="${text} ${on}"
      data-et-contrast-needs="${AA}"
      data-et-contrast-theme="${[theme, `et-surface--${surface}`].filter(Boolean).join(' on ')}"
    ></strong>
  </div>`;

const pairTable = (title: string, rows: string[]) =>
  html`<section class="colors-table">
    <h2 class="colors-title">${title}</h2>
    <div class="colors-pairs">${rows.join('')}</div>
  </section>`;

const contrastPanel = (surface: Surface) =>
  [
    pairTable(
      `Text on the ${surface} background`,
      ['', '-muted', '-subtle'].map((end) =>
        pair(end ? end.slice(1) : 'text', `--et-surface-text${end}`, '--et-surface-background', surface),
      ),
    ),
    pairTable(
      'On-colour on the accent fill',
      STATE_ENDS.filter((end) => end !== '-disabled').map((end) =>
        pair(labelOf(end), `--et-tone-on-fill${end}`, `--et-tone-fill${end}`, surface),
      ),
    ),
    pairTable(
      `Ink on the ${surface} background`,
      STATE_ENDS.filter((end) => end !== '-disabled').map((end) =>
        pair(labelOf(end), `--et-tone-text${end}`, '--et-surface-background', surface),
      ),
    ),
    ...THEMES.map((theme) =>
      pairTable(
        `Theme of type ${theme}`,
        STATE_ENDS.filter((end) => end !== '-disabled').flatMap((end) => [
          pair(
            `on-colour ${labelOf(end)}`,
            `--et-tone-on-fill${end}`,
            `--et-tone-fill${end}`,
            surface,
            `et-color--${theme}`,
          ),
          pair(`ink ${labelOf(end)}`, `--et-tone-text${end}`, '--et-surface-background', surface, `et-color--${theme}`),
        ]),
      ),
    ),
  ].join('');

const paint = (root: HTMLElement) =>
  root.querySelectorAll<HTMLElement>('[data-fill], [data-ink]').forEach((element) => {
    const { fill, ink } = element.dataset;

    if (fill) element.style.background = `var(${fill})`;
    if (ink) element.style.color = `var(${ink})`;
  });

const fillContrast = (root: HTMLElement) => {
  paint(root);

  for (const { element, ratio, low } of measureContrastPairs(root))
    element.textContent = `${ratio}:1 ${low ? 'below AA' : 'AA'}`;
};

const TITLES = { surface: 'Surface', accent: 'Accent', contrast: 'Contrast' };

const sheetOf = ({ group, surface }: Props) => {
  const base = { title: `${TITLES[group]}, ${surface}`, scope: `colors-page et-surface--${surface}`, css };

  if (group === 'surface')
    return tokenSheet({
      ...base,
      sample: surfacePanel,
      sampleOf: surfaceSample,
      setup: paint,
      only: (name) => SURFACE_TOKEN.test(name),
    });
  if (group === 'contrast')
    return tokenSheet({
      ...base,
      sample: contrastPanel(surface),
      sampleClass: 'colors-contrast',
      setup: fillContrast,
      sampleOf: surfaceSample,
      only: (name) => TEXT_TOKEN.test(name),
    });

  return tokenSheet({
    ...base,
    sample: accentPanel,
    sampleOf: colorSample,
    setup: paint,
    only: (name) => COLOR_TOKEN.test(name),
  });
};

const STYLES = `
  .colors-page { --surface: var(--et-surface-background); --text: var(--et-surface-text); --text-muted: var(--et-surface-text-muted); --surface-border: var(--et-surface-border); width: max-content; }
  .colors-page .ts-row { grid-template-columns: 300px 160px 1fr; }
  section.ts-panel { display: flex; flex-direction: column; gap: 12px; }
  section.ts-panel.colors-contrast { flex-direction: row; flex-wrap: wrap; gap: 24px; }
  .colors-table { display: flex; flex-direction: column; gap: 8px; }
  .colors-title { margin: 0; font-size: 14px; font-weight: 600; }
  .colors-value { font-size: 12px; color: var(--et-surface-text-muted); white-space: nowrap; }
  .colors-card { display: flex; gap: 24px; padding: 12px 16px; border: 1px solid var(--et-surface-border); border-radius: 6px; }
  .colors-muted { color: var(--et-surface-text-muted); }
  .colors-subtle { color: var(--et-surface-text-subtle); }
  .colors-states { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
  .colors-state { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; }
  .colors-swatch { display: block; width: 40px; height: 24px; border-radius: 4px; border: 1px solid var(--et-surface-border); }
  .colors-shadow { background: var(--et-surface-background); box-shadow: 0 6px 12px color-mix(in srgb, var(--et-shadow-color) 22%, transparent), 0 2px 4px color-mix(in srgb, var(--et-shadow-color) 14%, transparent); }
  .colors-ink { font-size: 16px; font-weight: 600; }
  .colors-fill { display: inline-grid; place-items: center; min-width: 40px; height: 24px; padding: 0 8px; box-sizing: border-box; border-radius: 4px; font-size: 12px; font-weight: 600; }
  .colors-fill--wide { min-width: 80px; height: 32px; }
  .colors-link { min-width: 80px; font-size: 13px; font-weight: 600; text-decoration: underline; }
  .colors-elevation { display: grid; place-items: center; width: 120px; height: 48px; border-radius: 6px; border: 0; font-size: 12px; }
  .colors-pairs { display: grid; grid-template-columns: 40px auto auto auto; gap: 6px 12px; align-items: center; }
  .colors-pair-row { display: contents; }
  .colors-theme { display: flex; flex-direction: column; gap: 12px; padding-top: 12px; border-top: 1px solid var(--et-surface-border); }
  .colors-pair { display: grid; place-items: center; width: 40px; height: 28px; border-radius: 4px; border: 1px solid var(--et-surface-border); font-size: 14px; font-weight: 600; }
  .colors-pair-label, .colors-ratio { font-size: 12px; white-space: nowrap; }
  .colors-ratio { font-variant-numeric: tabular-nums; }
  .colors-ratio[data-et-contrast-low] { color: var(--et-surface-text-muted); text-decoration: line-through; }
`;

const render = (props: Props): Drawing => {
  const sheet = sheetOf(props);

  return { ...sheet, styles: `${sheet.styles ?? ''}${STYLES}` };
};

export default definePart<Props>({
  note: '',
  states: {
    'surface-dark': { group: 'surface', surface: 'dark' },
    'accent-dark': { group: 'accent', surface: 'dark' },
    'contrast-dark': { group: 'contrast', surface: 'dark' },
  },
  describe: {
    'surface-dark':
      'The dark surface: text, muted and subtle text on a card, the control text in each state, and the shadow; check that the text steps stay apart and the tints read on the page.',
    'accent-dark':
      'The accent on the dark surface: the fill with its on-colour and the ink in rest, hover, focus, active and disabled, then the same for the error and warning colour themes; check that the states differ, disabled reads as disabled, and error and warning read apart from the accent.',
    'contrast-dark':
      'The contrast ratios on the dark surface: text, muted and subtle text, the on-colour on each fill, and the ink, for the accent and the error and warning colour themes; check that each pair reaches AA.',
  },
  render,
});
