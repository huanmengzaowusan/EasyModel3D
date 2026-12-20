/**
 * 阶段 3 建模实机验证脚本。
 *
 * 用 Electron 打开已构建的渲染界面，真实点击工具栏的基础几何体按钮，
 * 读取模型树、属性面板与视口 HUD 中的真实渲染数据，并保存截图与验证报告。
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

const READ_STATE = `(() => {
  const read = (selector) => {
    const node = document.querySelector(selector);
    return node ? node.textContent.trim() : null;
  };
  const treeNodes = Array.from(
    document.querySelectorAll('.em-tree__node--button .em-tree__label'),
  )
    .map((node) => node.textContent.trim())
    .filter((text) => text !== '实体' && text !== '草图' && text !== '特征' && text !== '网格');
  return {
    treeNodes,
    objectCount: read('.em-model-tree .em-badge'),
    hud: read('[data-testid="viewport-stats"]'),
    camera: read('[data-testid="viewport-camera"]'),
    propertiesName: read('[data-testid="properties-object-name"]'),
    propertiesType: read('[data-testid="properties-object-type"]'),
    propertiesParameters: read('[data-testid="properties-parameters"]'),
    propertiesTransform: read('[data-testid="properties-transform"]'),
    status: read('.em-statusbar__group:first-child .em-statusbar__item'),
  };
})()`;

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
      await wait(500);
      if (!latestImage) {
        throw new Error('未收到离屏绘制帧');
      }
      const outputPath = path.join(outputDir, name);
      fs.writeFileSync(outputPath, latestImage.toPNG());
      report.steps.push({ screenshot: name });
      return outputPath;
    };

    const canvasReady = await win.webContents.executeJavaScript(
      `new Promise((resolve) => {
        const started = Date.now();
        const timer = setInterval(() => {
          if (document.querySelector('.em-viewport__stage canvas')) {
            clearInterval(timer);
            resolve(true);
          } else if (Date.now() - started > 15000) {
            clearInterval(timer);
            resolve(false);
          }
        }, 100);
      })`,
    );
    report.canvasReady = canvasReady;
    if (!canvasReady) {
      throw new Error('三维画布未在 15 秒内挂载');
    }

    await wait(1200);
    report.webgl = await win.webContents.executeJavaScript(WEBGL_INFO);
    report.initial = await win.webContents.executeJavaScript(READ_STATE);

    const clickToolbar = async (label) => {
      const clicked = await win.webContents.executeJavaScript(
        `(() => {
          const button = Array.from(document.querySelectorAll('.em-toolbar__button')).find(
            (node) => node.textContent.trim() === '${label}',
          );
          if (!button) {
            return false;
          }
          button.click();
          return true;
        })()`,
      );
      if (!clicked) {
        throw new Error(`工具栏按钮未找到：${label}`);
      }
      await wait(900);
    };

    // 依次创建四种基础几何体
    for (const label of ['长方体', '球体', '圆柱体', '圆锥体']) {
      await clickToolbar(label);
      const state = await win.webContents.executeJavaScript(READ_STATE);
      report.steps.push({ action: 'create:' + label, state });
    }
    report.afterCreateAll = await win.webContents.executeJavaScript(READ_STATE);
    await capture('phase3-modeling.png');

    // 隐藏最后一个对象，验证显隐影响真实绘制调用
    const toggleResult = await win.webContents.executeJavaScript(
      `(() => {
        const button = document.querySelector('.em-tree__visibility[aria-pressed="true"]');
        if (!button) {
          return null;
        }
        const label = button.getAttribute('aria-label');
        button.click();
        return label;
      })()`,
    );
    await wait(900);
    report.afterHide = await win.webContents.executeJavaScript(READ_STATE);
    report.steps.push({ action: 'toggle-visibility', toggled: toggleResult });
    await capture('phase3-hide-object.png');

    // 恢复显示
    await win.webContents.executeJavaScript(
      `(() => {
        const button = document.querySelector('.em-tree__visibility[aria-pressed="false"]');
        button?.click();
      })()`,
    );
    await wait(700);

    // 适配模型并重置视角
    await win.webContents.executeJavaScript(
      'document.querySelector(\'[data-testid="viewport-fit-model"]\').click();',
    );
    await wait(900);
    report.afterFit = await win.webContents.executeJavaScript(READ_STATE);
    await capture('phase3-fit-model.png');

    await win.webContents.executeJavaScript(
      'document.querySelector(\'[data-testid="viewport-reset-view"]\').click();',
    );
    await wait(900);
    report.afterReset = await win.webContents.executeJavaScript(READ_STATE);
    await capture('phase3-reset-view.png');

    // 浅色主题下的显示
    await win.webContents.executeJavaScript(
      `(() => {
        const trigger = Array.from(document.querySelectorAll('.em-menubar__trigger')).find(
          (node) => node.textContent.trim() === '视图',
        );
        trigger?.click();
      })()`,
    );
    await wait(400);
    await win.webContents.executeJavaScript(
      `(() => {
        const item = Array.from(document.querySelectorAll('.em-menu__item-label')).find(
          (node) => node.textContent.trim() === '切换主题',
        );
        item?.closest('button')?.click();
      })()`,
    );
    await wait(900);
    report.afterTheme = await win.webContents.executeJavaScript(READ_STATE);
    await capture('phase3-light-theme.png');

    report.consoleErrors = collector.messages.filter((message) =>
      /error|failed|uncaught/i.test(message),
    );
    report.consoleMessages = collector.messages;

    fs.writeFileSync(
      path.join(outputDir, 'phase3-report.json'),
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
