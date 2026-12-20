/**
 * 阶段 4 选择与变换实机验证脚本。
 *
 * 用 Electron 打开已构建的渲染界面，真实执行：
 * 创建几何体 -> 关闭变换手柄 -> 点击空白清除选择 -> 点击模型重新拾取 ->
 * 属性面板改尺寸与位置 -> 适配模型 -> 删除对象，
 * 读取模型树、属性面板与视口 HUD 中的真实数据，并保存截图与验证报告。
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
  const selected = document.querySelector('.em-tree__node--selected .em-tree__label');
  const valueOf = (selector) => {
    const node = document.querySelector(selector);
    return node ? node.value : null;
  };
  return {
    objectCount: read('.em-model-tree .em-badge'),
    treeNodes: Array.from(
      document.querySelectorAll('.em-tree__node--button .em-tree__label'),
    )
      .map((node) => node.textContent.trim())
      .filter((text) => text !== '实体' && text !== '草图' && text !== '特征' && text !== '网格'),
    selectedTreeNode: selected ? selected.textContent.trim() : null,
    propertiesName: valueOf('[data-testid="properties-name-input"]'),
    propertiesEmpty: Boolean(document.querySelector('.em-properties .em-empty-hint')),
    width: valueOf('[data-testid="properties-parameter-width"]'),
    positionX: valueOf('[data-testid="properties-position-x"]'),
    hud: read('[data-testid="viewport-stats"]'),
    camera: read('[data-testid="viewport-camera"]'),
    status: read('.em-statusbar__group:first-child .em-statusbar__item'),
    transformTools: Array.from(
      document.querySelectorAll('[data-testid^="viewport-transform-"]'),
    ).map((node) => ({
      id: node.getAttribute('data-testid'),
      disabled: node.disabled,
      pressed: node.getAttribute('aria-pressed'),
    })),
  };
})()`;

/** 在属性面板输入框中写入数值并提交（聚焦后失焦，触发真实提交）。 */
const SET_INPUT = `((selector, value) => {
  const input = document.querySelector(selector);
  if (!input) {
    return false;
  }
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  ).set;
  input.focus();
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  // 离屏窗口无法真正获得焦点，这里直接派发 focusout 触发 React 的 onBlur 提交。
  input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  input.blur();
  return true;
})`;

/** 在画布上按相对位置点击（0 ~ 1），屏蔽指针捕获以适配合成事件。 */
const CLICK_CANVAS = `((ratioX, ratioY) => {
  const canvas = document.querySelector('.em-viewport__stage canvas');
  if (!canvas) {
    return null;
  }
  // 合成指针事件没有真实的活动指针，屏蔽指针捕获以免抛出异常中断控制器。
  canvas.setPointerCapture = () => {};
  canvas.releasePointerCapture = () => {};
  const rect = canvas.getBoundingClientRect();
  const clientX = rect.left + rect.width * ratioX;
  const clientY = rect.top + rect.height * ratioY;
  const base = {
    pointerId: 1,
    pointerType: 'mouse',
    isPrimary: true,
    bubbles: true,
    cancelable: true,
    clientX,
    clientY,
    button: 0,
  };
  canvas.dispatchEvent(new PointerEvent('pointerdown', { ...base, buttons: 1 }));
  canvas.dispatchEvent(new PointerEvent('pointerup', { ...base, buttons: 0 }));
  return { clientX, clientY };
})`;

app.whenReady().then(async () => {
  let win = null;
  const report = { steps: [], consoleErrors: [] };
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

    await wait(1500);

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
        throw new Error(`按钮未找到：${label}`);
      }
      await wait(900);
    };

    const clickByTestId = async (testId) => {
      await win.webContents.executeJavaScript(
        `document.querySelector('[data-testid="${testId}"]')?.click();`,
      );
      await wait(900);
    };

    // 1. 创建一个长方体：创建后自动选中，模型树与属性面板同步
    await clickToolbar('长方体');
    report.afterCreate = await win.webContents.executeJavaScript(READ_STATE);
    await capture('phase4-create.png');

    // 2. 关闭变换手柄，避免手柄遮挡模型中心的拾取
    await clickByTestId('viewport-transform-translate');
    report.afterToolOff = await win.webContents.executeJavaScript(READ_STATE);

    // 3. 适配模型，使对象位于视口中心
    await clickByTestId('viewport-fit-model');
    report.afterFit = await win.webContents.executeJavaScript(READ_STATE);

    // 4. 点击画布空白处：清除选择
    const blankPointer = await win.webContents.executeJavaScript(`(${CLICK_CANVAS})(0.04, 0.06)`);
    await wait(700);
    report.afterBlankClick = {
      pointer: blankPointer,
      state: await win.webContents.executeJavaScript(READ_STATE),
    };
    await capture('phase4-cleared.png');

    // 5. 点击模型中心：射线拾取重新选中对象
    const modelPointer = await win.webContents.executeJavaScript(`(${CLICK_CANVAS})(0.5, 0.5)`);
    await wait(700);
    report.afterModelClick = {
      pointer: modelPointer,
      state: await win.webContents.executeJavaScript(READ_STATE),
    };
    await capture('phase4-picked.png');

    // 6. 修改宽度：文档与三维几何同步更新，适配后相机距离应变大
    const widthSet = await win.webContents.executeJavaScript(
      `(${SET_INPUT})('[data-testid="properties-parameter-width"]', '300')`,
    );
    await wait(900);
    report.afterWidthEdit = await win.webContents.executeJavaScript(READ_STATE);
    report.widthSet = widthSet;

    await clickByTestId('viewport-fit-model');
    report.afterWidthFit = await win.webContents.executeJavaScript(READ_STATE);
    await capture('phase4-edit-width.png');

    // 7. 修改位置：变换写回文档
    const positionSet = await win.webContents.executeJavaScript(
      `(${SET_INPUT})('[data-testid="properties-position-x"]', '150')`,
    );
    await wait(700);
    report.afterPositionEdit = await win.webContents.executeJavaScript(READ_STATE);
    report.positionSet = positionSet;

    // 8. 重新开启移动手柄
    await clickByTestId('viewport-transform-translate');
    report.afterToolOn = await win.webContents.executeJavaScript(READ_STATE);
    await capture('phase4-transform-tool.png');

    // 9. 删除对象：模型树、属性面板与视口同时清理
    await clickByTestId('properties-delete');
    report.afterDelete = await win.webContents.executeJavaScript(READ_STATE);
    await capture('phase4-delete.png');

    report.consoleErrors = collector.messages.filter((message) =>
      /error|failed|uncaught/i.test(message),
    );
    report.consoleMessages = collector.messages;

    fs.writeFileSync(
      path.join(outputDir, 'phase4-report.json'),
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
    // 离屏渲染下 app.exit() 会返回非零状态，这里改为优雅退出并显式设置退出码。
    const code = process.exitCode || 0;
    if (win && !win.isDestroyed()) {
      win.destroy();
    }
    app.quit();
    process.exitCode = code;
  }
});
