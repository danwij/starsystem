// Desktop window. The game itself is plain web code in src/.
import { app, BrowserWindow, Menu, shell } from 'electron';
import updater from 'electron-updater';
import { existsSync } from 'node:fs';
import path from 'node:path';

const DOWNLOADS = 'https://github.com/danwij/starsystem/releases/latest'; // also the link in index.html

// Only these can replace themselves: the installed Windows game (the .zip has no uninstaller) and the Linux AppImage. A Mac wants signed updates.
const canUpdate = app.isPackaged && Boolean(process.env.APPIMAGE || existsSync(path.join(path.dirname(app.getPath('exe')), `Uninstall ${app.getName()}.exe`)));
let ready = false;

/** Download the newest version. It installs itself when the game quits. */
async function update(win) {
  const found = await updater.autoUpdater.checkForUpdates();
  if (!await found?.downloadPromise) throw new Error('nothing newer');
  ready = true;
  await win.webContents.executeJavaScript('game.showUpdate("The new version is ready. Start it now!")');
}
/** A click on the link on the start screen. */
async function clickUpdate(win) {
  if (!canUpdate) return shell.openExternal(DOWNLOADS);
  if (ready) return updater.autoUpdater.quitAndInstall(true, true);
  try {
    await win.webContents.executeJavaScript('game.showUpdate("Getting the new version...")');
    await update(win);
  } catch {
    await win.webContents.executeJavaScript('game.showUpdate("There is a new version!")');
    shell.openExternal(DOWNLOADS);
  }
}

app.commandLine.appendSwitch('enable-speech-dispatcher'); // "Read to me" on Linux

app.whenReady().then(() => {
  // No Ctrl+R or Ctrl+W by accident. A Mac needs its app menu for Cmd+Q.
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }]) : null);
  const win = new BrowserWindow({ width: 1280, height: 820, minWidth: 820, minHeight: 600, backgroundColor: '#0b2233', title: 'Star Playground', show: false });
  win.webContents.setWindowOpenHandler(({ url }) => { if (url === DOWNLOADS) clickUpdate(win); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  // Go back to full screen if that is how the game was left. The `true` counts as the click that browsers ask for.
  win.webContents.once('did-finish-load', () => win.webContents.executeJavaScript('game.startFull()', true));
  if (app.isPackaged) win.webContents.once('did-finish-load', () => {
    win.webContents.executeJavaScript('game.checkUpdate()');
    if (canUpdate) update(win).catch(() => {}); // no internet: play on
  });
  win.loadFile(path.join(import.meta.dirname, 'src/index.html'), { query: { version: app.getVersion() } });
});
app.on('window-all-closed', () => app.quit());
