/**
 * 阶段 6 撤销 / 重做实机验证脚本。
 *
 * 在真实的 Electron 进程中验证：
 *   - 创建几何体后撤销按钮可用、重做按钮禁用；
 *   - Ctrl+Z 撤销创建、Ctrl+Y 重做；
 *   - 属性面板修改尺寸后可撤销、可重做；
 *   - 删除对象后可撤销恢复；
 *   - 历史耗尽后撤销按钮禁用、重做按钮可用；
 *   - 全流程无控制台错误。
 *
 * 仅用于人工验收，不参与应用运行逻辑。
 */
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const rootDir = path.join(__dirname, '..');
const outputDir = path.join(rootDir, 'screenshots');
const rendererFile = path.join(rootDir, 'dist', 'renderer', 'index.html');
const preloadFile = path.join(rootDir, 'dist', 'electron', 'preload.js');

app.disableHardwareAcceleration();

app.on('window-all-closed', (event) => {
  event.preventDefault();
});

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

/** 读取界面真实状态：模型树、属性面板、状态栏与撤销 / 重做按钮。 */
const READ_STATE = `(() => {
  const read = (selector) => {
    const node = document.querySelector(selector);
    return node ? node.textContent.trim() : null;
  };
  const valueOf = (selector) => {
    const node = document.querySelector(selector);
    return node ? node.value : null;
  };
  const disabledOf = (testId) => {
    const node = document.querySelector('[data-testid="' + testId + '"]');
    return node ? node.disabled : null;
  };
  return {
    treeLabels: Array.from(
      document.querySelectorAll('.em-tree__node--button .em-tree__label'),
    ).map((node) => node.textContent.trim()),
    objectCount: read('.em-model-tree .em-badge'),
    width: valueOf('[data-testid="properties-parameter-width"]'),
    status: read('.em-statusbar__group:first-child .em-statusbar__item'),
    undoDisabled: disabledOf('toolbar-undo'),
    redoDisabled: disabledOf('toolbar-redo'),
    hud: read('[data-testid="viewport-stats"]'),
  };
})()`;

/** 在属性面板输入框中写入数值并提交。 */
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
  input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  input.blur();
  return true;
})`;

/** 创建离屏窗口并等待三维画布挂载。 */
async function createWindow(collector) {
  const win = new BrowserWindow({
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
  win.webContents.on('console-message', collector.handler);
  await win.loadFile(rendererFile);
  win.webContents.startPainting();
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
  if (!canvasReady) {
    throw new Error('三维画布未在 15 秒内挂载');
  }
  await wait(1200);
  return win;
}

/** 点击工具栏按钮。 */
async function clickToolbar(win, label) {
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
  await wait(700);
}

/** 派发一次真实的 Ctrl+字母 快捷键。 */
async function pressShortcut(win, key) {
  await win.webContents.executeJavaScript(
    `window.dispatchEvent(
      new KeyboardEvent('keydown', { key: '${key}', ctrlKey: true, bubbles: true }),
    );`,
  );
  await wait(700);
}

/** 点击属性面板中的删除按钮。 */
async function clickDelete(win) {
  const clicked = await win.webContents.executeJavaScript(
    `(() => {
      const button = document.querySelector('[data-testid="properties-delete"]');
      if (!button) {
        return false;
      }
      button.click();
      return true;
    })()`,
  );
  if (!clicked) {
    throw new Error('属性面板删除按钮未找到');
  }
  await wait(700);
}

/** 离屏截屏。 */
async function capture(latest, name) {
  await wait(400);
  if (!latest.image) {
    throw new Error('未收到离屏绘制帧');
  }
  const outputPath = path.join(outputDir, name);
  fs.writeFileSync(outputPath, latest.image.toPNG());
  return outputPath;
}

async function run() {
  const collector = collectConsoleMessages();
  const latest = { image: null };
  const report = { phase: '撤销与重做', consoleErrors: [] };
  let win = null;

  try {
    // 注册主进程 IPC 处理器，与真实启动时的行为保持一致。
    const { registerIpcHandlers } = require(
      path.join(rootDir, 'dist', 'electron', 'ipc', 'index.js'),
    );
    registerIpcHandlers(() => win);

    win = await createWindow(collector);
    win.webContents.on('paint', (_event, dirty, image) => {
      if (dirty) {
        latest.image = image;
      }
    });
    fs.mkdirSync(outputDir, { recursive: true });

    // ---------- 初始状态：没有历史，撤销与重做都不可用 ----------
    report.initial = await win.webContents.executeJavaScript(READ_STATE);
    if (report.initial.undoDisabled !== true || report.initial.redoDisabled !== true) {
      throw new Error(
        `初始状态下撤销 / 重做按钮应同时禁用：${report.initial.undoDisabled} / ${report.initial.redoDisabled}`,
      );
    }

    // ---------- 创建几何体：撤销可用、重做不可用 ----------
    await clickToolbar(win, '长方体');
    report.afterCreate = await win.webContents.executeJavaScript(READ_STATE);
    if (report.afterCreate.objectCount !== '1 个对象') {
      throw new Error(`创建后对象数量不符：${report.afterCreate.objectCount}`);
    }
    if (report.afterCreate.undoDisabled !== false) {
      throw new Error('创建后撤销按钮仍处于禁用状态');
    }
    if (report.afterCreate.redoDisabled !== true) {
      throw new Error('创建后重做按钮不应可用');
    }

    // ---------- 修改尺寸：可撤销可重做 ----------
    const widthSet = await win.webContents.executeJavaScript(
      `(${SET_INPUT})('[data-testid="properties-parameter-width"]', '300')`,
    );
    await wait(900);
    if (!widthSet) {
      throw new Error('属性面板宽度输入框未找到');
    }
    report.afterResize = await win.webContents.executeJavaScript(READ_STATE);
    if (Number(report.afterResize.width) !== 300) {
      throw new Error(`尺寸修改未生效：${report.afterResize.width}`);
    }

    await pressShortcut(win, 'z');
    report.afterUndoResize = await win.webContents.executeJavaScript(READ_STATE);
    if (Number(report.afterUndoResize.width) !== 100) {
      throw new Error(`撤销后尺寸未恢复：${report.afterUndoResize.width}`);
    }

    await pressShortcut(win, 'y');
    report.afterRedoResize = await win.webContents.executeJavaScript(READ_STATE);
    if (Number(report.afterRedoResize.width) !== 300) {
      throw new Error(`重做后尺寸未恢复：${report.afterRedoResize.width}`);
    }

    // ---------- 删除对象：撤销后完整恢复 ----------
    await clickDelete(win);
    report.afterDelete = await win.webContents.executeJavaScript(READ_STATE);
    if (report.afterDelete.objectCount !== '0 个对象') {
      throw new Error(`删除后对象数量不符：${report.afterDelete.objectCount}`);
    }

    await pressShortcut(win, 'z');
    report.afterUndoDelete = await win.webContents.executeJavaScript(READ_STATE);
    if (report.afterUndoDelete.objectCount !== '1 个对象') {
      throw new Error(`撤销删除后对象未恢复：${report.afterUndoDelete.objectCount}`);
    }
    if (Number(report.afterUndoDelete.width) !== 300) {
      throw new Error(`撤销删除后尺寸未恢复：${report.afterUndoDelete.width}`);
    }

    // ---------- 历史栈是线性的：撤销按相反顺序逐步回退 ----------
    // 此时历史为 [创建, 修改尺寸参数, 删除]，已撤销「删除」。
    await pressShortcut(win, 'z');
    report.afterUndoResizeAgain = await win.webContents.executeJavaScript(READ_STATE);
    if (report.afterUndoResizeAgain.objectCount !== '1 个对象') {
      throw new Error(
        `撤销尺寸修改后对象应仍在：${report.afterUndoResizeAgain.objectCount}`,
      );
    }
    if (Number(report.afterUndoResizeAgain.width) !== 100) {
      throw new Error(
        `撤销尺寸修改后宽度未恢复：${report.afterUndoResizeAgain.width}`,
      );
    }

    await pressShortcut(win, 'z');
    report.afterUndoCreate = await win.webContents.executeJavaScript(READ_STATE);
    if (report.afterUndoCreate.objectCount !== '0 个对象') {
      throw new Error(`撤销创建后对象未移除：${report.afterUndoCreate.objectCount}`);
    }
    if (report.afterUndoCreate.undoDisabled !== true) {
      throw new Error('历史耗尽后撤销按钮仍可用');
    }
    if (report.afterUndoCreate.redoDisabled !== false) {
      throw new Error('存在可重做操作时重做按钮不可用');
    }

    // ---------- 重做回到有模型的状态 ----------
    await pressShortcut(win, 'y');
    report.afterRedoCreate = await win.webContents.executeJavaScript(READ_STATE);
    if (report.afterRedoCreate.objectCount !== '1 个对象') {
      throw new Error(`重做创建后对象未恢复：${report.afterRedoCreate.objectCount}`);
    }
    if (!report.afterRedoCreate.hud || !/三角面/.test(report.afterRedoCreate.hud)) {
      throw new Error('重做后三维视口未渲染出模型内容');
    }

    report.screenshot = await capture(latest, 'phase6-undo-redo.png');

    report.consoleErrors = collector.messages.filter((message) =>
      /error|failed|uncaught/i.test(message),
    );
    report.consoleMessages = collector.messages;
    report.ok = true;
  } catch (error) {
    report.ok = false;
    report.error = error instanceof Error ? error.message : String(error);
  } finally {
    fs.writeFileSync(
      path.join(outputDir, 'phase6-report.json'),
      JSON.stringify(report, null, 2),
      'utf8',
    );
    console.log('REPORT_BEGIN');
    console.log(JSON.stringify(report, null, 2));
    console.log('REPORT_END');
    if (win && !win.isDestroyed()) {
      win.destroy();
    }
    app.quit();
    process.exitCode = report.ok ? 0 : 1;
  }
}

app.whenReady().then(() => {
  void run();
});
