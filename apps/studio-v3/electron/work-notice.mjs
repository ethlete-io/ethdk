const LINES = {
  broken: 'Die Arbeit ist abgebrochen.',
  round: 'Neue Vorschläge sind da.',
  question: 'Eine Frage wartet auf deine Antwort.',
  done: 'Die Arbeit ist fertig.',
};

/** Tells the person on the desktop, without a sound, how the work of a chat ended, unless Studio has the focus; a click calls `open`. A `Notification` of null tells nothing. */
export const workNoticesOf = ({ Notification, isFocused, show }) => {
  // Electron drops the click of a notification that was garbage collected.
  const shown = new Map();

  return ({ key, product, outcome, open }) => {
    if (!Notification?.isSupported() || isFocused()) return;
    const notice = new Notification({ title: product, body: LINES[outcome], silent: true });
    notice.on('click', () => {
      show();
      open();
    });
    shown.get(key)?.close();
    shown.set(key, notice);
    notice.show();
  };
};
