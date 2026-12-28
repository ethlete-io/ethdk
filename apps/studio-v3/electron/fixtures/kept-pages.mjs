export const PALETTE = { background: '#12161d', surface: '#1c222c', text: '#eef1f6', primary: '#5b9be6', accent: '#e6a15b' };
export const plain = (id, name, { html, css = '', source = 'export class Seite {}', drawings = '' }) => ({
  [`pages/${id}/page.json`]: JSON.stringify({ free: true, split: true, name }),
  [`pages/${id}/content.html`]: html,
  [`pages/${id}/content.css`]: css,
  [`pages/${id}/content.component.ts`]: source,
  ...(drawings && { [`pages/${id}/content.drawings.html`]: drawings }),
});
export const LEFT_OPEN = {
  shop: (inner) => `<main data-section="regal" data-name="Regal"><h1>Regal</h1>${inner}</main>`,
  club: (inner) => `<article data-section="tafel" data-name="Tafel">${inner}<h2>Tafel</h2><p>Termine</p></article>`,
};
const OPENS = `import { afterEveryRender, afterNextRender, ElementRef, viewChild } from '@angular/core';
export class Seite {
  private readonly ding = viewChild.required<ElementRef<HTMLElement>>('ding');
  private readonly zahl = viewChild.required<ElementRef<HTMLElement>>('zahl');
  private laeufe = 0;
  private readonly start = afterNextRender(() => this.ding().nativeElement.OPEN());
  private readonly immer = afterEveryRender(() => { this.zahl().nativeElement.dataset['laeufe'] = String(++this.laeufe); });
}`;
const THROWS = `import { ElementRef, viewChild } from '@angular/core';
export class Seite {
  private readonly liste = viewChild.required<ElementRef<HTMLElement>>('liste');
  public constructor() {
    addEventListener('eigenes', () => { throw new Error('absichtlich'); });
    addEventListener('eigenes', () => { this.liste().nativeElement.textContent += 'danach '; });
  }
}`;
export const leftFilesOf = (wrap) => ({
  'pages/start/page.html': '<main data-section="start" data-name="Start"><h1>Start</h1></main>',
  'pages/start/page.css': 'body { background: rgb(240, 240, 240); }',
  'pages/start/page.component.ts': 'export class Seite {}',
  ...plain('blase', 'Blase Seite', {
    html: wrap('<i #zahl class="zahl"></i><div #ding class="ding" popover="auto">Blase</div>'),
    css: '.ding { width: 180px; height: 90px; background: rgb(200, 40, 40); }',
    source: OPENS.replace('OPEN', 'showPopover'),
  }),
  ...plain('fenster', 'Fenster Seite', {
    html: wrap('<i #zahl class="zahl"></i><dialog #ding class="ding">Fenster</dialog>'),
    css: '.ding { width: 180px; height: 90px; background: rgb(40, 40, 200); }',
    source: OPENS.replace("ElementRef<HTMLElement>>('ding", "ElementRef<HTMLDialogElement>>('ding").replace(
      'OPEN',
      'showModal',
    ),
  }),
  ...plain('wirft', 'Werfende Seite', { html: wrap('<output #liste class="liste"></output>'), source: THROWS }),
});
