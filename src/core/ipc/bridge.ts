/**
 * 渲染进程访问桌面能力的统一入口。
 * 在浏览器中直接打开页面时（无 Electron 预加载）返回 null，调用方需优雅降级。
 */

export function getDesktopBridge(): Em3dBridge | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return window.em3d ?? null;
}

export async function fetchRuntimeInfo(): Promise<Em3dRuntimeInfo | null> {
  const bridge = getDesktopBridge();
  if (!bridge) {
    return null;
  }
  try {
    return await bridge.app.getInfo();
  } catch (error) {
    console.warn('读取运行时信息失败：', error);
    return null;
  }
}

/**
 * 几何内核与 STEP 交换桥接。
 *
 * 浏览器预览模式（直接用 Vite 打开页面）没有预加载脚本，
 * 此时返回 null，调用方必须给出明确提示而不是静默失败。
 */
export function getKernelBridge(): Em3dBridge['kernel'] | null {
  const bridge = getDesktopBridge();
  if (!bridge || !bridge.kernel) {
    return null;
  }
  return bridge.kernel;
}

/**
 * 工程文件桥接。
 *
 * 浏览器预览模式（直接用 Vite 打开页面）没有预加载脚本，
 * 此时返回 null，调用方必须给出明确提示而不是静默失败。
 */
export function getProjectBridge(): Em3dBridge['project'] | null {
  const bridge = getDesktopBridge();
  if (!bridge || !bridge.project) {
    return null;
  }
  return bridge.project;
}

/**
 * 仿真前处理桥接（阶段 9：gmsh 检测与网格生成）。
 *
 * 浏览器预览模式返回 null，调用方必须给出明确提示而不是静默失败。
 */
export function getSimulationBridge(): Em3dBridge['simulation'] | null {
  const bridge = getDesktopBridge();
  if (!bridge || !bridge.simulation) {
    return null;
  }
  return bridge.simulation;
}
