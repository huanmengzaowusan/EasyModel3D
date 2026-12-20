import { BrowserWindow, Menu, app, shell } from 'electron';
import path from 'node:path';
import { registerIpcHandlers } from './ipc';
import { isCloseConfirmed, requestCloseConfirmation } from './ipc/windowClose';

const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    backgroundColor: '#14151b',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // 渲染进程不启用 NodeIntegration，preload 通过 contextBridge 暴露受控 API。
      // 关闭 sandbox 是为了让 preload 可以复用 electron/ipc/channels.ts 单一来源。
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // 禁止应用内导航与新窗口，外链交给系统浏览器处理。
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const allowed = DEV_SERVER_URL ? url.startsWith(DEV_SERVER_URL) : url.startsWith('file://');
    if (!allowed) {
      event.preventDefault();
    }
  });

  // 工程有未保存修改时，关闭请求交由渲染进程确认后再放行。
  mainWindow.on('close', (event) => {
    if (isCloseConfirmed()) {
      return;
    }
    event.preventDefault();
    requestCloseConfirmation(() => mainWindow);
  });

  if (DEV_SERVER_URL) {
    void mainWindow.loadURL(DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

void app.whenReady().then(() => {
  console.log(
    `[EasyModel 3D] v${app.getVersion()} 启动，模式：${DEV_SERVER_URL ? '开发' : '生产'}`,
  );
  // 使用应用内实现的菜单栏，隐藏 Electron 默认菜单。
  Menu.setApplicationMenu(null);
  registerIpcHandlers(() => mainWindow);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
