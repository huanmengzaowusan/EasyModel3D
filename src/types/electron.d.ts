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
    };
  }

  interface Window {
    em3d?: Em3dBridge;
  }
}
