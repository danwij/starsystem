// Desktop window. The game itself is plain web code in src/.
import { app, BrowserWindow, Menu, net, shell } from 'electron';
import path from 'node:path';
import { newer } from './src/settings.js';

const DOWNLOADS = 'https://github.com/danwij/starsystem/releases/latest'; // also the link in index.html

app.commandLine.appendSwitch('enable-speech-dispatcher'); // "Read to me" on Linux

app.whenReady().then(() => {
  // No Ctrl+R or Ctrl+W by accident. A Mac needs its app menu for Cmd+Q.
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }]) : null);
  const win = new BrowserWindow({ width: 1280, height: 820, minWidth: 820, minHeight: 600, backgroundColor: '#0b2233', title: 'Star Playground', show: false });
  win.webContents.setWindowOpenHandler(({ url }) => { if (url === DOWNLOADS) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  // Go back to full screen if that is how the game was left. The `true` counts as the click that browsers ask for.
  win.webContents.once('did-finish-load', () => win.webContents.executeJavaScript('game.startFull()', true));
  if (app.isPackaged) win.webContents.once('did-finish-load', async () => {
    try {
      const { tag_name } = await (await net.fetch('https://api.github.com/repos/danwij/starsystem/releases/latest')).json();
      if (newer(tag_name, app.getVersion())) await win.webContents.executeJavaScript("document.getElementById('update').hidden = false");
    } catch {} // no internet: play on
  });
  win.loadFile(path.join(import.meta.dirname, 'src/index.html'));
});
app.on('window-all-closed', () => app.quit());
