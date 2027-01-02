const { contextBridge, ipcRenderer, webUtils } = require('electron');

const SHELL_ENTRY_ARGUMENT = '--studio-shell-entry=';
const shellEntry = process.argv.find((argument) => argument.startsWith(SHELL_ENTRY_ARGUMENT));
const PROTOTYPE_WINDOW_ARGUMENT = '--studio-prototype-window=';
const prototypeWindow = process.argv
  .find((argument) => argument.startsWith(PROTOTYPE_WINDOW_ARGUMENT))
  ?.slice(PROTOTYPE_WINDOW_ARGUMENT.length);
const isShellEntry =
  shellEntry !== undefined && location.href.split('#')[0] === shellEntry.slice(SHELL_ENTRY_ARGUMENT.length);

if (isShellEntry)
  contextBridge.exposeInMainWorld('studioV3', {
    canvasUrl: 'studio-canvas://canvas/canvas.html',
    prototypeWindow,
    project: () => ipcRenderer.invoke('project:get'),
    openProject: () => ipcRenderer.invoke('project:open'),
    openInEditor: () => ipcRenderer.invoke('project:open-in-editor'),
    startChat: (request) => ipcRenderer.invoke('chat:start', request),
    send: (request) => ipcRenderer.invoke('chat:send', request),
    stop: (request) => ipcRenderer.invoke('chat:stop', request),
    takeBack: (request) => ipcRenderer.invoke('chat:take-back', request),
    holdPlace: (request) => ipcRenderer.invoke('chat:hold-place', request),
    letPlaceGo: (request) => ipcRenderer.invoke('chat:let-place-go', request),
    answer: (request) => ipcRenderer.invoke('chat:answer', request),
    answerBeside: (request) => ipcRenderer.invoke('chat:answer-beside', request),
    answerNextPage: (request) => ipcRenderer.invoke('chat:next-page', request),
    agentSettings: (claudeConfigDir) => ipcRenderer.invoke('agent-settings:get', claudeConfigDir),
    setAgentSettings: (settings, shownKey) => ipcRenderer.invoke('agent-settings:set', settings, shownKey),
    rememberView: (change) => ipcRenderer.invoke('view:remember', change),
    watchProduct: (request) => ipcRenderer.invoke('product:watch', request),
    showPage: (request) => ipcRenderer.invoke('page:show', request),
    openComponent: (request) => ipcRenderer.invoke('component:open', request),
    adopt: (request) => ipcRenderer.invoke('option:adopt', request),
    undoState: (request) => ipcRenderer.invoke('state:undo', request),
    redoState: (request) => ipcRenderer.invoke('state:redo', request),
    goToState: (request) => ipcRenderer.invoke('state:go', request),
    addComment: (request) => ipcRenderer.invoke('comment:add', request),
    updateComment: (request) => ipcRenderer.invoke('comment:update', request),
    deleteComment: (request) => ipcRenderer.invoke('comment:delete', request),
    swapImage: (request) => ipcRenderer.invoke('image:swap', request),
    picturePath: (file) => webUtils.getPathForFile(file),
    pickPictures: () => ipcRenderer.invoke('pictures:pick'),
    readPictures: (paths) => ipcRenderer.invoke('pictures:read', paths),
    holdPictures: (files) => ipcRenderer.invoke('pictures:hold', files),
    orderPieces: (request) => ipcRenderer.invoke('pieces:order', request),
    fixedPieceOrder: (request) => ipcRenderer.invoke('pieces:fixed', request),
    setDataRow: (request) => ipcRenderer.invoke('data:row', request),
    placeDrawing: (request) => ipcRenderer.invoke('component:place', request),
    removePrinciple: (request) => ipcRenderer.invoke('principle:remove', request),
    canvasWork: (place) => ipcRenderer.invoke('canvas:work', place),
    showStudio: () => ipcRenderer.invoke('window:show'),
    showBrowserStates: () => ipcRenderer.invoke('canvas:browser-states'),
    fault: {
      onKey: (listener) => {
        const handler = () => listener();
        ipcRenderer.on('fault:key', handler);
        return () => ipcRenderer.removeListener('fault:key', handler);
      },
      press: (where) => ipcRenderer.invoke('fault:press', where),
      record: (id, text) => ipcRenderer.invoke('fault:record', id, text),
      stop: (where) => ipcRenderer.invoke('fault:stop', where),
      keep: (id, text) => ipcRenderer.invoke('fault:keep', id, text),
      drop: (id) => ipcRenderer.invoke('fault:drop', id),
    },
    answerNamedStates: (answer) => ipcRenderer.invoke('canvas:named-states', answer),
    onEvent: (listener) => {
      const handler = (_event, event) => listener(event);
      ipcRenderer.on('studio:event', handler);
      return () => ipcRenderer.removeListener('studio:event', handler);
    },
  });
