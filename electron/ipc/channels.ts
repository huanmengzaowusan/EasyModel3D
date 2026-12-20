/** 主进程与渲染进程之间的 IPC 通道常量（唯一来源）。 */
export const IPC_CHANNELS = {
  appGetInfo: 'app:get-info',
  windowMinimize: 'window:minimize',
  windowMaximize: 'window:maximize',
  windowUnmaximize: 'window:unmaximize',
  windowToggleMaximize: 'window:toggle-maximize',
  windowClose: 'window:close',
  windowIsMaximized: 'window:is-maximized',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
