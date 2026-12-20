import { vi } from 'vitest';

/** 桌面桥接替身的可配置行为。 */
export interface FakeBridgeOptions {
  /** 打开工程时返回的文件内容。 */
  readContent?: string;
  /** 读取工程时的错误信息，设置后读取必定失败。 */
  readError?: string;
  /** 写入工程时的错误信息，设置后写入必定失败。 */
  writeError?: string;
  /** 「打开工程」对话框结果。 */
  openDialogResult?: { canceled: boolean; filePath: string | null };
  /** 「保存工程」对话框结果。 */
  saveDialogResult?: { canceled: boolean; filePath: string | null };
  /** 未保存更改确认框的选择。 */
  unsavedDecision?: 'save' | 'discard' | 'cancel';
  /** 自动保存读取结果。 */
  autosaveContent?: string | null;
}

export interface FakeDesktopBridge {
  /** 写入工程的记录：路径与内容。 */
  writes: { path: string; content: string }[];
  /** 自动保存的记录。 */
  autosaves: { content: string; meta: Em3dAutosaveMeta }[];
  /** 最近工程列表。 */
  recent: Em3dRecentProject[];
  /** 读取工程的记录。 */
  reads: string[];
  /** 未保存确认框被调用的次数。 */
  unsavedCalls: number;
  /** 关闭窗口的次数。 */
  closeCalls: number;
  /** 卸载桥接替身。 */
  restore: () => void;
}

/**
 * 安装桌面桥接替身。
 *
 * 渲染进程的所有桌面能力都经由 window.em3d，测试用替身替代真实 Electron 通路，
 * 便于在不启动桌面窗口的情况下验证工程文件流程。
 */
export function installFakeDesktopBridge(options: FakeBridgeOptions = {}): FakeDesktopBridge {
  const previous = window.em3d;
  const writes: FakeDesktopBridge['writes'] = [];
  const autosaves: FakeDesktopBridge['autosaves'] = [];
  const reads: string[] = [];
  const recent: Em3dRecentProject[] = [];
  const state = { unsavedCalls: 0, closeCalls: 0 };

  const bridge = {
    app: {
      getInfo: vi.fn(async () => ({
        appVersion: '0.5.0-test',
        platform: 'win32',
        electronVersion: '45.0.0',
        chromeVersion: '140.0.0',
        nodeVersion: '22.0.0',
      })),
    },
    window: {
      minimize: vi.fn(async () => undefined),
      maximize: vi.fn(async () => undefined),
      unmaximize: vi.fn(async () => undefined),
      toggleMaximize: vi.fn(async () => undefined),
      close: vi.fn(async () => {
        state.closeCalls += 1;
      }),
      isMaximized: vi.fn(async () => false),
      onCloseRequest: vi.fn(() => () => undefined),
      confirmClose: vi.fn(async () => undefined),
    },
    project: {
      openDialog: vi.fn(async () => options.openDialogResult ?? { canceled: true, filePath: null }),
      saveDialog: vi.fn(async () => options.saveDialogResult ?? { canceled: true, filePath: null }),
      readFile: vi.fn(async (filePath: string) => {
        reads.push(filePath);
        if (options.readError) {
          return { ok: false, error: options.readError };
        }
        return { ok: true, content: options.readContent ?? '' };
      }),
      writeFile: vi.fn(async (filePath: string, content: string) => {
        if (options.writeError) {
          return { ok: false, error: options.writeError };
        }
        writes.push({ path: filePath, content });
        return { ok: true };
      }),
      listRecent: vi.fn(async () => [...recent]),
      addRecent: vi.fn(async (entry: Em3dRecentProject) => {
        recent.unshift(entry);
        return [...recent];
      }),
      clearRecent: vi.fn(async () => {
        recent.length = 0;
        return [];
      }),
      writeAutosave: vi.fn(async (content: string, meta: Em3dAutosaveMeta) => {
        autosaves.push({ content, meta });
        return { ok: true };
      }),
      readAutosave: vi.fn(async () => {
        if (!options.autosaveContent) {
          return { ok: true, available: false };
        }
        return {
          ok: true,
          available: true,
          content: options.autosaveContent,
          savedAt: '2026-01-01T00:00:00.000Z',
          meta: { projectId: 'project-1', projectName: 'DemoPart', filePath: null },
        };
      }),
      clearAutosave: vi.fn(async () => ({ ok: true })),
      confirmUnsavedChanges: vi.fn(async () => {
        state.unsavedCalls += 1;
        return options.unsavedDecision ?? 'discard';
      }),
    },
  };

  window.em3d = bridge as unknown as Em3dBridge;

  return {
    writes,
    autosaves,
    recent,
    reads,
    get unsavedCalls() {
      return state.unsavedCalls;
    },
    get closeCalls() {
      return state.closeCalls;
    },
    restore: () => {
      window.em3d = previous;
    },
  };
}
