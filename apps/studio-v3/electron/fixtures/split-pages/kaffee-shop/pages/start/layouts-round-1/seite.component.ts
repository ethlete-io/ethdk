export class Seite {
  roestungen = [
    { wert: 'alle', name: 'Alle' },
    { wert: 'hell', name: 'Hell' },
    { wert: 'mittel', name: 'Mittel' },
    { wert: 'dunkel', name: 'Dunkel' },
  ];
  sorten = [
    { id: 'huila', name: 'Huila', herkunft: 'Kolumbien', noten: 'Karamell, Apfel', roestung: 'mittel', preis: 1290, neu: false, bild: 'tuete-huila.svg' },
    { id: 'yirga', name: 'Yirgacheffe', herkunft: 'Äthiopien', noten: 'Jasmin, Zitrone', roestung: 'hell', preis: 1490, neu: true, bild: 'tuete-yirga.svg' },
    { id: 'santos', name: 'Santos', herkunft: 'Brasilien', noten: 'Nuss, Kakao', roestung: 'dunkel', preis: 1090, neu: false, bild: 'tuete-santos.svg' },
    { id: 'nyeri', name: 'Nyeri AA', herkunft: 'Kenia', noten: 'Johannisbeere', roestung: 'hell', preis: 1750, neu: false, bild: 'tuete-nyeri.svg' },
    { id: 'antigua', name: 'Antigua', herkunft: 'Guatemala', noten: 'Gewürz, Honig', roestung: 'mittel', preis: 1390, neu: false, bild: 'tuete-antigua.svg' },
    { id: 'seehaus', name: 'Seehaus Espresso', herkunft: 'Hausmischung', noten: 'Schokolade', roestung: 'dunkel', preis: 1190, neu: true, bild: 'tuete-seehaus.svg' },
  ];

  suche = signal('');
  roestung = signal('alle');
  hoechstpreis = signal(2200);
  mahlgrad = signal('ganze Bohne');
  warenkorb = signal<Record<string, number>>({});

  treffer = computed(() => {
    const wort = this.suche().trim().toLowerCase();

    return this.sorten.filter(
      (sorte) =>
        (this.roestung() === 'alle' || sorte.roestung === this.roestung()) &&
        sorte.preis <= this.hoechstpreis() &&
        `${sorte.name} ${sorte.herkunft}`.toLowerCase().includes(wort),
    );
  });
  anzahl = computed(() => Object.values(this.warenkorb()).reduce((alle, menge) => alle + menge, 0));
  summe = computed(() =>
    this.sorten.reduce((alle, sorte) => alle + sorte.preis * (this.warenkorb()[sorte.id] ?? 0), 0),
  );
  fortschritt = computed(() => Math.min(100, (this.summe() / 4000) * 100));

  euro(cent: number) {
    return `${(cent / 100).toFixed(2).replace('.', ',')} €`;
  }

  mengeVon(id: string) {
    return this.warenkorb()[id] ?? 0;
  }

  lege(id: string) {
    this.warenkorb.update((korb) => ({ ...korb, [id]: (korb[id] ?? 0) + 1 }));
  }
}
