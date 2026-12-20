/** 工程文件扩展名。 */
export const PROJECT_FILE_EXTENSION = '.em3d';

/** 渲染进程可见的运行时信息。 */
export interface AppRuntimeInfo {
  appVersion: string;
  platform: string;
  electronVersion: string;
  chromeVersion: string;
  nodeVersion: string;
}

/**
 * 最近工程列表条目。
 *
 * 与渲染进程 `src/core/project/schema.ts` 中的同名类型保持一致的字段约定，
 * 两者分属不同 tsconfig，无法共享同一份声明。
 */
export interface RecentProjectEntry {
  /** 工程文件的绝对路径。 */
  path: string;
  /** 工程名称。 */
  name: string;
  /** 最近打开时间（ISO 8601）。 */
  openedAt: string;
}

/** 自动保存条目的元信息。 */
export interface AutosaveMeta {
  /** 工程 ID，用于区分自动保存槽位。 */
  projectId: string;
  /** 工程名称。 */
  projectName: string;
  /** 用户手动保存的目标路径；从未手动保存过时为 null。 */
  filePath: string | null;
}

/** 自动保存索引条目。 */
export interface AutosaveEntry extends AutosaveMeta {
  /** 自动保存时间（ISO 8601）。 */
  savedAt: string;
}

/** 未保存更改的处理选择。 */
export type UnsavedDecision = 'save' | 'discard' | 'cancel';

/** 读取文件的结果。 */
export interface FileReadResult {
  ok: boolean;
  /** 文件文本，成功时存在。 */
  content?: string;
  /** 失败原因。 */
  error?: string;
}

/** 写入文件的结果。 */
export interface FileWriteResult {
  ok: boolean;
  /** 失败原因。 */
  error?: string;
}

/** 自动保存读取结果。 */
export interface AutosaveReadResult {
  ok: boolean;
  /** 是否存在可恢复的自动保存内容。 */
  available: boolean;
  /** 自动保存内容。 */
  content?: string;
  /** 自动保存元信息。 */
  meta?: AutosaveMeta;
  /** 自动保存时间（ISO 8601）。 */
  savedAt?: string;
  /** 失败原因。 */
  error?: string;
}
