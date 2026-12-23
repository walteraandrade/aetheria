const { app, BrowserWindow, Menu, ipcMain, net, protocol } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { resolveAsset } = require('./resolve.cjs');

// Packaged, dist sits next to this file; from the repo, one level up.
const dist = [path.join(__dirname, 'dist'), path.join(__dirname, '..', 'dist')].find((dir) => fs.existsSync(dir));
const smoke = process.argv.includes('--smoke');
const ORIGIN = 'app://game/';

app.setName('aetheria');
// A smoke run must not collide with, or write into, a real player's profile.
if (smoke) app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'aetheria-smoke-')));
// A gamepad press is not a "user gesture", and it must still wake the audio.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const serve = async (request) => {
  const file = resolveAsset(dist, request.url);
  if (!file || !fs.existsSync(file)) return new Response('not found', { status: 404 });
  const response = await net.fetch(pathToFileURL(file).toString());
  const headers = new Headers(response.headers);
  headers.set('Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'");
  return new Response(response.body, { status: response.status, headers });
};

const fromGame = (event) => event.senderFrame?.url.startsWith(ORIGIN) === true;

const runSmoke = async (win) => {
  const fail = (why) => {
    console.error('smoke: failed -', why);
    app.exit(1);
  };
  setTimeout(() => fail('timed out'), 20000);
  win.webContents.on('render-process-gone', () => fail('renderer died'));
  // Ready means the map was fetched and drawn; the colour count means the
  // tiles and sprites reached the canvas, not just the clear colour.
  const probe = `(() => {
    if (!document.body.dataset.ready || !window.aetheria) return 0;
    const cv = document.getElementById('cv');
    const data = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    const seen = new Set();
    for (let i = 0; i < data.length; i += 4 * 97) seen.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
    return seen.size;
  })()`;
  const poll = async () => {
    const colours = await win.webContents.executeJavaScript(probe);
    // A cleared or flat-fallback canvas has a handful of colours, tiles many more.
    if (colours > 12) {
      console.log(`smoke: ok - map loaded, canvas shows ${colours} colours`);
      app.exit(0);
    } else setTimeout(() => void poll(), 250);
  };
  await poll();
};

const createWindow = () => {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    fullscreen: !smoke,
    backgroundColor: '#0a0d14',
    autoHideMenuBar: true,
    title: 'Aetheria',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
      backgroundThrottling: !smoke,
    },
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  if (smoke) win.webContents.once('did-finish-load', () => void runSmoke(win));
  void win.loadURL(ORIGIN);
  return win;
};

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let win = null;
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  ipcMain.on('quit', (e) => { if (fromGame(e)) app.quit(); });
  ipcMain.on('fullscreen', (e, on) => { if (fromGame(e)) win?.setFullScreen(on === true); });
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protocol.handle('app', serve);
    win = createWindow();
  });
}
