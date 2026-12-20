/** 渲染进程可见的运行时信息。 */
export interface AppRuntimeInfo {
  appVersion: string;
  platform: string;
  electronVersion: string;
  chromeVersion: string;
  nodeVersion: string;
}

export interface WindowState {
  maximized: boolean;
}
