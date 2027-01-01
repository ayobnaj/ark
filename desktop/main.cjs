/**
 * @file desktop/main.cjs
 * Minimal Electron shell for Game Archive on Windows.
 * Runs the bundled local Express server on loopback (`127.0.0.1:43127`) so IndexedDB
 * stays persistent across restarts and `/api/metadata/*` works natively inside the `.exe`.
 */
const { app, BrowserWindow, shell, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const PREFERRED_PORT = 43127;
let localServer = null;
let mainWindow = null;

function loadOptionalUserEnv() {
  try {
    const envPath = path.join(app.getPath('userData'), '.env');
    if (fs.existsSync(envPath)) {
      require('dotenv').config({ path: envPath, override: false });
    }
  } catch {
    // Ignore optional user .env errors
  }
}

async function bootLocalServer() {
  process.env.GAME_ARCHIVE_SKIP_AUTOSTART = '1';
  process.env.NODE_ENV = 'production';
  loadOptionalUserEnv();

  const serverUrl = pathToFileURL(path.join(__dirname, 'server.mjs')).href;
  const { startServer } = await import(serverUrl);
  const distDir = path.join(__dirname, 'dist');

  try {
    return await startServer({
      port: PREFERRED_PORT,
      host: '127.0.0.1',
      distDir,
      staticOnly: true,
    });
  } catch (err) {
    if (err && err.code === 'EADDRINUSE') {
      return await startServer({
        port: 0,
        host: '127.0.0.1',
        distDir,
        staticOnly: true,
      });
    }
    throw err;
  }
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#090B0E',
    autoHideMenuBar: true,
    title: 'Game Archive',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow) mainWindow.show();
  });

  // Open external links in the user's default system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(`http://127.0.0.1:${port}`)) {
      void shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(`http://127.0.0.1:${port}`)) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(`http://127.0.0.1:${port}`);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      const started = await bootLocalServer();
      localServer = started.server;
      createWindow(started.port);
    } catch (err) {
      dialog.showErrorBox(
        'Game Archive failed to start',
        err instanceof Error ? err.message : String(err)
      );
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    if (localServer) {
      localServer.close();
      localServer = null;
    }
  });
}
