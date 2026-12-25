const groupAlive = (pid) => {
  try {
    process.kill(-pid, 0);

    return true;
  } catch {
    return false;
  }
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Stops a detached headless Studio and resolves once every process of its group (launcher, xvfb, Electron) is gone.
 * Electron's shutdown still writes into the project, so a test deletes its copy only after this resolves.
 */
export const stopApp = async (app, { termMs = 15_000, killMs = 5_000 } = {}) => {
  if (!app.pid || !groupAlive(app.pid)) return;
  try {
    // Not to the group: that also ends the Xvfb, and Electron dies with its display before its shutdown is done.
    process.kill(app.pid, 'SIGTERM');
  } catch {
    try {
      process.kill(-app.pid, 'SIGTERM');
    } catch {
      return;
    }
  }
  for (const [signal, budget] of [
    [null, termMs],
    ['SIGKILL', killMs],
  ]) {
    if (signal) {
      try {
        process.kill(-app.pid, signal);
      } catch {
        return;
      }
    }
    const end = Date.now() + budget;
    while (Date.now() < end) {
      if (!groupAlive(app.pid)) return;
      await sleep(50);
    }
  }
  throw new Error(`Studio process group ${app.pid} did not exit`);
};
