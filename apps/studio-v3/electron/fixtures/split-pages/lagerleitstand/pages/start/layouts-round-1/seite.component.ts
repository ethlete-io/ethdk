export class Seite {
  ansichten = [
    { id: 'alle', name: 'Alle' },
    { id: 'offen', name: 'Offen' },
    { id: 'arbeit', name: 'In Arbeit' },
    { id: 'spaet', name: 'Verspätet' },
  ];
  auftraege = [
    { nr: 'A-4711', kunde: 'Elektro Wiedemann', positionen: 12, termin: 'heute 15:00', status: 'arbeit', fertig: 60, zone: 'B' },
    { nr: 'A-4712', kunde: 'Haustechnik Kolb', positionen: 4, termin: 'heute 12:00', status: 'spaet', fertig: 25, zone: 'A' },
    { nr: 'A-4713', kunde: 'Bäckerei Sommer', positionen: 7, termin: 'morgen 08:00', status: 'offen', fertig: 0, zone: 'C' },
    { nr: 'A-4714', kunde: 'Gartenbau Ilg', positionen: 23, termin: 'heute 17:00', status: 'arbeit', fertig: 80, zone: 'D' },
    { nr: 'A-4715', kunde: 'Praxis Dr. Haas', positionen: 3, termin: 'heute 11:00', status: 'spaet', fertig: 90, zone: 'A' },
    { nr: 'A-4716', kunde: 'Schreinerei Vogt', positionen: 9, termin: 'morgen 10:00', status: 'offen', fertig: 0, zone: 'B' },
  ];
  verlauf = [30, 55, 70, 100, 85, 40, 65, 50];

  ansicht = signal('alle');
  filter = signal('');
  auswahl = signal<string | null>('A-4712');

  sichtbar = computed(() => {
    const wort = this.filter().trim().toLowerCase();

    return this.auftraege.filter(
      (auftrag) =>
        (this.ansicht() === 'alle' || auftrag.status === this.ansicht()) &&
        `${auftrag.nr} ${auftrag.kunde}`.toLowerCase().includes(wort),
    );
  });
  gewaehlt = computed(() => this.auftraege.find((auftrag) => auftrag.nr === this.auswahl()));
  titel = computed(() => this.ansichten.find((eintrag) => eintrag.id === this.ansicht())!.name + ' · Aufträge');
  gesamtPositionen = computed(() => this.auftraege.reduce((summe, auftrag) => summe + auftrag.positionen, 0));

  zahl(status: string) {
    return this.auftraege.filter((auftrag) => auftrag.status === status).length;
  }

  statusText(status: string) {
    return status === 'spaet' ? 'Verspätet' : status === 'arbeit' ? 'In Arbeit' : 'Offen';
  }
}
