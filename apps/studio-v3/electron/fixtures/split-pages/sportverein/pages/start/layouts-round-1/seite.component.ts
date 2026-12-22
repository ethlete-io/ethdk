export class Seite {
  teams = [
    { id: 'erste', name: 'Erste' },
    { id: 'zweite', name: 'Zweite' },
    { id: 'jugend', name: 'A-Jugend' },
  ];
  mannschaft = signal('erste');

  alleTabellen: Record<string, { verein: string; spiele: number; siege: number; unentschieden: number; tore: string; wir?: boolean }[]> = {
    erste: [
      { verein: 'TSV Lindach', spiele: 14, siege: 11, unentschieden: 1, tore: '38:12' },
      { verein: 'SV Eichenbach', spiele: 14, siege: 10, unentschieden: 2, tore: '33:15', wir: true },
      { verein: 'FC Remsfeld', spiele: 14, siege: 8, unentschieden: 3, tore: '27:19' },
      { verein: 'VfL Steinbrück', spiele: 14, siege: 6, unentschieden: 4, tore: '22:21' },
      { verein: 'SG Hohlweg', spiele: 14, siege: 4, unentschieden: 2, tore: '18:30' },
    ],
    zweite: [
      { verein: 'FC Remsfeld II', spiele: 13, siege: 9, unentschieden: 2, tore: '31:14' },
      { verein: 'TSV Lindach II', spiele: 13, siege: 8, unentschieden: 2, tore: '26:18' },
      { verein: 'SV Kirchberg', spiele: 13, siege: 7, unentschieden: 1, tore: '24:22' },
      { verein: 'SV Eichenbach II', spiele: 13, siege: 5, unentschieden: 3, tore: '19:24', wir: true },
      { verein: 'SG Hohlweg II', spiele: 13, siege: 2, unentschieden: 2, tore: '11:33' },
    ],
    jugend: [
      { verein: 'SV Eichenbach A', spiele: 10, siege: 8, unentschieden: 1, tore: '29:9', wir: true },
      { verein: 'JSG Remstal', spiele: 10, siege: 7, unentschieden: 1, tore: '24:12' },
      { verein: 'TSG Ahorn', spiele: 10, siege: 4, unentschieden: 3, tore: '16:17' },
      { verein: 'VfL Steinbrück A', spiele: 10, siege: 1, unentschieden: 2, tore: '8:27' },
    ],
  };
  alleSpiele: Record<string, { tag: string; zeit: string; gegner: string; heim: boolean; platz: string }[]> = {
    erste: [
      { tag: 'So, 10. Januar', zeit: '14:30', gegner: 'TSV Lindach', heim: true, platz: 'Waldstadion' },
      { tag: 'So, 17. Januar', zeit: '15:00', gegner: 'FC Remsfeld', heim: false, platz: 'Remsfeld, Kunstrasen' },
      { tag: 'So, 24. Januar', zeit: '14:30', gegner: 'SG Hohlweg', heim: true, platz: 'Waldstadion' },
    ],
    zweite: [
      { tag: 'So, 10. Januar', zeit: '12:30', gegner: 'SV Kirchberg', heim: false, platz: 'Kirchberg' },
      { tag: 'So, 17. Januar', zeit: '12:30', gegner: 'TSV Lindach II', heim: true, platz: 'Waldstadion' },
    ],
    jugend: [
      { tag: 'Sa, 9. Januar', zeit: '11:00', gegner: 'JSG Remstal', heim: true, platz: 'Nebenplatz' },
      { tag: 'Sa, 16. Januar', zeit: '11:00', gegner: 'TSG Ahorn', heim: false, platz: 'Ahorn' },
    ],
  };
  training = [
    { id: 'erste', name: 'Erste Mannschaft', zeiten: 'Dienstag und Donnerstag, 19:00 bis 20:30', platz: 'Waldstadion' },
    { id: 'zweite', name: 'Zweite Mannschaft', zeiten: 'Mittwoch, 19:00 bis 20:30', platz: 'Nebenplatz' },
    { id: 'jugend', name: 'A-Jugend', zeiten: 'Montag und Mittwoch, 17:30 bis 19:00', platz: 'Nebenplatz' },
  ];

  tabelle = computed(() => this.alleTabellen[this.mannschaft()]!);
  spiele = computed(() => this.alleSpiele[this.mannschaft()]!);
  eigene = computed(() => this.tabelle().find((zeile) => zeile.wir)!);
  eigenerPlatz = computed(() => this.tabelle().indexOf(this.eigene()) + 1);

  punkte(zeile: { siege: number; unentschieden: number }) {
    return zeile.siege * 3 + zeile.unentschieden;
  }
}
