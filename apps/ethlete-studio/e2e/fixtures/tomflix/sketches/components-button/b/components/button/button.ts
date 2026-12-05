import {
  button,
  buttonStyles,
  ButtonMockOptions,
  iconButton,
  IconButtonMockOptions,
  iconButtonStyles,
} from '@ethlete/components/design/button';
import { iconMarkup } from '@ethlete/components/design/icon';
import { loaderStyles } from '@ethlete/components/design/loader';
import { SDK_ICONS } from '@ethlete/components/design/icon-set';
import { definePart, drawing, forceInteraction, interactionRows, atRest } from '@design-system';
import surfaceColor from './surface-color.css?inline';
import { BUTTON_LABELS as L } from './button-labels';
import shape from './tomflix-button.css?inline';

type ButtonInteraction = 'hover' | 'active' | 'focus-visible';

type IconOnly = IconButtonMockOptions & { iconOnly: true };

type Props = (ButtonMockOptions | IconOnly) & { interaction?: ButtonInteraction };

const classes = (host: string, color?: string) => (color === 'surface' ? `${host} tfx-surface-tone` : host);

const control = ({ interaction, ...options }: Props) => {
  const drawn =
    'iconOnly' in options
      ? iconButton({ ...options, class: classes('tfx-icon-button', options.color) })
      : button({ ...options, class: classes('tfx-button', options.color) });
  const markup = drawn
    .replace(/^<(button|a) /, '<$1 data-et-control="button" data-can-animate ')
    .replace('<div class="et-button-loader"', '<div class="et-button-loader" data-et-skip="CLIPPED"');

  return interaction ? forceInteraction(markup, interaction) : markup;
};

const fail = (message: string): never => {
  throw new Error(message);
};

const sdkIcon = (name: string) => iconMarkup(SDK_ICONS.find((each) => each.name === name) ?? fail(name));
const plus = sdkIcon('et-plus');
const filter = sdkIcon('et-filter');
const SIZES = ['xs', 'sm', 'md', 'lg', 'xl'] as const;
const VARIANTS = ['filled', 'outline', 'tonal', 'transparent'] as const;
type Size = (typeof SIZES)[number];
type Row = 'filled' | 'outline' | 'tonal' | 'transparent' | 'pressed' | 'danger' | 'small' | 'hero';

const interactive = interactionRows<Props, Row, ButtonInteraction>(
  {
    pressed: { label: L.grid, variant: 'outline', pressed: true },
    filled: { label: L.apply, variant: 'filled' },
    outline: { label: L.reset, variant: 'outline', color: 'surface' },
    tonal: { label: L.filter, icon: filter, variant: 'tonal', color: 'surface' },
    transparent: { label: L.alphabet, variant: 'transparent', color: 'surface' },
    danger: { label: L.remove, variant: 'filled', color: 'error' },
    small: { label: L.save, variant: 'filled', size: 'sm' },
    hero: { label: L.hero, variant: 'filled', color: 'surface' },
  },
  { interactions: ['hover', 'active', 'focus-visible'], force: (props, interaction) => ({ ...props, interaction }) },
);

const iconOnly = interactionRows<Props, `icon-${(typeof VARIANTS)[number]}`, ButtonInteraction>(
  Object.fromEntries(
    VARIANTS.map((variant) => [
      `icon-${variant}`,
      variant === 'tonal'
        ? { iconOnly: true, icon: filter, ariaLabel: L.filterOpen, variant, color: 'surface' }
        : { iconOnly: true, icon: plus, ariaLabel: L.add, variant },
    ]),
  ) as Record<`icon-${(typeof VARIANTS)[number]}`, Props>,
  { interactions: ['hover', 'active', 'focus-visible'], force: (props, interaction) => ({ ...props, interaction }) },
);

const sized = interactionRows<Props, `size-${Size}`, ButtonInteraction>(
  Object.fromEntries(
    SIZES.map((size) => [`size-${size}`, { label: L.add, icon: plus, variant: 'filled', size }]),
  ) as Record<`size-${Size}`, Props>,
  { interactions: ['hover', 'active', 'focus-visible'], force: (props, interaction) => ({ ...props, interaction }) },
);

const disabled: Props = { label: L.save, variant: 'filled', disabled: true };

export const states = { ...interactive.states, disabled, ...iconOnly.states, ...sized.states };
export const grid = {
  columns: interactive.grid.columns,
  rows: {
    ...interactive.grid.rows,
    disabled: { rest: 'disabled' as const },
    ...Object.fromEntries(VARIANTS.map((variant) => [`icon ${variant}`, iconOnly.grid.rows[`icon-${variant}`]])),
    ...Object.fromEntries(SIZES.map((size) => [`size ${size}`, sized.grid.rows[`size-${size}`]])),
  },
};

export default atRest(
  definePart({
    note: 'Tomflix-Button auf dem SDK-Button: weiches Rechteck mit 12 px Radius, 44 px, neutrale Tonal-Fläche mit Randlinie, gefüllt in Akzent.',
    consumerAction: 'a button whose click the consumer binds',
    madeBy: ['claude-opus-5-5', 'claude-sonnet-5-5', 'design check'],
    states,
    grid,
    describe: {
      filled:
        'Der gefüllte „24 Treffer anzeigen“-Button im Akzent; prüfe die Akzentfläche, das dunkle Label und 44 px Höhe.',
      'filled-hover':
        'Der gefüllte „24 Treffer anzeigen“-Button im Akzent, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'filled-active':
        'Der gefüllte „24 Treffer anzeigen“-Button im Akzent, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'filled-focus-visible':
        'Der gefüllte „24 Treffer anzeigen“-Button im Akzent mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      outline: 'Der umrandete „Zurücksetzen“-Button in Textfarbe; prüfe den Rand in Textfarbe ohne Fläche.',
      'outline-hover':
        'Der umrandete „Zurücksetzen“-Button in Textfarbe, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'outline-active':
        'Der umrandete „Zurücksetzen“-Button in Textfarbe, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'outline-focus-visible':
        'Der umrandete „Zurücksetzen“-Button in Textfarbe mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      tonal:
        'Der tonale „Filter“-Button mit Icon auf neutraler Fläche; prüfe die neutrale 10-%-Fläche, Icon und Label in Textfarbe.',
      'tonal-hover':
        'Der tonale „Filter“-Button mit Icon auf neutraler Fläche, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'tonal-active':
        'Der tonale „Filter“-Button mit Icon auf neutraler Fläche, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'tonal-focus-visible':
        'Der tonale „Filter“-Button mit Icon auf neutraler Fläche mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      transparent: 'Der transparente „A–Z“-Button; prüfe, dass nur das Label steht.',
      'transparent-hover':
        'Der transparente „A–Z“-Button, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'transparent-active': 'Der transparente „A–Z“-Button, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'transparent-focus-visible':
        'Der transparente „A–Z“-Button mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      pressed: 'Der gedrückte „Raster“-Umschalter; prüfe, dass er sich vom einfachen umrandeten Button abhebt.',
      'pressed-hover':
        'Der gedrückte „Raster“-Umschalter, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'pressed-active': 'Der gedrückte „Raster“-Umschalter, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'pressed-focus-visible':
        'Der gedrückte „Raster“-Umschalter mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      danger: 'Der gefüllte „Löschen“-Button in der Fehlerfarbe; prüfe die Fehlerfläche und die Lesbarkeit des Labels.',
      'danger-hover':
        'Der gefüllte „Löschen“-Button in der Fehlerfarbe, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'danger-active':
        'Der gefüllte „Löschen“-Button in der Fehlerfarbe, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'danger-focus-visible':
        'Der gefüllte „Löschen“-Button in der Fehlerfarbe mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      small: 'Der kleine gefüllte „Speichern“-Button; prüfe die kleinere Höhe und Schrift.',
      'small-hover':
        'Der kleine gefüllte „Speichern“-Button, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'small-active': 'Der kleine gefüllte „Speichern“-Button, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'small-focus-visible':
        'Der kleine gefüllte „Speichern“-Button mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      hero: 'Der helle „Mehr erfahren“-Button im Hero; prüfe die helle Fläche mit dunklem Label.',
      'hero-hover':
        'Der helle „Mehr erfahren“-Button im Hero, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'hero-active':
        'Der helle „Mehr erfahren“-Button im Hero, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'hero-focus-visible':
        'Der helle „Mehr erfahren“-Button im Hero mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      disabled:
        'Der deaktivierte gefüllte „Speichern“-Button; prüfe, dass die Fläche verblasst und das Label lesbar bleibt.',
      'icon-filled': 'Der gefüllte Icon-Button „Hinzufügen“; prüfe, dass das Icon mittig im 44-px-Feld sitzt.',
      'icon-filled-hover':
        'Der gefüllte Icon-Button „Hinzufügen“, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'icon-filled-active':
        'Der gefüllte Icon-Button „Hinzufügen“, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'icon-filled-focus-visible':
        'Der gefüllte Icon-Button „Hinzufügen“ mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      'icon-outline': 'Der umrandete Icon-Button „Hinzufügen“; prüfe, dass das Icon mittig im 44-px-Feld sitzt.',
      'icon-outline-hover':
        'Der umrandete Icon-Button „Hinzufügen“, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'icon-outline-active':
        'Der umrandete Icon-Button „Hinzufügen“, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'icon-outline-focus-visible':
        'Der umrandete Icon-Button „Hinzufügen“ mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      'icon-tonal': 'Der tonale Icon-Button „Filter öffnen“ (Handy); prüfe, dass das Icon mittig im 44-px-Feld sitzt.',
      'icon-tonal-hover':
        'Der tonale Icon-Button „Filter öffnen“ (Handy), gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'icon-tonal-active':
        'Der tonale Icon-Button „Filter öffnen“ (Handy), gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'icon-tonal-focus-visible':
        'Der tonale Icon-Button „Filter öffnen“ (Handy) mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      'icon-transparent': 'Der transparente Icon-Button „Hinzufügen“; prüfe, dass das Icon mittig im 44-px-Feld sitzt.',
      'icon-transparent-hover':
        'Der transparente Icon-Button „Hinzufügen“, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'icon-transparent-active':
        'Der transparente Icon-Button „Hinzufügen“, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'icon-transparent-focus-visible':
        'Der transparente Icon-Button „Hinzufügen“ mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      'size-xs':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe xs; prüfe Höhe, Abstand, Icon und Schrift gegen die nächste Stufe.',
      'size-xs-hover':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe xs, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'size-xs-active':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe xs, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'size-xs-focus-visible':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe xs mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      'size-sm':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe sm; prüfe Höhe, Abstand, Icon und Schrift gegen die nächste Stufe.',
      'size-sm-hover':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe sm, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'size-sm-active':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe sm, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'size-sm-focus-visible':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe sm mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      'size-md':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe md; prüfe Höhe, Abstand, Icon und Schrift gegen die nächste Stufe.',
      'size-md-hover':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe md, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'size-md-active':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe md, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'size-md-focus-visible':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe md mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      'size-lg':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe lg; prüfe Höhe, Abstand, Icon und Schrift gegen die nächste Stufe.',
      'size-lg-hover':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe lg, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'size-lg-active':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe lg, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'size-lg-focus-visible':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe lg mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
      'size-xl':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe xl; prüfe Höhe, Abstand, Icon und Schrift gegen die nächste Stufe.',
      'size-xl-hover':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe xl, gehovert; prüfe, dass er sich von der Ruhe abhebt und das Label lesbar bleibt.',
      'size-xl-active':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe xl, gedrückt; prüfe, dass er einen Schritt über Hover geht.',
      'size-xl-focus-visible':
        'Der gefüllte „Hinzufügen“-Button mit Plus in Größe xl mit Tastaturfokus; prüfe den Fokusring außerhalb der Kante.',
    },
    controls: { button: { kind: 'button', input: ['pointer', 'keyboard'], disabled: true } },
    render: (props: Props) =>
      drawing({
        body: `<div class="inline-block bg-(--et-surface-background) p-4">${control(props)}</div>`,
        styles: [
          'iconOnly' in props ? iconButtonStyles : buttonStyles,
          surfaceColor,
          shape,
          !('iconOnly' in props) && props.loading && loaderStyles,
        ]
          .filter(Boolean)
          .join('\n'),
      }),
  }),
  [
    'filled',
    'outline',
    'tonal',
    'icon-tonal',
    'hero',
    'pressed',
    'pressed-hover',
    'pressed-active',
    'pressed-focus-visible',
    'disabled',
    'transparent',
    'size-xs',
    'size-sm',
    'size-md',
    'size-lg',
    'size-xl',
  ],
);
