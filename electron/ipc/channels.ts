/** 主进程与渲染进程之间的 IPC 通道常量（唯一来源）。 */
export const IPC_CHANNELS = {
  appGetInfo: 'app:get-info',
  appRequestClose: 'app:request-close',
  appConfirmClose: 'app:confirm-close',
  windowMinimize: 'window:minimize',
  windowMaximize: 'window:maximize',
  windowUnmaximize: 'window:unmaximize',
  windowToggleMaximize: 'window:toggle-maximize',
  windowClose: 'window:close',
  windowIsMaximized: 'window:is-maximized',
  projectOpenDialog: 'project:open-dialog',
  projectSaveDialog: 'project:save-dialog',
  projectReadFile: 'project:read-file',
  projectWriteFile: 'project:write-file',
  projectListRecent: 'project:list-recent',
  projectAddRecent: 'project:add-recent',
  projectClearRecent: 'project:clear-recent',
  projectWriteAutosave: 'project:write-autosave',
  projectReadAutosave: 'project:read-autosave',
  projectClearAutosave: 'project:clear-autosave',
  projectConfirmUnsaved: 'project:confirm-unsaved',
  cadReadWasm: 'cad:read-wasm',
  cadImportStep: 'cad:import-step',
  cadExportStep: 'cad:export-step',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
