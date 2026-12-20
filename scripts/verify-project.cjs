/**
 * 阶段 5 工程保存与打开实机验证脚本。
 *
 * 分两个真实的 Electron 进程执行：
 *   第一阶段：创建几何体 -> 修改属性 -> 保存工程 -> 校验磁盘文件 -> 校验最近工程列表 ->
 *             校验自动保存不覆盖手动保存的文件 -> 校验损坏文件给出明确错误 ->
 *             校验未保存更改的关闭确认；
 *   第二阶段（--open-phase）：以全新进程启动应用并打开刚才保存的工程，
 *             校验模型树、属性面板与三维视口与磁盘文件完全一致。
 *
 * 之所以拆成两个进程，是为了让「关闭软件后重新打开」这一验收场景真实成立：
 * 第二阶段的进程内存里没有任何第一阶段的工程数据。
 * 仅用于人工验收，不参与应用运行逻辑。
 */
const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const rootDir = path.join(__dirname, '..');
const outputDir = path.join(rootDir, 'screenshots');
const rendererFile = path.join(rootDir, 'dist', 'renderer', 'index.html');
const preloadFile = path.join(rootDir, 'dist', 'electron', 'preload.js');

app.disableHardwareAcceleration();

// 验证流程需要主动关闭窗口后再继续（例如校验关闭确认），
// 因此阻止 Electron 在最后一个窗口关闭时直接退出进程。
app.on('window-all-closed', (event) => {
  event.preventDefault();
});

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function argValue(name) {
  const prefix = '--' + name + '=';
  const found = process.argv.find((item) => item.startsWith(prefix));
  return found ? found.slice(prefix.length) : null;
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

/** 读取界面真实状态：模型树、属性面板、状态栏与视口 HUD。 */
const READ_STATE = `(() => {
  const read = (selector) => {
    const node = document.querySelector(selector);
    return node ? node.textContent.trim() : null;
  };
  const valueOf = (selector) => {
    const node = document.querySelector(selector);
    return node ? node.value : null;
  };
  return {
    treeLabels: Array.from(
      document.querySelectorAll('.em-tree__node--button .em-tree__label'),
    ).map((node) => node.textContent.trim()),
    objectCount: read('.em-model-tree .em-badge'),
    width: valueOf('[data-testid="properties-parameter-width"]'),
    status: read('.em-statusbar__group:first-child .em-statusbar__item'),
    fileLabel: read('[data-testid="status-bar-file"]'),
    hud: read('[data-testid="viewport-stats"]'),
    title: document.title,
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

/**
 * 清理验证进程自己的自动保存状态。
 *
 * 验证脚本使用独立的 userData 目录（Electron 默认目录），与安装后的应用互不影响；
 * 清理是为了让每次验证都从「没有待恢复内容」的干净状态开始。
 */
function clearAutosaveState() {
  try {
    const dir = path.join(app.getPath('userData'), 'autosave');
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (error) {
    console.log('清理自动保存状态失败：', error instanceof Error ? error.message : String(error));
  }
}

/** 若启动时出现自动保存恢复对话框，先忽略它，避免干扰后续快捷键与操作。 */
async function dismissRecoveryDialog(win) {
  const dismissed = await win.webContents.executeJavaScript(
    `(() => {
      const button = document.querySelector('[data-testid="recovery-discard"]');
      if (!button) {
        return false;
      }
      button.click();
      return true;
    })()`,
  );
  if (dismissed) {
    await wait(500);
  }
  return dismissed;
}

/** 创建离屏窗口并等待三维画布挂载。 */
async function createWindow(collector, onClose) {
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
  if (onClose) {
    win.on('close', onClose);
  }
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

/** 展开一级菜单。 */
async function openMenu(win, menuLabel) {
  const clicked = await win.webContents.executeJavaScript(
    `(() => {
      const trigger = Array.from(document.querySelectorAll('.em-menubar__trigger')).find(
        (node) => node.textContent.trim() === '${menuLabel}',
      );
      if (!trigger) {
        return false;
      }
      trigger.click();
      return true;
    })()`,
  );
  if (!clicked) {
    throw new Error(`一级菜单未找到：${menuLabel}`);
  }
  await wait(400);
}

/** 点击模型树中的对象节点。 */
async function clickTreeNode(win, namePrefix) {
  const clicked = await win.webContents.executeJavaScript(
    `(() => {
      const node = Array.from(
        document.querySelectorAll('.em-tree__node--button .em-tree__label'),
      ).find((item) => item.textContent.trim().startsWith('${namePrefix}'));
      if (!node) {
        return false;
      }
      node.closest('button').click();
      return true;
    })()`,
  );
  if (!clicked) {
    throw new Error(`模型树节点未找到：${namePrefix}`);
  }
  await wait(500);
}

/** 离屏截屏。 */
async function capture(win, latest, name) {
  await wait(400);
  if (!latest.image) {
    throw new Error('未收到离屏绘制帧');
  }
  const outputPath = path.join(outputDir, name);
  fs.writeFileSync(outputPath, latest.image.toPNG());
  return outputPath;
}

// ---------------------------------------------------------------------------
// 第二阶段：以全新进程打开已保存的工程
// ---------------------------------------------------------------------------
async function runOpenPhase() {
  const targetFile = argValue('open-phase');
  const reportPath = argValue('report');
  const collector = collectConsoleMessages();
  const latest = { image: null };
  const report = { phase: '重新打开工程', consoleErrors: [] };

  let win = null;
  try {
    clearAutosaveState();
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [targetFile],
    });

    const { registerIpcHandlers } = require(
      path.join(rootDir, 'dist', 'electron', 'ipc', 'index.js'),
    );
    registerIpcHandlers(() => win);

    win = await createWindow(collector, null);
    report.recoveryDismissed = await dismissRecoveryDialog(win);
    win.webContents.on('paint', (_event, dirty, image) => {
      if (dirty) {
        latest.image = image;
      }
    });

    // 全新进程的初始状态：空工程，证明后续数据完全来自磁盘文件。
    report.beforeOpen = await win.webContents.executeJavaScript(READ_STATE);

    await clickToolbar(win, '打开');
    await wait(1500);
    report.afterOpen = await win.webContents.executeJavaScript(READ_STATE);

    await clickTreeNode(win, '长方体');
    report.afterSelect = await win.webContents.executeJavaScript(READ_STATE);

    fs.mkdirSync(outputDir, { recursive: true });
    report.screenshot = await capture(win, latest, 'phase5-reopened.png');

    if (report.beforeOpen.objectCount !== '0 个对象') {
      throw new Error(`新进程启动时不应残留任何模型：${report.beforeOpen.objectCount}`);
    }
    if (report.afterOpen.objectCount !== '2 个对象') {
      throw new Error(`重新打开后对象数量不符：${report.afterOpen.objectCount}`);
    }
    if (Number(report.afterSelect.width) !== 300) {
      throw new Error(`重新打开后尺寸未恢复：${report.afterSelect.width}`);
    }
    if (!report.afterOpen.hud || !/三角面/.test(report.afterOpen.hud)) {
      throw new Error('重新打开后三维视口未渲染出模型内容');
    }

    report.consoleErrors = collector.messages.filter((message) =>
      /error|failed|uncaught/i.test(message),
    );
    report.consoleMessages = collector.messages;
    report.ok = true;
  } catch (error) {
    report.ok = false;
    report.error = error instanceof Error ? error.message : String(error);
  } finally {
    if (reportPath) {
      fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
    }
    if (win && !win.isDestroyed()) {
      win.destroy();
    }
    app.quit();
    process.exitCode = report.ok ? 0 : 1;
  }
}

// ---------------------------------------------------------------------------
// 第一阶段：建模、保存与各项校验
// ---------------------------------------------------------------------------
async function runSavePhase() {
  // 验证用工程文件放在系统临时目录，避免污染工程目录。
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'em3d-verify-'));
  const projectFile = path.join(workDir, 'DemoPart.em3d');
  const brokenFile = path.join(workDir, 'Broken.em3d');
  const reopenReportPath = path.join(workDir, 'reopen-report.json');
  fs.writeFileSync(brokenFile, '{ 这不是合法的 JSON', 'utf8');

  let nextSavePath = projectFile;
  let nextOpenPath = projectFile;
  const messageBoxCalls = [];
  let closeConfirmed = false;

  const collector = collectConsoleMessages();
  const latest = { image: null };
  const report = { phase: '保存与校验', consoleErrors: [] };
  let win = null;

  try {
    clearAutosaveState();
    // 用桩替换系统对话框：验证脚本需要可预期的路径与用户选择。
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: nextSavePath });
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [nextOpenPath],
    });
    dialog.showMessageBox = async (_win, options) => {
      messageBoxCalls.push(options);
      // 默认选择「不保存」，与真实使用中的常见选择一致。
      return { response: 1 };
    };

    const { registerIpcHandlers } = require(
      path.join(rootDir, 'dist', 'electron', 'ipc', 'index.js'),
    );
    registerIpcHandlers(() => win);

    // 接管关闭确认，便于脚本控制窗口生命周期。
    ipcMain.removeHandler('app:confirm-close');
    ipcMain.handle('app:confirm-close', () => {
      closeConfirmed = true;
      if (win && !win.isDestroyed()) {
        win.close();
      }
    });

    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    ipcMain.removeHandler('app:get-info');
    ipcMain.handle('app:get-info', () => ({
      appVersion: pkg.version,
      platform: process.platform,
      electronVersion: process.versions.electron || '',
      chromeVersion: process.versions.chrome || '',
      nodeVersion: process.versions.node || '',
    }));

    win = await createWindow(collector, (event) => {
      // 有未保存修改时把关闭请求交给渲染进程确认。
      if (closeConfirmed) {
        return;
      }
      event.preventDefault();
      win.webContents.send('app:request-close');
    });
    win.webContents.on('paint', (_event, dirty, image) => {
      if (dirty) {
        latest.image = image;
      }
    });
    report.recoveryDismissed = await dismissRecoveryDialog(win);
    // 清空最近工程列表，保证报告中的列表只包含本次验证产生的记录。
    await win.webContents.executeJavaScript('window.em3d.project.clearRecent();');
    await wait(300);

    fs.mkdirSync(outputDir, { recursive: true });

    // ---------- 建模与编辑 ----------
    await clickToolbar(win, '长方体');
    // 长方体创建后自动选中，此时修改宽度参数。
    const widthSet = await win.webContents.executeJavaScript(
      `(${SET_INPUT})('[data-testid="properties-parameter-width"]', '300')`,
    );
    await wait(900);
    report.widthSet = widthSet;
    await clickToolbar(win, '圆柱体');
    report.beforeSave = await win.webContents.executeJavaScript(READ_STATE);
    report.screenshotBeforeSave = await capture(win, latest, 'phase5-before-save.png');

    // ---------- 通过真实快捷键 Ctrl+S 保存 ----------
    await win.webContents.executeJavaScript(
      "window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));",
    );
    await wait(1500);
    report.afterSave = await win.webContents.executeJavaScript(READ_STATE);
    report.screenshotAfterSave = await capture(win, latest, 'phase5-saved.png');

    // ---------- 校验磁盘文件 ----------
    if (!fs.existsSync(projectFile)) {
      throw new Error(`工程文件未生成：${projectFile}`);
    }
    const savedText = fs.readFileSync(projectFile, 'utf8');
    const savedFile = JSON.parse(savedText);
    report.savedFile = {
      path: projectFile,
      bytes: Buffer.byteLength(savedText, 'utf8'),
      schemaVersion: savedFile.manifest.schemaVersion,
      format: savedFile.manifest.format,
      projectName: savedFile.document.name,
      objectCount: savedFile.document.objects.length,
      objectIds: savedFile.document.objects.map((item) => item.id),
      boxWidth: savedFile.document.objects.find((item) => item.primitiveType === 'box')?.parameters
        .width,
    };
    if (savedFile.document.objects.length !== 2) {
      throw new Error('保存的工程文件对象数量与界面不一致');
    }
    if (report.savedFile.boxWidth !== 300) {
      throw new Error(`保存的工程文件尺寸不正确：${report.savedFile.boxWidth}`);
    }
    if (report.afterSave.fileLabel !== '文件：DemoPart.em3d') {
      throw new Error(`保存后状态栏未显示文件名：${report.afterSave.fileLabel}`);
    }

    // ---------- 校验最近工程列表 ----------
    await openMenu(win, '文件');
    report.recentProjects = await win.webContents.executeJavaScript(
      `Array.from(document.querySelectorAll('.em-menu__recent-name')).map(
        (node) => node.textContent.trim(),
      )`,
    );
    await win.webContents.executeJavaScript(
      "document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));",
    );
    await wait(300);
    if (report.recentProjects.length === 0) {
      throw new Error('保存后最近工程列表为空');
    }

    // ---------- 校验自动保存不覆盖手动保存的文件 ----------
    const manualBefore = fs.readFileSync(projectFile, 'utf8');
    const manualMtimeBefore = fs.statSync(projectFile).mtimeMs;
    await win.webContents.executeJavaScript(
      `window.em3d.project.writeAutosave(
        JSON.stringify({ manifest: { schemaVersion: '1.0' }, document: { objects: [] } }),
        { projectId: 'verify-autosave', projectName: 'AutoSaveProbe', filePath: ${JSON.stringify(
          projectFile,
        )} },
      )`,
    );
    await wait(800);
    const manualAfter = fs.readFileSync(projectFile, 'utf8');
    const autosaveDir = path.join(app.getPath('userData'), 'autosave');
    report.autosave = {
      manualFileUnchanged: manualAfter === manualBefore,
      manualFileMtimeUnchanged: fs.statSync(projectFile).mtimeMs === manualMtimeBefore,
      autosaveDir,
      autosaveFiles: fs.existsSync(autosaveDir) ? fs.readdirSync(autosaveDir) : [],
    };
    if (!report.autosave.manualFileUnchanged) {
      throw new Error('自动保存覆盖了用户手动保存的文件');
    }
    // 清理探针写入的自动保存副本，避免下次启动出现无意义的恢复提示。
    await win.webContents.executeJavaScript(
      "window.em3d.project.clearAutosave('verify-autosave');",
    );
    await wait(300);

    // ---------- 校验损坏文件给出明确错误 ----------
    nextOpenPath = brokenFile;
    await clickToolbar(win, '打开');
    await wait(1200);
    report.afterBrokenOpen = await win.webContents.executeJavaScript(READ_STATE);
    report.screenshotBroken = await capture(win, latest, 'phase5-broken-file.png');
    if (!/不是合法的 JSON/.test(report.afterBrokenOpen.status || '')) {
      throw new Error(`损坏文件未给出明确错误提示：${report.afterBrokenOpen.status}`);
    }
    if (report.afterBrokenOpen.objectCount !== '2 个对象') {
      throw new Error('打开损坏文件后原有模型被破坏');
    }

    // ---------- 校验未保存更改的关闭确认 ----------
    messageBoxCalls.length = 0;
    await clickToolbar(win, '长方体');
    await wait(600);
    closeConfirmed = false;
    win.close();
    await wait(2000);
    report.closeConfirm = {
      messageBoxCalls: messageBoxCalls.length,
      messages: messageBoxCalls.map((item) => item.message),
      windowClosed: !win || win.isDestroyed(),
    };
    if (messageBoxCalls.length === 0) {
      throw new Error('有未保存修改时关闭窗口未弹出确认框');
    }

    // ---------- 第二阶段：以全新进程重新打开工程 ----------
    const child = spawn(
      process.execPath,
      [
        '--user-data-dir=' + path.join(workDir, 'child-userdata'),
        __filename,
        '--open-phase=' + projectFile,
        '--report=' + reopenReportPath,
      ],
      { stdio: 'inherit' },
    );
    const childCode = await new Promise((resolve) => {
      child.on('exit', (code) => resolve(code));
    });
    const reopenReport = fs.existsSync(reopenReportPath)
      ? JSON.parse(fs.readFileSync(reopenReportPath, 'utf8'))
      : { ok: false, error: '第二阶段未生成报告' };
    report.reopen = reopenReport;
    report.reopenExitCode = childCode;
    if (!reopenReport.ok) {
      throw new Error(`重新打开工程校验失败：${reopenReport.error}`);
    }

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
      path.join(outputDir, 'phase5-report.json'),
      JSON.stringify(report, null, 2),
      'utf8',
    );
    console.log('REPORT_BEGIN');
    console.log(JSON.stringify(report, null, 2));
    console.log('REPORT_END');
    fs.rmSync(workDir, { recursive: true, force: true });
    if (win && !win.isDestroyed()) {
      win.destroy();
    }
    app.quit();
    process.exitCode = report.ok ? 0 : 1;
  }
}

app.whenReady().then(() => {
  if (argValue('open-phase')) {
    void runOpenPhase();
  } else {
    void runSavePhase();
  }
});
