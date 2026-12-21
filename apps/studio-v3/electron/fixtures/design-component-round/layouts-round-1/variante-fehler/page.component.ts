import { Component } from '@angular/core';

@Component({
  selector: 'studio-design-fehler',
  templateUrl: './page.component.html',
  styleUrl: './page.component.css',
  imports: [],
})
export class Fehler {
  public constructor() {
    throw new Error('Variante Fehler wirft beim Anlegen');
  }
}
