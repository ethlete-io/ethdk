export class Seite {
  heute = 2026;
  gegruendet = 1987;
  bereich = signal('werke');
  leistung = signal('kueche');
  gesendet = signal(false);

  angebote = [
    { wert: 'kueche', name: 'Küchen', text: 'Geplant um deinen Alltag, mit Fronten aus Eiche oder Esche.', ab: '9.800 €', dauer: '10 Wochen' },
    { wert: 'moebel', name: 'Einzelmöbel', text: 'Tische, Schränke und Regale, die genau in die Nische passen.', ab: '750 €', dauer: '6 Wochen' },
    { wert: 'treppe', name: 'Treppen', text: 'Wangentreppen und Faltwerktreppen mit sicherem Tritt.', ab: '6.200 €', dauer: '8 Wochen' },
  ];
  werke = [
    { titel: 'Landhausküche', ort: 'Ottobeuren', holz: 'Esche', art: 'kueche', bild: 'kueche.svg' },
    { titel: 'Esstisch mit Zargen', ort: 'Kempten', holz: 'Eiche', art: 'moebel', bild: 'tisch.svg' },
    { titel: 'Offene Treppe', ort: 'Mindelheim', holz: 'Buche', art: 'treppe', bild: 'treppe.svg' },
    { titel: 'Wandregal im Flur', ort: 'Memmingen', holz: 'Kirsche', art: 'moebel', bild: 'regal.svg' },
  ];

  gewaehlt = computed(() => this.angebote.find((eintrag) => eintrag.wert === this.leistung())!);

  waehle(wert: string) {
    this.leistung.set(wert);
    this.gesendet.set(false);
  }
}
