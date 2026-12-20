export {};

/** 渲染进程可见的桌面桥接契约（与 electron/preload.ts 保持一致）。 */
declare global {
  interface Em3dRuntimeInfo {
    appVersion: string;
    platform: string;
    electronVersion: string;
    chromeVersion: string;
    nodeVersion: string;
  }

  /** 最近工程列表条目。 */
  interface Em3dRecentProject {
    path: string;
    name: string;
    openedAt: string;
  }

  /** 自动保存元信息。 */
  interface Em3dAutosaveMeta {
    projectId: string;
    projectName: string;
    filePath: string | null;
  }

  /** 未保存更改的处理选择。 */
  type Em3dUnsavedDecision = 'save' | 'discard' | 'cancel';

  /** 文件读取结果。 */
  interface Em3dFileReadResult {
    ok: boolean;
    content?: string;
    error?: string;
  }

  /** 文件写入结果。 */
  interface Em3dFileWriteResult {
    ok: boolean;
    error?: string;
  }

  /** 自动保存读取结果。 */
  interface Em3dAutosaveReadResult {
    ok: boolean;
    available: boolean;
    content?: string;
    meta?: Em3dAutosaveMeta;
    savedAt?: string;
    error?: string;
  }

  interface Em3dBridge {
    app: {
      getInfo(): Promise<Em3dRuntimeInfo>;
    };
    window: {
      minimize(): Promise<void>;
      maximize(): Promise<void>;
      unmaximize(): Promise<void>;
      toggleMaximize(): Promise<void>;
      close(): Promise<void>;
      isMaximized(): Promise<boolean>;
      /** 主进程请求关闭窗口时回调渲染进程，返回取消订阅函数。 */
      onCloseRequest(handler: () => void): () => void;
      /** 渲染进程确认可以关闭。 */
      confirmClose(): Promise<void>;
    };
    project: {
      openDialog(): Promise<{ canceled: boolean; filePath: string | null }>;
      saveDialog(defaultName: string): Promise<{ canceled: boolean; filePath: string | null }>;
      readFile(filePath: string): Promise<Em3dFileReadResult>;
      writeFile(filePath: string, content: string): Promise<Em3dFileWriteResult>;
      listRecent(): Promise<Em3dRecentProject[]>;
      addRecent(entry: Em3dRecentProject): Promise<Em3dRecentProject[]>;
      clearRecent(): Promise<Em3dRecentProject[]>;
      writeAutosave(content: string, meta: Em3dAutosaveMeta): Promise<Em3dFileWriteResult>;
      readAutosave(): Promise<Em3dAutosaveReadResult>;
      clearAutosave(projectId: string): Promise<{ ok: boolean }>;
      confirmUnsavedChanges(projectName: string): Promise<Em3dUnsavedDecision>;
    };
  }

  interface Window {
    em3d?: Em3dBridge;
  }
}
