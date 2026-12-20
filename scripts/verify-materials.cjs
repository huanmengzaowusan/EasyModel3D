/**
 * 阶段 7 工程属性与材料实机验证脚本。
 *
 * 第一阶段（真实 Electron 进程）：
 *   - 创建长方体 100×50×30，校验体积 150000 mm³ / 150 cm³、表面积 19000 mm²；
 *   - 未指定材料时明确提示无法计算质量；
 *   - 分配 Q235 钢材后质量为 1.1775 kg / 1177.5 g，密度与来源可见；
 *   - 材料分配可撤销、可重做；
 *   - 分析 → 材料库列出全部材料、参数与来源；
 *   - 保存工程后磁盘文件包含材料快照。
 *
 * 第二阶段（--open-phase，全新进程）：
 *   重新打开工程后材料分配、质量与来源仍然正确。
 *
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

/** 读取界面真实状态。 */
const READ_STATE = `(() => {
  const read = (selector) => {
    const node = document.querySelector(selector);
    return node ? node.textContent.replace(/\\s+/g, ' ').trim() : null;
  };
  const valueOf = (selector) => {
    const node = document.querySelector(selector);
    return node ? node.value : null;
  };
  return {
    objectCount: read('.em-model-tree .em-badge'),
    volume: read('[data-testid="properties-volume"]'),
    surfaceArea: read('[data-testid="properties-surface-area"]'),
    mass: read('[data-testid="properties-mass"]'),
    density: read('[data-testid="properties-density"]'),
    materialSource: read('[data-testid="properties-material-source"]'),
    materialScope: read('[data-testid="properties-material-scope"]'),
    materialNote: read('[data-testid="properties-material-note"]'),
    method: read('[data-testid="properties-method"]'),
    totalVolume: read('[data-testid="properties-total-volume"]'),
    totalMass: read('[data-testid="properties-total-mass"]'),
    missingMaterial: read('[data-testid="properties-missing-material"]'),
    materialSelect: valueOf('[data-testid="properties-material-select"]'),
    status: read('.em-statusbar__group:first-child .em-statusbar__item'),
    hud: read('[data-testid="viewport-stats"]'),
  };
})()`;

/** 在下拉框中选中一个选项并触发 change。 */
const SET_SELECT = `((selector, value) => {
  const select = document.querySelector(selector);
  if (!select) {
    return false;
  }
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLSelectElement.prototype,
    'value',
  ).set;
  setter.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
})`;

function clearAutosaveState() {
  try {
    const dir = path.join(app.getPath('userData'), 'autosave');
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (error) {
    console.log('清理自动保存状态失败：', error instanceof Error ? error.message : String(error));
  }
}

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

async function clickMenuItem(win, label) {
  const clicked = await win.webContents.executeJavaScript(
    `(() => {
      const item = Array.from(document.querySelectorAll('.em-menu__item')).find(
        (node) => node.textContent.trim().startsWith('${label}'),
      );
      if (!item) {
        return false;
      }
      item.click();
      return true;
    })()`,
  );
  if (!clicked) {
    throw new Error(`菜单项未找到：${label}`);
  }
  await wait(600);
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

async function pressShortcut(win, key) {
  await win.webContents.executeJavaScript(
    `window.dispatchEvent(
      new KeyboardEvent('keydown', { key: '${key}', ctrlKey: true, bubbles: true }),
    );`,
  );
  await wait(700);
}

async function capture(latest, name) {
  await wait(400);
  if (!latest.image) {
    throw new Error('未收到离屏绘制帧');
  }
  const outputPath = path.join(outputDir, name);
  fs.writeFileSync(outputPath, latest.image.toPNG());
  return outputPath;
}

// ---------------------------------------------------------------------------
// 第二阶段：全新进程重新打开工程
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
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [targetFile] });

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
    report.recoveryDismissed = await dismissRecoveryDialog(win);

    report.beforeOpen = await win.webContents.executeJavaScript(READ_STATE);
    await clickToolbar(win, '打开');
    await wait(1500);
    report.afterOpen = await win.webContents.executeJavaScript(READ_STATE);

    // 打开工程后不会自动选中对象，需要在模型树中选中才能读取对象级属性。
    await clickTreeNode(win, '长方体');
    report.afterSelect = await win.webContents.executeJavaScript(READ_STATE);

    fs.mkdirSync(outputDir, { recursive: true });
    report.screenshot = await capture(latest, 'phase7-reopened.png');

    if (report.beforeOpen.objectCount !== '0 个对象') {
      throw new Error(`新进程启动时不应残留任何模型：${report.beforeOpen.objectCount}`);
    }
    if (report.afterOpen.objectCount !== '1 个对象') {
      throw new Error(`重新打开后对象数量不符：${report.afterOpen.objectCount}`);
    }
    if (report.afterSelect.materialSelect !== 'steel-q235') {
      throw new Error(`重新打开后材料分配未恢复：${report.afterSelect.materialSelect}`);
    }
    if (!/1177.5 g/.test(report.afterSelect.mass || '')) {
      throw new Error(`重新打开后质量未恢复：${report.afterSelect.mass}`);
    }
    if (!/GB\/T 700/.test(report.afterSelect.materialSource || '')) {
      throw new Error(`重新打开后材料来源未恢复：${report.afterSelect.materialSource}`);
    }
    if (!/150000 mm³/.test(report.afterSelect.volume || '')) {
      throw new Error(`重新打开后体积未恢复：${report.afterSelect.volume}`);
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
// 第一阶段：工程属性、材料分配与材料库
// ---------------------------------------------------------------------------
async function runMaterialsPhase() {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'em3d-phase7-'));
  const projectFile = path.join(workDir, 'DemoPart.em3d');
  const reopenReportPath = path.join(workDir, 'reopen-report.json');

  const collector = collectConsoleMessages();
  const latest = { image: null };
  const report = { phase: '工程属性与材料', consoleErrors: [] };
  let win = null;

  try {
    clearAutosaveState();
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: projectFile });
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [projectFile] });
    dialog.showMessageBox = async () => ({ response: 1 });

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

    win = await createWindow(collector);
    win.webContents.on('paint', (_event, dirty, image) => {
      if (dirty) {
        latest.image = image;
      }
    });
    report.recoveryDismissed = await dismissRecoveryDialog(win);
    fs.mkdirSync(outputDir, { recursive: true });

    // ---------- 创建长方体：解析体积与表面积 ----------
    await clickToolbar(win, '长方体');
    report.afterCreate = await win.webContents.executeJavaScript(READ_STATE);

    if (!/150000 mm³/.test(report.afterCreate.volume || '')) {
      throw new Error(`体积不符：${report.afterCreate.volume}`);
    }
    if (!/150 cm³/.test(report.afterCreate.volume || '')) {
      throw new Error(`体积换算不符：${report.afterCreate.volume}`);
    }
    if (!/19000 mm²/.test(report.afterCreate.surfaceArea || '')) {
      throw new Error(`表面积不符：${report.afterCreate.surfaceArea}`);
    }
    if (!/未指定材料/.test(report.afterCreate.mass || '')) {
      throw new Error(`未指定材料时应提示无法计算质量：${report.afterCreate.mass}`);
    }
    if (!/解析计算/.test(report.afterCreate.method || '')) {
      throw new Error(`未说明计算方法：${report.afterCreate.method}`);
    }
    if (!/网格实测/.test(report.afterCreate.method || '')) {
      throw new Error(`未给出网格实测说明：${report.afterCreate.method}`);
    }

    // ---------- 分配 Q235 钢材 ----------
    const selected = await win.webContents.executeJavaScript(
      `(${SET_SELECT})('[data-testid="properties-material-select"]', 'steel-q235')`,
    );
    if (!selected) {
      throw new Error('材料下拉框未找到');
    }
    await wait(900);
    report.afterMaterial = await win.webContents.executeJavaScript(READ_STATE);
    report.screenshotMaterial = await capture(latest, 'phase7-material-assigned.png');

    if (!/1.1775 kg/.test(report.afterMaterial.mass || '')) {
      throw new Error(`质量主值不符：${report.afterMaterial.mass}`);
    }
    if (!/1177.5 g/.test(report.afterMaterial.mass || '')) {
      throw new Error(`质量换算不符：${report.afterMaterial.mass}`);
    }
    if (!/7.85 g\/cm³/.test(report.afterMaterial.density || '')) {
      throw new Error(`密度不符：${report.afterMaterial.density}`);
    }
    if (!/GB\/T 700/.test(report.afterMaterial.materialSource || '')) {
      throw new Error(`材料来源未显示：${report.afterMaterial.materialSource}`);
    }
    if (!report.afterMaterial.materialScope) {
      throw new Error('材料适用范围未显示');
    }
    if (!/1.1775 kg/.test(report.afterMaterial.totalMass || '')) {
      throw new Error(`工程总质量不符：${report.afterMaterial.totalMass}`);
    }
    if (!/150000 mm³/.test(report.afterMaterial.totalVolume || '')) {
      throw new Error(`工程总体积不符：${report.afterMaterial.totalVolume}`);
    }

    // ---------- 材料分配可撤销、可重做 ----------
    await pressShortcut(win, 'z');
    report.afterUndo = await win.webContents.executeJavaScript(READ_STATE);
    if (!/未指定材料/.test(report.afterUndo.mass || '')) {
      throw new Error(`撤销后质量未回到未指定材料状态：${report.afterUndo.mass}`);
    }
    await pressShortcut(win, 'y');
    report.afterRedo = await win.webContents.executeJavaScript(READ_STATE);
    if (!/1177.5 g/.test(report.afterRedo.mass || '')) {
      throw new Error(`重做后质量未恢复：${report.afterRedo.mass}`);
    }

    // ---------- 材料库对话框 ----------
    await openMenu(win, '分析');
    report.analysisMenu = await win.webContents.executeJavaScript(
      `Array.from(document.querySelectorAll('.em-menu__item')).map((node) => ({
        label: node.textContent.trim(),
        disabled: node.disabled,
      }))`,
    );
    await clickMenuItem(win, '材料库');
    await wait(700);
    report.materialLibrary = await win.webContents.executeJavaScript(
      `(() => {
        const rows = document.querySelectorAll('.em-materials__table tbody tr');
        const headers = Array.from(document.querySelectorAll('.em-materials__table th')).map(
          (node) => node.textContent.trim(),
        );
        const errorNode = document.querySelector('[data-testid="materials-library-error"]');
        return {
          rowCount: rows.length,
          headers,
          hasError: Boolean(errorNode),
          firstRow: rows[0] ? rows[0].textContent.replace(/\\s+/g, ' ').trim() : null,
          q235Row: Array.from(rows)
            .map((row) => row.textContent.replace(/\\s+/g, ' ').trim())
            .find((text) => text.includes('Q235')) || null,
        };
      })()`,
    );
    report.screenshotLibrary = await capture(latest, 'phase7-material-library.png');

    if (report.materialLibrary.hasError) {
      throw new Error('材料库数据校验未通过');
    }
    if (report.materialLibrary.rowCount < 10) {
      throw new Error(`材料库条目过少：${report.materialLibrary.rowCount}`);
    }
    if (!report.materialLibrary.q235Row || !/GB\/T 700/.test(report.materialLibrary.q235Row)) {
      throw new Error(`材料库中未找到 Q235 及其来源：${report.materialLibrary.q235Row}`);
    }
    const disabledMaterial = (report.analysisMenu || []).find(
      (item) => item.label.indexOf('材料库') === 0,
    );
    if (disabledMaterial && disabledMaterial.disabled) {
      throw new Error('「分析 → 材料库」仍处于禁用状态');
    }
    await win.webContents.executeJavaScript("document.querySelector('.em-modal__close').click();");
    await wait(500);

    // ---------- 保存工程并校验材料快照 ----------
    await win.webContents.executeJavaScript(
      "window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));",
    );
    await wait(1800);
    report.afterSave = await win.webContents.executeJavaScript(READ_STATE);

    if (!fs.existsSync(projectFile)) {
      throw new Error(`工程文件未生成：${projectFile}`);
    }
    const savedFile = JSON.parse(fs.readFileSync(projectFile, 'utf8'));
    const materials = savedFile.document.materials;
    report.savedFile = {
      path: projectFile,
      schemaVersion: savedFile.manifest.schemaVersion,
      objectCount: savedFile.document.objects.length,
      materialId: savedFile.document.objects[0].materialId,
      snapshotCount: Array.isArray(materials) ? materials.length : 0,
      snapshot: Array.isArray(materials) && materials[0] ? materials[0] : null,
    };
    if (!Array.isArray(materials) || materials.length !== 1) {
      throw new Error(`工程文件未写入材料快照：${JSON.stringify(materials)}`);
    }
    if (materials[0].id !== 'steel-q235') {
      throw new Error(`材料快照内容不正确：${materials[0].id}`);
    }
    if (materials[0].properties.density !== 7.85) {
      throw new Error(`材料快照密度不正确：${materials[0].properties.density}`);
    }
    if (!materials[0].source || !materials[0].scope) {
      throw new Error('材料快照缺少来源或适用范围');
    }
    report.screenshotSaved = await capture(latest, 'phase7-saved.png');

    // ---------- 第二阶段：全新进程重新打开工程 ----------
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
      path.join(outputDir, 'phase7-report.json'),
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
    void runMaterialsPhase();
  }
});
