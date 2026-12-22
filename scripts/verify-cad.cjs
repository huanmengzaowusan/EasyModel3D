/**
 * 阶段 8 参数化 CAD 几何内核实机验证脚本。
 *
 * 在真实 Electron 进程中完成闭环：
 *   - 建模 → 草图：打开草图编辑器，用矩形工具两次落点绘制并保存；
 *   - 选中草图，建模 → 拉伸（默认距离 20 mm），确认特征生成；
 *   - 等待几何内核真实加载至「就绪」（OpenCascade.js wasm 经 IPC 下发）；
 *   - 模型树出现特征节点，依赖文案为「基于「草图」」；
 *   - 选中特征后属性面板给出内核精确体积（BRepGProp）与表面积；
 *   - 文件 → 导出 STEP：磁盘文件存在且以 ISO-10303-21 头开始；
 *   - 文件 → 导入 STEP：模型树新增「导入实体 1」，对象计数同步。
 *
 * 仅用于人工验收，不参与应用运行逻辑。
 */
const { app, BrowserWindow, dialog } = require('electron');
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
  const exists = (selector) => Boolean(document.querySelector(selector));
  return {
    objectCount: read('.em-model-tree .em-badge'),
    kernel: read('[data-testid="status-bar-kernel"]'),
    kernelVolume: read('[data-testid="properties-kernel-volume"]'),
    kernelArea: read('[data-testid="properties-kernel-area"]'),
    sketchEditorOpen: exists('[data-testid="sketch-editor"]'),
    featureDialogOpen: exists('[data-testid="feature-confirm"]'),
    rectangleEntities: document.querySelectorAll('[data-testid^="sketch-entity-rectangle-"]').length,
    treeLabels: Array.from(document.querySelectorAll('[data-testid^="model-tree-item-"] .em-tree__label'))
      .map((node) => node.textContent.trim()),
    dependencies: Array.from(document.querySelectorAll('.em-tree__dependency'))
      .map((node) => node.textContent.trim()),
    status: read('.em-statusbar__group:first-child .em-statusbar__item'),
  };
})()`;

/** 向草图画布派发真实落点事件。 */
const CANVAS_CLICK = `((x, y) => {
  const canvas = document.querySelector('[data-testid="sketch-canvas"]');
  if (!canvas) {
    return false;
  }
  canvas.dispatchEvent(
    new MouseEvent('mousedown', { clientX: x, clientY: y, bubbles: true }),
  );
  return true;
})`;

/** 点击模型树中的对象节点（按名称前缀，仅匹配对象行，不匹配分组标题）。 */
async function clickTreeNode(win, namePrefix) {
  const clicked = await win.webContents.executeJavaScript(
    `(() => {
      const node = Array.from(
        document.querySelectorAll('[data-testid^="model-tree-item-"]'),
      ).find((item) => {
        const label = item.querySelector('.em-tree__label');
        return label ? label.textContent.trim().startsWith('${namePrefix}') : false;
      });
      if (!node) {
        return false;
      }
      node.click();
      return true;
    })()`,
  );
  if (!clicked) {
    throw new Error(`模型树节点未找到：${namePrefix}`);
  }
  await wait(500);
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

async function capture(latest, name) {
  await wait(400);
  if (!latest.image) {
    throw new Error('未收到离屏绘制帧');
  }
  const outputPath = path.join(outputDir, name);
  fs.writeFileSync(outputPath, latest.image.toPNG());
  return outputPath;
}

/** 轮询直到条件成立或超时。 */
async function waitFor(desc, timeoutMs, pollFn) {
  const started = Date.now();
  for (;;) {
    const value = await pollFn();
    if (value) {
      return value;
    }
    if (Date.now() - started > timeoutMs) {
      throw new Error(`等待超时：${desc}`);
    }
    await wait(500);
  }
}

function extractPositiveNumber(text) {
  if (!text) {
    return 0;
  }
  const match = text.match(/[\d.]+/);
  return match ? Number(match[0]) : 0;
}

async function runCadPhase() {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'em3d-phase8-'));
  const stepFile = path.join(workDir, 'feature.step');

  const collector = collectConsoleMessages();
  const latest = { image: null };
  const report = { phase: '参数化 CAD 几何内核', consoleErrors: [] };
  let win = null;

  try {
    try {
      const dir = path.join(app.getPath('userData'), 'autosave');
      fs.rmSync(dir, { recursive: true, force: true });
    } catch (error) {
      report.autosaveCleanup = error instanceof Error ? error.message : String(error);
    }

    dialog.showSaveDialog = async () => ({ canceled: false, filePath: stepFile });
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [stepFile] });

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
    fs.mkdirSync(outputDir, { recursive: true });

    report.beforeStart = await win.webContents.executeJavaScript(READ_STATE);
    if (report.beforeStart.objectCount !== '0 个对象') {
      throw new Error(`启动时不应残留对象：${report.beforeStart.objectCount}`);
    }

    // ---------- 建模 → 草图：绘制并保存矩形 ----------
    await openMenu(win, '建模');
    await clickMenuItem(win, '草图');
    report.editorOpened = await win.webContents.executeJavaScript(READ_STATE);
    if (!report.editorOpened.sketchEditorOpen) {
      throw new Error('草图编辑器未打开');
    }

    await win.webContents.executeJavaScript(
      `document.querySelector('[data-testid="sketch-tool-rectangle"]').click()`,
    );
    const firstClick = await win.webContents.executeJavaScript(`(${CANVAS_CLICK})(180, 140)`);
    const secondClick = await win.webContents.executeJavaScript(`(${CANVAS_CLICK})(430, 320)`);
    if (!firstClick || !secondClick) {
      throw new Error('草图画布落点失败');
    }
    await wait(400);
    report.editorDrawn = await win.webContents.executeJavaScript(READ_STATE);
    if (report.editorDrawn.rectangleEntities !== 1) {
      throw new Error(`矩形实体未生成：${report.editorDrawn.rectangleEntities}`);
    }

    await win.webContents.executeJavaScript(
      `document.querySelector('[data-testid="sketch-save"]').click()`,
    );
    await wait(700);
    await win.webContents.executeJavaScript(
      `document.querySelector('[data-testid="sketch-editor-close"]').click()`,
    );
    await wait(500);

    // ---------- 选中草图，建模 → 拉伸 ----------
    await clickTreeNode(win, '草图');
    await openMenu(win, '建模');
    await clickMenuItem(win, '拉伸');
    report.featureDialog = await win.webContents.executeJavaScript(READ_STATE);
    if (!report.featureDialog.featureDialogOpen) {
      throw new Error('拉伸特征对话框未打开');
    }

    await win.webContents.executeJavaScript(
      `document.querySelector('[data-testid="feature-confirm"]').click()`,
    );
    await wait(700);

    // ---------- 等待内核真实加载至就绪 ----------
    report.kernelReady = await waitFor('几何内核就绪', 120000, async () => {
      const state = await win.webContents.executeJavaScript(READ_STATE);
      return state.kernel && state.kernel.includes('就绪') ? state.kernel : null;
    });

    await waitFor('特征出现在模型树', 30000, async () => {
      const state = await win.webContents.executeJavaScript(READ_STATE);
      return state.treeLabels.some((label) => label.startsWith('拉伸体')) ? true : null;
    });
    report.afterFeature = await win.webContents.executeJavaScript(READ_STATE);
    report.screenshotFeature = await capture(latest, 'phase8-feature.png');

    if (report.afterFeature.objectCount !== '2 个对象') {
      throw new Error(`创建特征后对象数量不符：${report.afterFeature.objectCount}`);
    }
    // 依赖文案有两条：一条统计被引用数量，一条说明特征来源。
    // 这里要精确匹配来源文案，不能用 includes，否则会先命中统计文案。
    const featureDependency = report.afterFeature.dependencies.find(
      (text) => text === '基于「草图」',
    );
    if (!featureDependency || !featureDependency.includes('基于「草图」')) {
      throw new Error(`特征依赖文案不符：${JSON.stringify(report.afterFeature.dependencies)}`);
    }

    // ---------- 属性面板读取内核精确体积 ----------
    await clickTreeNode(win, '拉伸体');
    report.kernelVolume = await waitFor('属性面板给出内核体积', 30000, async () => {
      const state = await win.webContents.executeJavaScript(READ_STATE);
      const volume = state.kernelVolume || '';
      return /mm³/.test(volume) && extractPositiveNumber(volume) > 0 ? volume : null;
    });
    report.afterMeasure = await win.webContents.executeJavaScript(READ_STATE);
    report.screenshotMeasure = await capture(latest, 'phase8-measure.png');

    const area = report.afterMeasure.kernelArea || '';
    if (!/mm²/.test(area) || extractPositiveNumber(area) <= 0) {
      throw new Error(`内核表面积不符：${area}`);
    }
    if (!report.afterMeasure.kernelVolume) {
      throw new Error('属性面板未显示内核体积');
    }

    // ---------- STEP 导出：文件真实写盘 ----------
    await openMenu(win, '文件');
    await clickMenuItem(win, '导出 STEP');
    await wait(1500);
    if (!fs.existsSync(stepFile)) {
      throw new Error(`STEP 文件未生成：${stepFile}`);
    }
    const stepContent = fs.readFileSync(stepFile, 'utf8');
    report.stepExport = {
      path: stepFile,
      bytes: Buffer.byteLength(stepContent, 'utf8'),
      header: stepContent.slice(0, 40).trim(),
    };
    if (!stepContent.startsWith('ISO-10303-21')) {
      throw new Error(`STEP 文件头不符：${report.stepExport.header}`);
    }

    // ---------- STEP 导入：新实体对象入树 ----------
    await openMenu(win, '文件');
    await clickMenuItem(win, '导入 STEP');
    report.afterImport = await waitFor('导入实体出现在模型树', 60000, async () => {
      const state = await win.webContents.executeJavaScript(READ_STATE);
      return state.treeLabels.some((label) => label.startsWith('导入实体')) ? state : null;
    });
    report.screenshotImport = await capture(latest, 'phase8-import.png');

    if (report.afterImport.objectCount !== '3 个对象') {
      throw new Error(`导入后对象数量不符：${report.afterImport.objectCount}`);
    }
    const importedDependency = report.afterImport.dependencies.find((text) =>
      text.includes('STEP 导入'),
    );
    if (!importedDependency) {
      throw new Error(
        `导入实体缺少 STEP 来源说明：${JSON.stringify(report.afterImport.dependencies)}`,
      );
    }

    report.consoleErrors = collector.messages.filter((message) =>
      /error|failed|uncaught/i.test(message),
    );
    report.consoleMessages = collector.messages;
    report.ok = true;
  } catch (error) {
    report.ok = false;
    report.error = error instanceof Error ? error.message : String(error);
    report.consoleMessages = collector.messages;
  } finally {
    fs.writeFileSync(
      path.join(outputDir, 'phase8-report.json'),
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
  void runCadPhase();
});
