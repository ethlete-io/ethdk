import { navigationAllowed } from './canvas-protocol.mjs';

export const PROTOTYPE_WINDOW_ARGUMENT = '--studio-prototype-window=';

/**
 * Lets the page of `window` open one window of its own, and only under `name`: Electron does not say which frame asks,
 * and a design in the canvas must not open any. `canvas` answers for the canvas in it, null while it is closed.
 */
export const prototypeWindowOf = ({ window, name, canvasOf }) => {
  let opened = null;
  const close = () => opened?.window.close();

  window.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (url !== 'about:blank' || frameName !== name || opened) return { action: 'deny' };

    return {
      action: 'allow',
      overrideBrowserWindowOptions: { useContentSize: true, autoHideMenuBar: true, title: 'Prototyp' },
    };
  });

  window.webContents.on('did-create-window', (child) => {
    const { webContents } = child;
    opened = { window: child, canvas: canvasOf(webContents) };
    webContents.setAudioMuted(true);
    webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const guard = (event) => {
      const { url, isMainFrame } = event;
      if (!navigationAllowed({ url, isMainFrame, byShell: false })) event.preventDefault();
    };
    webContents.on('will-frame-navigate', guard);
    webContents.on('will-redirect', guard);
    // The page of `window` draws this one too: covered and throttled, it would answer a click here late.
    window.webContents.setBackgroundThrottling(false);
    child.once('closed', () => {
      opened = null;
      if (!window.isDestroyed()) window.webContents.setBackgroundThrottling(true);
    });
  });
  window.webContents.on('render-process-gone', close);
  window.once('closed', close);

  return { canvas: () => opened?.canvas ?? null };
};
