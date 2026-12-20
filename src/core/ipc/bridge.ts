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
