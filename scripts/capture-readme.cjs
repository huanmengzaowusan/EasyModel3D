/**
 * README 展示素材采集脚本。
 *
 * 在真实 Electron 进程中驱动应用，产出 README 使用的界面截图与演示动画帧：
 *   docs/images/*.png              —— 各功能模块的真实界面截图
 *   screenshots/readme-frames/     —— 演示动画帧（由 ffmpeg 合成为 GIF）
 *
 * 截图全部来自真实运行的应用：真实几何体、真实内核体积、真实材料数据。
 * 仅用于文档素材采集，不参与应用运行逻辑。
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const rootDir = path.join(__dirname, '..');
const outputDir = path.join(rootDir, 'docs', 'images');
const frameDir = path.join(rootDir, 'screenshots', 'readme-frames');
const rendererFile = path.join(rootDir, 'dist', 'renderer', 'index.html');
const preloadFile = path.join(rootDir, 'dist', 'electron', 'preload.js');

app.disableHardwareAcceleration();

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

/** 模拟一次相机环绕拖拽。OrbitControls 监听 ownerDocument 上的指针事件。 */
const ORBIT_DRAG = `((dx) => {
  const canvas = document.querySelector('.em-viewport__stage canvas');
  if (!canvas) {
    return false;
  }
  const rect = canvas.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const make = (x, y, buttons) =>
    new PointerEvent('pointermove', {
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      button: 0,
      buttons,
    });
  const down = new PointerEvent('pointerdown', {
    pointerId: 1,
    pointerType: 'mouse',
    isPrimary: true,
    bubbles: true,
    cancelable: true,
    clientX: cx,
    clientY: cy,
    button: 0,
    buttons: 1,
  });
  canvas.dispatchEvent(down);
  document.dispatchEvent(make(cx + dx / 2, cy, 1));
  document.dispatchEvent(make(cx + dx, cy, 1));
  document.dispatchEvent(
    new PointerEvent('pointerup', {
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      bubbles: true,
      cancelable: true,
      clientX: cx + dx,
      clientY: cy,
      button: 0,
      buttons: 0,
    }),
  );
  return true;
})`;

/** 关闭任意模态框。 */
const CLOSE_MODAL = `(() => {
  const button = document.querySelector('.em-modal__close');
  if (!button) {
    return false;
  }
  button.click();
  return true;
})()`;

async function createWindow() {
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

  let latestImage = null;
  win.webContents.on('paint', (_event, dirty, image) => {
    if (dirty) {
      latestImage = image;
    }
  });

  await win.loadFile(rendererFile);
  win.webContents.startPainting();

  const canvasReady = await win.webContents.executeJavaScript(
    `new Promise((resolve) => {
      const started = Date.now();
      const timer = setInterval(() => {
        if (document.querySelector('.em-viewport__stage canvas')) {
          clearInterval(timer);
          resolve(true);
        } else if (Date.now() - started > 20000) {
          clearInterval(timer);
          resolve(false);
        }
      }, 100);
    })`,
  );
  if (!canvasReady) {
    throw new Error('三维画布未在 20 秒内挂载');
  }
  await wait(1500);

  return { win, latest: () => latestImage };
}

async function capture(latest, dir, name) {
  await wait(450);
  if (!latest()) {
    throw new Error('未收到离屏绘制帧');
  }
  fs.mkdirSync(dir, { recursive: true });
  const outputPath = path.join(dir, name);
  fs.writeFileSync(outputPath, latest().toPNG());
  console.log('captured:', path.basename(outputPath));
  return outputPath;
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
    throw new Error('工具栏按钮未找到：' + label);
  }
  await wait(800);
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
    throw new Error('一级菜单未找到：' + menuLabel);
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
    throw new Error('菜单项未找到：' + label);
  }
  await wait(700);
}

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
    throw new Error('模型树节点未找到：' + namePrefix);
  }
  await wait(600);
}

async function clickTestId(win, testId) {
  const clicked = await win.webContents.executeJavaScript(
    `(() => {
      const node = document.querySelector('[data-testid="${testId}"]');
      if (!node) {
        return false;
      }
      node.click();
      return true;
    })()`,
  );
  await wait(600);
  return clicked;
}

async function run() {
  const report = { steps: [], errors: [] };
  let win = null;
  try {
    fs.mkdirSync(outputDir, { recursive: true });
    fs.rmSync(frameDir, { recursive: true, force: true });
    fs.mkdirSync(frameDir, { recursive: true });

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

    const created = await createWindow();
    win = created.win;
    const latest = created.latest;

    // 上一次运行可能留下自动保存，恢复对话框会遮挡界面，先关掉。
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
    report.recoveryDismissed = dismissed;
    if (dismissed) {
      await wait(600);
    }

    // ---------- 基础建模场景 ----------
    for (const label of ['长方体', '球体', '圆柱体', '圆锥体']) {
      await clickToolbar(win, label);
    }
    await clickTestId(win, 'viewport-fit-model');
    await wait(800);
    report.steps.push('modeling');
    await capture(latest, outputDir, 'modeling.png');

    // ---------- 选中对象：属性与变换 ----------
    await clickTreeNode(win, '长方体');
    await capture(latest, outputDir, 'hero.png');

    const transformTools = await win.webContents.executeJavaScript(
      `Array.from(document.querySelectorAll('button'))
        .map((node) => node.textContent.trim())
        .filter((text) => ['移动', '旋转', '缩放'].includes(text))`,
    );
    report.transformTools = transformTools;
    for (const tool of ['移动', '旋转', '缩放']) {
      await win.webContents.executeJavaScript(
        `(() => {
          const node = Array.from(document.querySelectorAll('button')).find(
            (item) => item.textContent.trim() === '${tool}',
          );
          node?.click();
          return Boolean(node);
        })()`,
      );
      await wait(400);
    }
    await capture(latest, outputDir, 'transform.png');

    // ---------- 材料分配与材料库 ----------
    const assigned = await win.webContents.executeJavaScript(
      `(${SET_SELECT})('[data-testid="properties-material-select"]', 'steel-q235')`,
    );
    report.materialAssigned = assigned;
    await wait(900);
    await capture(latest, outputDir, 'materials.png');

    await openMenu(win, '分析');
    await clickMenuItem(win, '材料库');
    await wait(900);
    await capture(latest, outputDir, 'material-library.png');
    await win.webContents.executeJavaScript(CLOSE_MODAL);
    await wait(600);

    // ---------- 分析前处理 ----------
    report.stage = 'analysis-menu';
    await openMenu(win, '分析');
    await clickMenuItem(win, '前处理');
    await wait(900);
    report.analysisOpen = await win.webContents.executeJavaScript(
      `Boolean(document.querySelector('[data-testid="analysis-source-select"]'))`,
    );

    report.stage = 'analysis-create-case';
    await clickTestId(win, 'analysis-create-case');
    await wait(600);
    report.stage = 'analysis-case-name';
    await win.webContents.executeJavaScript(
      `(() => {
        const input = document.querySelector('[data-testid="analysis-case-name"]');
        if (!input) return false;
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype, 'value',
        ).set;
        setter.call(input, '悬臂梁工况');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`,
    );
    await wait(400);
    report.stage = 'analysis-add-support';
    await clickTestId(win, 'analysis-add-support');
    await wait(400);
    report.stage = 'analysis-force-input';
    await win.webContents.executeJavaScript(
      `(() => {
        const input = document.querySelector('[data-testid="analysis-force-input"]');
        if (!input) return false;
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype, 'value',
        ).set;
        setter.call(input, '1000');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`,
    );
    await wait(300);
    report.stage = 'analysis-add-force';
    await clickTestId(win, 'analysis-add-force');
    await wait(400);
    report.stage = 'analysis-save-case';
    await clickTestId(win, 'analysis-save-case');
    await wait(600);
    report.stage = 'analysis-capture';
    await capture(latest, outputDir, 'analysis.png');
    await win.webContents.executeJavaScript(CLOSE_MODAL);
    await wait(600);

    // ---------- 演示动画帧：相机环绕 ----------
    report.stage = 'orbit-frames';
    await win.webContents.executeJavaScript(
      `(() => {
        const canvas = document.querySelector('.em-viewport__stage canvas');
        if (!canvas) return false;
        canvas.setPointerCapture = () => {};
        canvas.releasePointerCapture = () => {};
        return true;
      })()`,
    );
    const frameCount = 36;
    for (let i = 0; i < frameCount; i += 1) {
      await win.webContents.executeJavaScript(`(${ORBIT_DRAG})(14)`);
      await wait(110);
      await capture(latest, frameDir, 'frame-' + String(i).padStart(3, '0') + '.png');
    }
    report.frames = frameCount;

    // ---------- 参数化 CAD：草图 + 拉伸 ----------
    report.stage = 'cad-sketch';
    await openMenu(win, '建模');
    report.stage = 'cad-sketch-menu';
    await clickMenuItem(win, '草图');
    await wait(800);
    await clickTestId(win, 'sketch-tool-rectangle');
    await wait(400);
    for (const point of [
      [200, 150],
      [470, 340],
    ]) {
      await win.webContents.executeJavaScript(
        `(() => {
          const canvas = document.querySelector('[data-testid="sketch-canvas"]');
          if (!canvas) return false;
          canvas.dispatchEvent(
            new MouseEvent('mousedown', {
              clientX: ${point[0]},
              clientY: ${point[1]},
              bubbles: true,
            }),
          );
          return true;
        })()`,
      );
      await wait(400);
    }
    await clickTestId(win, 'sketch-save');
    await wait(800);
    await clickTestId(win, 'sketch-editor-close');
    await wait(600);

    report.stage = 'cad-extrude';
    await clickTreeNode(win, '草图');
    await openMenu(win, '建模');
    await clickMenuItem(win, '拉伸');
    await wait(700);
    await clickTestId(win, 'feature-confirm');
    await wait(1500);

    // 等待几何内核真实就绪后再截图。
    const kernelReady = await win.webContents.executeJavaScript(
      `new Promise((resolve) => {
        const started = Date.now();
        const timer = setInterval(() => {
          const node = document.querySelector('[data-testid="status-bar-kernel"]');
          const text = node ? node.textContent : '';
          if (text.includes('就绪')) {
            clearInterval(timer);
            resolve(text.trim());
          } else if (Date.now() - started > 120000) {
            clearInterval(timer);
            resolve(null);
          }
        }, 500);
      })`,
    );
    report.kernelReady = kernelReady;
    await wait(1200);
    await clickTreeNode(win, '拉伸体');
    await capture(latest, outputDir, 'cad.png');

    report.ok = true;
  } catch (error) {
    report.ok = false;
    report.stage = report.stage || 'unknown';
    report.error = error instanceof Error ? error.message : String(error);
    console.error('capture failed:', error);
  } finally {
    fs.writeFileSync(
      path.join(rootDir, 'screenshots', 'readme-report.json'),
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
