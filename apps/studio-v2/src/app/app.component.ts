import { Component, ViewEncapsulation } from '@angular/core';
import { FarbenVariantComponent } from './variants/farben.variant';
import { FilmkarteVariantComponent } from './variants/filmkarte.variant';
import { KopfleisteVariantComponent } from './variants/kopfleiste.variant';

@Component({
  selector: 'et-studio-v2-root',
  template: `
    <section>
      <h2>Farben</h2>
      <et-variant-farben />
    </section>
    <section>
      <h2>Filmkarte</h2>
      <et-variant-filmkarte />
    </section>
    <section>
      <h2>Kopfleiste</h2>
      <et-variant-kopfleiste />
    </section>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [FarbenVariantComponent, FilmkarteVariantComponent, KopfleisteVariantComponent],
})
export class AppComponent {}
