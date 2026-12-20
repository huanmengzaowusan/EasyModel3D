/** 诊断脚本：定位内核加载在实机环境卡住的原因（临时工具，不属于验收流程）。 */
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const rootDir = path.join(__dirname, '..');
const rendererFile = path.join(rootDir, 'dist', 'renderer', 'index.html');
const preloadFile = path.join(rootDir, 'dist', 'electron', 'preload.js');

app.disableHardwareAcceleration();
app.on('window-all-closed', (event) => event.preventDefault());

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    show: false,
    webPreferences: {
      offscreen: true,
      preload: preloadFile,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  const logs = [];
  win.webContents.on('console-message', (_event, level, message) => {
    logs.push(`[L${level}] ${message}`);
  });
  await win.loadFile(rendererFile);
  win.webContents.startPainting();
  await wait(1500);

  // 1) 桥接与 wasm 文件检查
  const bridge = await win.webContents.executeJavaScript(
    `(() => {
      const b = window.em3d;
      return {
        hasBridge: Boolean(b),
        hasKernel: Boolean(b && b.kernel),
        hasReadWasm: Boolean(b && b.kernel && b.kernel.readWasmBinary),
      };
    })()`,
  );
  console.log('BRIDGE:', JSON.stringify(bridge));

  const wasmPath = path.join(rootDir, 'dist', 'renderer', 'assets', 'opencascade.wasm');
  console.log(
    'WASM FILE EXISTS:',
    fs.existsSync(wasmPath),
    fs.existsSync(wasmPath) ? fs.statSync(wasmPath).size : 0,
  );

  // 2) 直接在渲染进程调用 readWasmBinary，观察 IPC 是否可用
  const wasmProbe = await win.webContents.executeJavaScript(
    `(async () => {
      try {
        const result = await window.em3d.kernel.readWasmBinary();
        return { ok: result.ok, bytes: result.data ? result.data.byteLength : 0, error: result.error ?? null };
      } catch (error) {
        return { ok: false, error: String(error) };
      }
    })()`,
  );
  console.log('WASM PROBE:', JSON.stringify(wasmProbe));

  // 3) 检查主进程侧 wasm 读取（直接调用编译后的处理函数逻辑）
  const { ipcMain: realIpcMain } = require('electron');
  const channels = realIpcMain._ipcHandlers ? [...realIpcMain._ipcHandlers.keys()] : [];
  console.log('IPC HANDLERS:', JSON.stringify(channels));

  // 4) 建草图 → 拉伸，观察内核状态与状态栏变化
  await win.webContents.executeJavaScript(
    `Array.from(document.querySelectorAll('.em-menubar__trigger')).find(n => n.textContent.trim() === '建模').click()`,
  );
  await wait(300);
  await win.webContents.executeJavaScript(
    `Array.from(document.querySelectorAll('.em-menu__item')).find(n => n.textContent.trim().startsWith('草图')).click()`,
  );
  await wait(600);
  await win.webContents.executeJavaScript(
    `document.querySelector('[data-testid="sketch-tool-rectangle"]').click()`,
  );
  await win.webContents.executeJavaScript(
    `(() => {
      const node = document.querySelector('[data-testid="sketch-canvas"]');
      node.dispatchEvent(new MouseEvent('mousedown', { clientX: 180, clientY: 140, bubbles: true }));
      node.dispatchEvent(new MouseEvent('mousedown', { clientX: 430, clientY: 320, bubbles: true }));
      return true;
    })()`,
  );
  await wait(300);
  await win.webContents.executeJavaScript(
    `document.querySelector('[data-testid="sketch-save"]').click()`,
  );
  await wait(500);
  await win.webContents.executeJavaScript(
    `document.querySelector('[data-testid="sketch-editor-close"]').click()`,
  );
  await wait(400);
  await win.webContents.executeJavaScript(
    `(() => {
      const node = Array.from(document.querySelectorAll('[data-testid^="model-tree-item-"]')).find(
        (item) => item.querySelector('.em-tree__label')?.textContent.trim().startsWith('草图'),
      );
      if (node) node.click();
      return Boolean(node);
    })()`,
  );
  await wait(300);
  await win.webContents.executeJavaScript(
    `Array.from(document.querySelectorAll('.em-menubar__trigger')).find(n => n.textContent.trim() === '建模').click()`,
  );
  await wait(300);
  await win.webContents.executeJavaScript(
    `Array.from(document.querySelectorAll('.em-menu__item')).find(n => n.textContent.trim().startsWith('拉伸')).click()`,
  );
  await wait(500);
  await win.webContents.executeJavaScript(
    `document.querySelector('[data-testid="feature-confirm"]').click()`,
  );
  console.log('FEATURE CONFIRM CLICKED');

  for (let i = 0; i < 15; i += 1) {
    await wait(2000);
    const state = await win.webContents.executeJavaScript(
      `(() => {
        const read = (selector) => {
          const node = document.querySelector(selector);
          return node ? node.textContent.trim() : null;
        };
        return {
          kernel: read('[data-testid="status-bar-kernel"]'),
          status: read('.em-statusbar__group:first-child .em-statusbar__item'),
          featureError: read('[data-testid="feature-error"]'),
          dialogOpen: Boolean(document.querySelector('[data-testid="feature-confirm"]')),
          kernelError: read('[data-testid="properties-kernel-not-ready"]'),
          treeLabels: Array.from(document.querySelectorAll('[data-testid^="model-tree-item-"] .em-tree__label')).map(n => n.textContent.trim()),
        };
      })()`,
    );
    console.log(`T+${(i + 1) * 2}s:`, JSON.stringify(state));
    if (state.kernel && state.kernel.includes('就绪')) {
      break;
    }
  }

  console.log('CONSOLE LOGS:', JSON.stringify(logs.slice(0, 40), null, 2));
  app.quit();
}

app.whenReady().then(() => {
  void main();
});
