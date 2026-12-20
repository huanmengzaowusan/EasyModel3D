/**
 * 阶段 2 视口实机验证脚本。
 *
 * 用 Electron 打开已构建的渲染界面，离屏驱动真实鼠标交互（旋转 / 缩放 / 重置 / 适配），
 * 读取视口 HUD 中的真实相机数据，并保存截图与验证报告。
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

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function collectConsoleMessages() {
  const messages = [];
  return {
    messages,
    handler(_event, ...rest) {
      for (const item of rest) {
        if (typeof item === 'string' && item.length > 0) {
          messages.push(item);
          break;
        }
        if (item && typeof item === 'object' && typeof item.message === 'string') {
          messages.push(item.message);
          break;
        }
      }
    },
  };
}

const DRAG_SCRIPT = `(() => {
  const canvas = document.querySelector('.em-viewport__stage canvas');
  if (!canvas) {
    return { ok: false, reason: 'canvas-missing' };
  }
  // 合成指针事件没有真实的活动指针，屏蔽指针捕获以免抛出异常中断控制器。
  canvas.setPointerCapture = () => {};
  canvas.releasePointerCapture = () => {};
  const rect = canvas.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const make = (type, x, y, buttons) =>
    new PointerEvent(type, {
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      buttons,
      clientX: x,
      clientY: y,
      bubbles: true,
      cancelable: true,
      view: window,
    });
  canvas.dispatchEvent(make('pointerdown', cx, cy, 1));
  document.dispatchEvent(make('pointermove', cx + 150, cy + 80, 1));
  document.dispatchEvent(make('pointerup', cx + 150, cy + 80, 0));
  return { ok: true, canvas: [canvas.width, canvas.height] };
})()`;

const WHEEL_SCRIPT = `(() => {
  const canvas = document.querySelector('.em-viewport__stage canvas');
  if (!canvas) {
    return { ok: false, reason: 'canvas-missing' };
  }
  const rect = canvas.getBoundingClientRect();
  canvas.dispatchEvent(
    new WheelEvent('wheel', {
      deltaY: -400,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
      bubbles: true,
      cancelable: true,
    }),
  );
  return { ok: true };
})()`;

const READ_HUD = `(() => {
  const read = (id) => {
    const node = document.querySelector('[data-testid="' + id + '"]');
    return node ? node.textContent.trim() : null;
  };
  return {
    camera: read('viewport-camera'),
    stats: read('viewport-stats'),
    badge: read('viewport-engine-badge'),
    error: read('viewport-error'),
    gridPressed: document.querySelector('[data-testid="viewport-toggle-grid"]')?.getAttribute('aria-pressed'),
    axesPressed: document.querySelector('[data-testid="viewport-toggle-axes"]')?.getAttribute('aria-pressed'),
  };
})()`;

const READ_THEME = `(() => document.querySelector('.em-app')?.dataset.theme || null)()`;

const WEBGL_INFO = `(() => {
  const canvas = document.querySelector('.em-viewport__stage canvas');
  if (!canvas) {
    return null;
  }
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  if (!gl) {
    return null;
  }
  return {
    version: gl.getParameter(gl.VERSION),
    vendor: gl.getParameter(gl.VENDOR),
    renderer: gl.getParameter(gl.RENDERER),
    width: canvas.width,
    height: canvas.height,
  };
})()`;

app.whenReady().then(async () => {
  let win = null;
  const report = { webgl: null, steps: [], consoleErrors: [] };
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

    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    ipcMain.removeHandler('app:get-info');
    ipcMain.handle('app:get-info', () => ({
      appVersion: pkg.version,
      platform: process.platform,
      electronVersion: process.versions.electron || '',
      chromeVersion: process.versions.chrome || '',
      nodeVersion: process.versions.node || '',
    }));

    const collector = collectConsoleMessages();
    win.webContents.on('console-message', collector.handler);

    let latestImage = null;
    win.webContents.on('paint', (_event, dirty, image) => {
      if (dirty) {
        latestImage = image;
      }
    });

    await win.loadFile(rendererFile);
    win.webContents.startPainting();

    fs.mkdirSync(outputDir, { recursive: true });
    const capture = async (name) => {
      await wait(400);
      if (!latestImage) {
        throw new Error('未收到离屏绘制帧');
      }
      const outputPath = path.join(outputDir, name);
      fs.writeFileSync(outputPath, latestImage.toPNG());
      report.steps.push({ screenshot: name });
      return outputPath;
    };

    // 等待三维画布挂载
    const canvasReady = await win.webContents.executeJavaScript(
      `new Promise((resolve) => {
        const started = Date.now();
        const timer = setInterval(() => {
          if (document.querySelector('.em-viewport__stage canvas')) {
            clearInterval(timer);
            resolve(true);
          } else if (Date.now() - started > 10000) {
            clearInterval(timer);
            resolve(false);
          }
        }, 100);
      })`,
    );
    report.canvasReady = canvasReady;
    if (!canvasReady) {
      throw new Error('三维画布未在 10 秒内挂载');
    }

    // 主题会持久化到 localStorage，先归一化为深色，保证每次验证起点一致。
    const clickMenuItem = async (menuLabel, itemLabel) => {
      await win.webContents.executeJavaScript(
        `Array.from(document.querySelectorAll('.em-menubar__trigger')).find((n) => n.textContent.trim() === '${menuLabel}')?.click();`,
      );
      await wait(300);
      await win.webContents.executeJavaScript(
        `Array.from(document.querySelectorAll('.em-menu__item-label')).find((n) => n.textContent.trim() === '${itemLabel}')?.closest('button')?.click();`,
      );
      await wait(400);
    };

    const currentTheme = await win.webContents.executeJavaScript(READ_THEME);
    report.startTheme = currentTheme;
    if (currentTheme !== 'dark') {
      await clickMenuItem('视图', '切换主题');
    }
    report.normalizedTheme = await win.webContents.executeJavaScript(READ_THEME);

    await wait(1200);
    report.webgl = await win.webContents.executeJavaScript(WEBGL_INFO);
    report.initial = await win.webContents.executeJavaScript(READ_HUD);
    await capture('phase2-viewport.png');

    // 旋转
    const drag = await win.webContents.executeJavaScript(DRAG_SCRIPT);
    await wait(800);
    report.afterRotate = await win.webContents.executeJavaScript(READ_HUD);
    report.steps.push({ action: 'drag-rotate', result: drag });
    await capture('phase2-rotate.png');

    // 滚轮缩放
    const wheel = await win.webContents.executeJavaScript(WHEEL_SCRIPT);
    await wait(800);
    report.afterZoom = await win.webContents.executeJavaScript(READ_HUD);
    report.steps.push({ action: 'wheel-zoom', result: wheel });
    await capture('phase2-zoom.png');

    // 适配模型
    await win.webContents.executeJavaScript(
      'document.querySelector(\'[data-testid="viewport-fit-model"]\').click();',
    );
    await wait(800);
    report.afterFit = await win.webContents.executeJavaScript(READ_HUD);
    await capture('phase2-fit.png');

    // 网格与坐标轴开关
    await win.webContents.executeJavaScript(
      'document.querySelector(\'[data-testid="viewport-toggle-grid"]\').click();',
    );
    await win.webContents.executeJavaScript(
      'document.querySelector(\'[data-testid="viewport-toggle-axes"]\').click();',
    );
    await wait(800);
    report.afterToggle = await win.webContents.executeJavaScript(READ_HUD);
    await capture('phase2-hide-grid-axes.png');

    // 恢复并重置视角
    await win.webContents.executeJavaScript(
      'document.querySelector(\'[data-testid="viewport-toggle-grid"]\').click();',
    );
    await win.webContents.executeJavaScript(
      'document.querySelector(\'[data-testid="viewport-toggle-axes"]\').click();',
    );
    await win.webContents.executeJavaScript(
      'document.querySelector(\'[data-testid="viewport-reset-view"]\').click();',
    );
    await wait(800);
    report.afterReset = await win.webContents.executeJavaScript(READ_HUD);
    await capture('phase2-reset.png');

    // 窗口缩放：验证 renderer 与相机宽高比同步
    const sizeBefore = await win.webContents.executeJavaScript(WEBGL_INFO);
    win.setSize(1100, 720);
    await wait(900);
    const sizeAfter = await win.webContents.executeJavaScript(WEBGL_INFO);
    report.resize = {
      before: sizeBefore ? [sizeBefore.width, sizeBefore.height] : null,
      after: sizeAfter ? [sizeAfter.width, sizeAfter.height] : null,
    };
    report.afterResize = await win.webContents.executeJavaScript(READ_HUD);
    await capture('phase2-resize.png');
    win.setSize(1440, 900);
    await wait(600);

    // 切换到浅色主题并确认三维场景同步换肤
    await clickMenuItem('视图', '切换主题');
    await wait(600);
    report.afterTheme = await win.webContents.executeJavaScript(READ_HUD);
    report.themeAfterToggle = await win.webContents.executeJavaScript(READ_THEME);
    await capture('phase2-light-theme.png');

    report.consoleErrors = collector.messages.filter((message) =>
      /error|failed|uncaught|warning: /i.test(message),
    );
    report.consoleMessages = collector.messages;

    fs.writeFileSync(
      path.join(outputDir, 'phase2-report.json'),
      JSON.stringify(report, null, 2),
      'utf8',
    );
    console.log('REPORT_BEGIN');
    console.log(JSON.stringify(report, null, 2));
    console.log('REPORT_END');
  } catch (error) {
    console.error('verify failed:', error);
    process.exitCode = 1;
  } finally {
    app.exit(process.exitCode || 0);
  }
});
