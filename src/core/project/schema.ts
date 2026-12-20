/**
 * 工程文件（.em3d）结构定义。
 *
 * 阶段 5 起，工程文件是内存文档与磁盘之间唯一的持久化契约。
 * 文件格式一旦发布，只能通过 schemaVersion 与迁移链演进，
 * 不得直接修改历史版本中字段的含义。
 */

import type { ProjectDocument } from '../types/document';

/** 工程文件容器版本号（1.1.0：仿真升级为多工况容器 + 结果持久化）。 */
export const PROJECT_FILE_SCHEMA_VERSION = '1.3';

/** 阶段 9~1.0.1 的工程文件容器版本号，作为迁移链的中间节点。 */
export const PROJECT_FILE_SCHEMA_VERSION_1_2 = '1.2';

/** 阶段 8 的工程文件容器版本号，作为迁移链的中间节点。 */
export const PROJECT_FILE_SCHEMA_VERSION_1_1 = '1.1';

/** 阶段 7 的工程文件容器版本号，作为迁移链的中间节点。 */
export const PROJECT_FILE_SCHEMA_VERSION_1_0 = '1.0';

/**
 * 早期设计稿中的扁平文档版本。
 *
 * 阶段 5 之前的 `docs/data-format.md` 已约定 document.json 的结构，
 * 但没有 manifest 包装层，文件里只有一份平铺的文档。
 * 该格式作为迁移链的起点被保留：打开 v0.9 文件时自动升级为 v1.0。
 */
export const LEGACY_FLAT_SCHEMA_VERSION = '0.9';

/** 工程文件扩展名。 */
export const PROJECT_FILE_EXTENSION = '.em3d';

/** 文件格式标识，用于识别非本程序产生的文件。 */
export const PROJECT_FILE_FORMAT = 'em3d';

/** 文件头元信息。 */
export interface Em3dManifest {
  /** 格式标识，固定为 'em3d'。 */
  format: typeof PROJECT_FILE_FORMAT;
  /** 写入程序名称。 */
  application: string;
  /** 容器版本号，迁移链依据。 */
  schemaVersion: string;
  /** 首次创建时间（ISO 8601）。 */
  createdAt: string;
  /** 最近一次保存时间（ISO 8601）。 */
  modifiedAt: string;
}

/** 工程文件内容。 */
export interface Em3dFile {
  manifest: Em3dManifest;
  document: ProjectDocument;
}

/** 最近工程列表条目。 */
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

/** 未保存更改的处理选择。 */
export type UnsavedDecision = 'save' | 'discard' | 'cancel';
