export const DESIGN_SERVER_LABELS = {
  start: 'Design-Server starten',
  restart: 'Design-Server neu starten',
  rebuild: 'CLI bauen und neu starten',
  stop: 'Design-Server stoppen',
  stopped: 'Design-Server gestoppt',
  starting: 'Design-Server startet',
  sideWaiting: 'Die Teile erscheinen, sobald der Design-Server läuft.',
  startPhase: {
    starting: 'Design-Server startet',
    'cli-build': 'CLI wird gebaut',
    'app-build': 'Oberfläche wird gebaut',
  },
  startElapsed: (ms: number) => {
    const seconds = Math.floor(ms / 1000);

    return seconds < 60
      ? `seit ${seconds} s`
      : `seit ${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`;
  },
  unanswered: (url: string) => `Design-Server antwortet nicht: ${url}`,
  unansweredHeading: 'Design-Server antwortet nicht',
  unansweredFrom: (url: string) => `Keine Antwort von ${url}`,
  restartButton: 'Neu starten',
  crashed: 'Design-Server abgestürzt',
  crashedAt: ({ time, pid, port }: { time: string; pid: number; port: number }) =>
    `Abgestürzt am ${time} (PID ${pid}, Port ${port})`,
  crashLog: 'Ganzes Log:',
} as const;

export const STUDIO_MENU_LABELS = {
  trigger: 'Studio-Menü',
  panel: 'Studio',
  project: 'Projekt',
  clientRuns: 'Kunden-Läufe',
  openProject: 'Projekt öffnen…',
  scan: 'Checkouts suchen…',
  removeProject: 'Projekt entfernen',
  agentMcp: 'Agent verbinden (MCP)',
  designServer: 'Design-Server',
  reload: 'Neu laden',
  serverStatus: { running: 'läuft', stale: 'veraltet', 'cli-outdated': 'CLI-Build veraltet', stopped: 'gestoppt' },
  shortcuts: 'Tastenkürzel',
  help: 'Hilfe',
  about: 'Über Studio',
} as const;

export const REMOVE_PROJECT_DIALOG_LABELS = {
  title: 'Projekt entfernen',
  question: (name: string) => `${name} aus der Liste entfernen? Der Ordner bleibt.`,
  confirm: 'Entfernen',
  cancel: 'Abbrechen',
} as const;

export const ABOUT_DIALOG_LABELS = {
  title: 'Über Studio',
  close: 'Schließen',
  product: 'Ethlete Studio',
  version: (version: string) => `Version ${version}`,
  license: (endYear: number) => `MIT-Lizenz, © 2025–${endYear} Braune Digital GmbH`,
} as const;

export const AGENT_MCP_DIALOG_LABELS = {
  title: 'Agent verbinden',
  close: 'Schließen',
  intro: (project: string) =>
    `Eine Zeile ausführen. Der Agent bekommt dann die Design-Werkzeuge von Studio für ${project}.`,
  cursor: 'In .cursor/mcp.json des Projekts eintragen.',
  missing: 'Dieser Build bringt kein Design-Tool mit.',
  copy: 'Kopieren',
  copied: 'Kopiert',
} as const;

export const SHORTCUTS_DIALOG_LABELS = {
  title: 'Tastenkürzel',
  close: 'Schließen',
  general: 'Allgemein',
  canvas: 'Canvas',
  palette: 'Suche und Befehle',
  shortcuts: 'Tastenkürzel',
  fitAll: 'Alle Frames zeigen',
  fitFocused: 'Gewählten Frame zeigen',
  actualSize: 'Auf 100 % zoomen',
  pan: 'Verschieben beim Ziehen',
  deselect: 'Auswahl aufheben',
} as const;

export const CODE_LABELS = {
  host: 'Host geändert - Studio neu starten',
  cli: 'CLI geändert - neu starten',
  frontend: 'Oberfläche geändert - neu starten',
  restart: 'Neu starten',
  reloading: 'Studio startet neu',
  reloadingHint: 'Die Oberfläche lädt, sobald ihr Server wieder antwortet.',
  restartFailedTitle: 'Neustart fehlgeschlagen',
  restartFailedMessage: 'Der Design-Server antwortet nicht. Das Log steht im Studio-Menü.',
} as const;

export const SCAN_CHECKOUTS_LABELS = {
  found: (count: number) => (count === 1 ? '1 Checkout gefunden' : `${count} Checkouts gefunden`),
  none: 'Keine neuen Checkouts gefunden',
  failedTitle: 'Checkouts nicht durchsucht',
} as const;

export const OPEN_FOLDER_LABELS = {
  refusedTitle: 'Ordner nicht geöffnet',
  refusedMessage: 'In diesem Ordner liegt keine Design-Arbeit.',
} as const;

export const TITLE_BAR_LABELS = {
  search: (product: string, part: string) => `Suchen in ${[product, part].filter(Boolean).join(', ')}`,
  update: 'Update',
  window: {
    minimize: 'Minimieren',
    maximize: 'Maximieren',
    restore: 'Wiederherstellen',
    close: 'Schließen',
  },
} as const;

export const COMMAND_PALETTE_LABELS = {
  label: 'Befehlsrahmen',
  inventory: 'Inventory',
  agentMcp: 'Agent verbinden (MCP)',
  placeholder: 'Parts, Seiten, Skizzen und Befehle suchen',
  recent: 'Zuletzt geöffnet',
  groups: { part: 'Parts', page: 'Seiten', sketch: 'Skizzen', command: 'Befehle' },
  hints: { part: 'Part', page: 'Seite', sketch: 'Skizze', command: 'Befehl' },
  none: 'Nichts gefunden',
  noneFor: (query: string) => `Für „${query}“ gibt es keinen Part, keine Seite und keine Skizze.`,
  start: 'Noch nichts zuletzt geöffnet. Tippe einen Namen oder Befehl.',
  startShortcut: 'öffnet die Suche von überall.',
  select: '↑↓ wählen',
  open: '↵ öffnen',
  close: 'Esc schließen',
} as const;

export const UPDATE_DIALOG_LABELS = {
  label: 'Update installieren',
  question: (version: string) => `Update auf v${version} installieren?`,
  note: 'Studio startet dafür neu.',
  later: 'Später',
  restart: 'Neu starten',
} as const;

export const SHELL_LABELS = {
  designSystem: 'Design-System',
  sdkQuestion: 'Ethlete SDK',
  sdkChoices: { sdk: 'Erbt vom SDK', own: 'Eigenständig' },
  preset: 'Voreinstellung',
  startServer: 'Starte den Design-Server, um das Design-System zu sehen.',
  noParts: 'Dieses Produkt hat noch keine Teile.',
  transferred: 'übertragen',
  markTransferred: 'Als übertragen markieren',
  surfaceTheme: 'Oberflächen-Theme',
  colorTheme: 'Farb-Theme',
  sideWidth: 'Breite der Seitenleiste',
  studio: 'Studio',
  hidePanel: 'Panel ausblenden',
} as const;

export const EXCEPTIONS_LABELS = {
  toggle: 'Ausnahmen',
  pending: 'offen',
  approve: 'Freigeben',
} as const;
