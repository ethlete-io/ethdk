/**
 * Tracks the newest start revision of each shown page and the turns waiting until the canvas scanned it.
 * A wait ends when the canvas reports that revision, at once when no page of that product is visible, after
 * `waitMs` at most. `onSettled(revision, target)` runs once per started revision.
 */
export const coveredTextWaitsOf = ({ waitMs, onSettled }) => {
  const latest = new Map();
  const pending = new Map();
  let visible = null;

  const settle = (shownKey) => {
    const wait = pending.get(shownKey);
    if (!wait) return;
    pending.delete(shownKey);
    clearTimeout(wait.timer);
    for (const revision of wait.revisions) onSettled(revision, wait.target);
    wait.resolve();
  };
  const settleHidden = () => {
    for (const shownKey of [...pending.keys()]) if (shownKey !== visible) settle(shownKey);
  };

  return {
    started: (shownKey, { revision, sections, target }) => {
      latest.set(shownKey, { revision, target });
      if (!sections || visible !== shownKey) {
        settle(shownKey);
        onSettled(revision, target);

        return undefined;
      }
      const wait = pending.get(shownKey);
      if (wait) {
        clearTimeout(wait.timer);
        wait.revisions.push(revision);
        wait.target = target;
        wait.timer = setTimeout(() => settle(shownKey), waitMs);

        return wait.promise;
      }
      let resolve;
      const promise = new Promise((done) => (resolve = done));
      pending.set(shownKey, {
        revisions: [revision],
        target,
        promise,
        resolve,
        timer: setTimeout(() => settle(shownKey), waitMs),
      });

      return promise;
    },
    pendingOf: (shownKey) => pending.get(shownKey)?.promise,
    /** Returns the target the report measured, or null when it measured an older revision. */
    reported: ({ revision, sections }) => {
      if (revision === null) {
        visible = null;
        settleHidden();

        return null;
      }
      const match = [...latest].find(([, entry]) => entry.revision === revision);
      if (!match) return null;
      const [shownKey, { target }] = match;
      visible = sections ? shownKey : null;
      settle(shownKey);
      settleHidden();

      return target;
    },
    forget: (matches) => {
      for (const shownKey of [...latest.keys(), ...pending.keys()]) {
        if (!matches(shownKey)) continue;
        settle(shownKey);
        latest.delete(shownKey);
        if (visible === shownKey) visible = null;
      }
    },
    clear: () => {
      for (const shownKey of [...pending.keys()]) settle(shownKey);
      latest.clear();
      visible = null;
    },
    retained: () => ({ pages: latest.size, waits: pending.size }),
  };
};
