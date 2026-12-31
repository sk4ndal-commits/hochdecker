// Desktop window around the browser game. The game itself knows nothing about Electron.
import { app, BrowserWindow, Menu, net, powerSaveBlocker, protocol } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.join(import.meta.dirname, '..');
// ES modules and saved settings need a real origin, which file:// is not. Changing it would lose everyone's settings.
const ORIGIN = 'app://hochdecker';
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let win = null;

function serve(request) {
  const file = path.join(ROOT, path.normalize(decodeURIComponent(new URL(request.url).pathname)));
  if (!file.startsWith(ROOT + path.sep)) return new Response('Not found', { status: 404 });
  return net.fetch(pathToFileURL(file).href);
}

function open() {
  win = new BrowserWindow({ width: 1280, height: 800, minWidth: 800, minHeight: 500, backgroundColor: '#c3d1da', icon: path.join(ROOT, 'electron/icon.png') });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN + '/')) e.preventDefault(); });
  win.webContents.on('before-input-event', (e, key) => {
    if (key.type !== 'keyDown' || key.isAutoRepeat || key.key !== 'F11') return;
    win.setFullScreen(!win.isFullScreen()); e.preventDefault();
  });
  // Flying with a transmitter does not count as activity, so the screen would go dark mid-flight.
  let awake = null;
  const release = () => { if (awake !== null) powerSaveBlocker.stop(awake); awake = null; };
  win.on('focus', () => { awake ??= powerSaveBlocker.start('prevent-display-sleep'); });
  win.on('blur', release);
  win.on('closed', () => { release(); win = null; });
  win.loadURL(ORIGIN + '/index.html');
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus(); });
  app.on('window-all-closed', () => app.quit());
  // The standard menu has shortcuts, such as Ctrl+W, that would close the game mid-flight. A Mac needs a menu for Cmd+Q.
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { label: 'View', submenu: [{ role: 'togglefullscreen' }] }]) : null);
  app.whenReady().then(() => { protocol.handle('app', serve); open(); });
}
