import { Component } from '@angular/core';

@Component({
  selector: 'studio-design-fehler',
  templateUrl: './variante-fehler.html',
  styleUrl: './variante-fehler.css',
  imports: [],
})
export class Fehler {
  public constructor() {
    throw new Error('Variante Fehler wirft beim Anlegen');
  }
}
