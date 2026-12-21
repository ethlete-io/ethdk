import { Component, signal } from '@angular/core';

@Component({
  selector: 'studio-design-alt',
  templateUrl: './page.component.html',
  styleUrl: './page.component.css',
  imports: [],
})
export class Alt {
  protected readonly label = 'Etikett 0';
  protected readonly count = signal(0);
}
