/** The look of the tags in `emptyPiecesOf`. */
export const LOOK =
  '.linie, .schleier { display: block; height: 24px; background: linear-gradient(to right, rgb(20 90 160), rgb(200 30 30)); }';
/** What `emptyPiecesOf` places, without any component. */
export const PLAIN_PLACES =
  '<span class="schleier"></span><div><i class="linie"></i><span class="schleier"></span></div>';

const PLACES =
  '<span studio-component-leer class="schleier" [bilder]="[]" [offen]="false"></span><div studio-component-huelle [bilder]="[]"></div>';

/** `page` with one more section at its end that holds `places`. */
export const withLastSection = (page, places = PLACES) => {
  const at = page.lastIndexOf('</section>') + '</section>'.length;

  return `${page.slice(0, at)}<section data-section="letzter" data-name="Letzter">${places}</section>${page.slice(at)}`;
};

/** Files over a split page (`page` is its html) with a component that draws nothing at its two places: one on the page, one inside another component, which passes its own empty list on. Both tags have a look of their own. */
export const emptyPiecesOf = (page) => {
  const label = (name) => JSON.stringify({ name, tag: null });

  return {
    'pages/start/page.html': withLastSection(page),
    'components/leer/leer.json': label('Leer'),
    'components/leer/leer.html':
      '@if (offen()) {<b>Offen</b>}@for (one of bilder(); track $index) {<b>{{ one.titel }}</b>}',
    'components/leer/leer.component.ts':
      'export class Leer { public readonly bilder = input<any[]>([]); public readonly offen = input(false); }',
    'components/huelle/huelle.json': label('Hülle'),
    'components/huelle/huelle.html':
      '<i class="linie"></i><span studio-component-leer class="schleier" [bilder]="bilder()" [offen]="false"></span>',
    'components/huelle/huelle.css': LOOK,
    'components/huelle/huelle.component.ts': 'export class Huelle { public readonly bilder = input<any[]>([]); }',
  };
};
