# Testskript Studio v3: Änderungsmodus, Teile, SDK-Basis (C2, C4, C5)

Ein Durchgang für Tom, etwa 20 Minuten. Jeder Schritt sagt, was man klickt und was man sehen soll. Was nicht stimmt, sagst du einfach mit der Schrittnummer.

## Vorbereitung

1. Zwei Terminals: `npx nx run studio-v3:serve`, dann `npx nx run studio-v3:app`.
2. Oben links bei „proj“ auf „Wechseln“ und den vorbereiteten Ordner `/home/tom/dev/v3-test-frischling` wählen. Darin liegt Frischling mit fertiger Startseite und „Erbt vom SDK“. Die Produktauswahl ist danach leer: oben Frischling wählen.

## A. Neues Produkt mit Basis (C5, B1804)

1. „Neues Produkt“: „Erbt vom SDK“ ist vorausgewählt, daneben steht „Eigenständig“.
2. „Eigenständig“ wählen, oben die Produktauswahl zurück auf Frischling stellen, dann wieder „Neues Produkt“ öffnen: „Erbt vom SDK“ ist wieder gewählt. Bis B1833 bleibt das Formular beim Wechsel offen und behält „Eigenständig“.
3. Optional mit echtem Agent: „Erbt vom SDK“ → „Anlegen“, eine Idee eintippen. Das neue Produkt behält die Basis auch nach einem Neustart von Studio.

## B. Änderungsmodus auf der Startseite (C2)

1. Frischling → Startseite. Im Baum „Produkte“ anklicken: Der Abschnitt ist auf Desktop und Mobil markiert, unten erscheinen „Nach oben“, „Nach unten“, „Weglassen“ und „Durch etwas anderes ersetzen“.
2. „Nach oben“: Der Abschnitt tauscht mit „Vorteile“ im Baum und auf der Seite. Zoom und Ausschnitt bleiben.
3. „Nach unten“: Der Abschnitt steht wieder an seinem Platz.
4. „Fragen“ → „Weglassen“: Der Abschnitt verschwindet aus Baum und Seite.
5. „Bühne“ → „Durch etwas anderes ersetzen“ und im Chat einen Wunsch schreiben, z. B. „ein Aufruf zum Shop“. Eine Runde mit 2–4 Vorschlägen erscheint unter „Aktuell“, die Überschrift ist die kurze Notiz des Agents.
6. Einen Vorschlag übernehmen. Danach ist die Runde weg, der Abschnitt bleibt gewählt, Zoom und Ausschnitt bleiben (B1806), und im Baum steht der Name des Vorschlags statt eines zweiten „Bühne“ (B1805).
7. Bei einer weiteren Runde „Nichts davon“ mit einer Notiz: Der Agent antwortet mit einer neuen Runde.

## C. Pin auf ein Teil, Teil-Runde (C4)

1. Kommentar-Werkzeug (Sprechblase unten), dann auf den Hauptbutton der Bühne klicken. Oben im Formular steht „Desktop · Bühne · Hauptbutton“, darunter die Frage „Warum weicht dieses Bauteil vom SDK ab?“.
2. Einen Kommentar und einen Grund eintippen (z. B. „Marke braucht einen eckigen Hauptbutton“) → „Hinzufügen“ → „1 Kommentar senden“.
3. Der Agent antwortet mit einer Teil-Runde: Im Baum unter Startseite erscheint „Hauptbutton“. Jeder Vorschlag zeigt den Button in der Bühne und im Newsletter.
4. Einen Vorschlag übernehmen: Beide Stellen zeigen den neuen Button, der Pin ist weg, und der Ausschnitt ist nicht leer.

## D. Teile-Übersicht (C5)

1. Links „Teile“: Hauptbutton, Zweitbutton, Kopfbutton und Karte erscheinen, jedes nur einmal. Nur Teile, die die Seite benutzt.
2. Je Button vier Zustände: Standard, Hover (sichtbar anders, Schrift bleibt gut lesbar, B1818), Fokus (mit Ring), Deaktiviert.
3. Nur nach C sichtbar: Hauptbutton zeigt „überschrieben“ und den Grund aus Schritt C2. Die anderen Teile zeigen „geerbt“.
4. Bei „Karte“ auf „Newsletter 1“ klicken: Die Übersicht schließt, der Newsletter ist gewählt und auf der Seite zu sehen. Dasselbe in der Mobil-Ansicht allein (heranzoomen).
5. Gegenprobe: ein Produkt mit „Eigenständig“ zeigt in der Übersicht keine „geerbt/überschrieben“-Angaben.

## E. SDK-Regeln (C5)

Davon siehst du normalerweise nichts: Der Agent korrigiert einen Regelverstoß (Kontrast, Flächenstufen, Farbnamen, `--et-*`-Nutzung) selbst. Nur wenn er zweimal scheitert, steht eine Zeile „SDK-Regel … nicht behoben: …“ im Chat. Wenn du in A3 oder B5 eine solche Zeile siehst, bitte melden.
