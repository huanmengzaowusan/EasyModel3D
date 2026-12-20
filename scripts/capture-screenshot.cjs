/**
 * 阶段验收辅助脚本：用 Electron 打开已构建的渲染界面并截屏。
 * 使用离屏渲染（offscreen），不依赖桌面显示表面，适用于远程桌面 / 虚拟机环境。
 * 仅用于人工验收，不参与应用运行逻辑。
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const rootDir = path.join(__dirname, '..');
const outputDir = path.join(rootDir, 'screenshots');
const rendererFile = path.join(rootDir, 'dist', 'renderer', 'index.html');
const preloadFile = path.join(rootDir, 'dist', 'electron', 'preload.js');

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  let win = null;
  try {
    win = new BrowserWindow({
      width: 1440,
      height: 900,
      show: false,
      backgroundColor: '#14151b',
      webPreferences: {
        offscreen: true,
        preload: preloadFile,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });

    const { registerIpcHandlers } = require(
      path.join(rootDir, 'dist', 'electron', 'ipc', 'index.js'),
    );
    registerIpcHandlers(() => win);

    // 截屏脚本本身不是应用根目录，app.getVersion() 会返回 Electron 版本，
    // 这里改用工程 package.json 的版本号，保证截图与真实应用一致。
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    ipcMain.removeHandler('app:get-info');
    ipcMain.handle('app:get-info', () => ({
      appVersion: pkg.version,
      platform: process.platform,
      electronVersion: process.versions.electron || '',
      chromeVersion: process.versions.chrome || '',
      nodeVersion: process.versions.node || '',
    }));

    let latestImage = null;
    win.webContents.on('paint', (_event, dirty, image) => {
      if (dirty) {
        latestImage = image;
      }
    });

    await win.loadFile(rendererFile);
    win.webContents.startPainting();

    // 等待 React 完成挂载后再进行交互，否则监听器尚未注册。
    await new Promise((resolve) => setTimeout(resolve, 1500));

    if (process.argv[3] === 'menu') {
      await win.webContents.executeJavaScript(
        "document.querySelectorAll('.em-menubar__trigger')[0].click();",
      );
    }

    if (process.argv[3] === 'shortcut') {
      await win.webContents.executeJavaScript(
        "window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));",
      );
    }

    // 等待界面完成首次渲染与异步运行时信息回填。
    await new Promise((resolve) => setTimeout(resolve, 3000));

    if (!latestImage) {
      throw new Error('未收到离屏绘制帧');
    }

    fs.mkdirSync(outputDir, { recursive: true });
    const outputPath = path.join(outputDir, process.argv[2] || 'phase1-ui.png');
    fs.writeFileSync(outputPath, latestImage.toPNG());
    console.log('screenshot saved:', outputPath);
  } catch (error) {
    console.error('capture failed:', error);
    process.exitCode = 1;
  } finally {
    app.exit(process.exitCode || 0);
  }
});
