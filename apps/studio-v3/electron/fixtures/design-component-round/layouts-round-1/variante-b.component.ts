import { Component, signal } from '@angular/core';

@Component({
  selector: 'studio-design-alt',
  templateUrl: './variante-b.html',
  styleUrl: './variante-b.css',
  imports: [],
})
export class Alt {
  protected readonly label = 'Etikett 0';
  protected readonly count = signal(0);
}
