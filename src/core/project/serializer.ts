/**
 * 工程文件序列化与反序列化。
 *
 * 序列化只负责「文档 → 文本」与「文本 → 任意 JSON 值」，
 * 不做校验与迁移：完整的打开流程见 `loadProjectFile`。
 */

import { SCHEMA_VERSION, type ProjectDocument } from '../types/document';
import type { MaterialSnapshot } from '../materials/types';
import { PROJECT_FILE_EXTENSION, PROJECT_FILE_FORMAT, PROJECT_FILE_SCHEMA_VERSION } from './schema';

/** 序列化选项。 */
export interface SerializeOptions {
  /** 工程首次创建时间（ISO 8601）；缺省时使用当前时间。 */
  createdAt?: string;
  /** 保存时间（ISO 8601）；缺省时使用当前时间。 */
  modifiedAt?: string;
  /**
   * 阶段 7：写入工程的材料快照。
   *
   * 快照由应用服务根据对象实际引用的材料生成，
   * 使工程文件自包含：即使本机材料库变化，重新打开仍得到当时的结果。
   */
  materials?: MaterialSnapshot[];
}

/**
 * 深拷贝文档，避免保存过程中文档继续被修改导致内容前后不一致。
 *
 * 工程文档全部由 JSON 可表达的数据构成，因此 JSON 往返即可得到独立副本。
 */
function cloneDocument(document: ProjectDocument): ProjectDocument {
  return JSON.parse(JSON.stringify(document)) as ProjectDocument;
}

/**
 * 把工程文档序列化为 .em3d 文件文本。
 *
 * 输出使用 2 空格缩进，便于人工查看与版本管理差异。
 */
export function serializeProjectFile(
  document: ProjectDocument,
  options: SerializeOptions = {},
): string {
  const now = new Date().toISOString();
  const cloned = cloneDocument(document);
  if (options.materials !== undefined) {
    // 材料快照覆盖文档中的旧快照，保证保存的是当前实际使用的材料。
    cloned.materials = options.materials;
  }
  const payload = {
    manifest: {
      format: PROJECT_FILE_FORMAT,
      application: 'EasyModel 3D',
      schemaVersion: PROJECT_FILE_SCHEMA_VERSION,
      createdAt: options.createdAt ?? now,
      modifiedAt: options.modifiedAt ?? now,
    },
    document: cloned,
  };
  return JSON.stringify(payload, null, 2);
}

/** JSON 解析结果。 */
export type JsonParseResult = { ok: true; value: unknown } | { ok: false; errors: string[] };

/**
 * 解析 .em3d 文件文本。
 *
 * 只做 JSON 语法解析；语法错误时给出带位置信息的明确提示。
 */
export function parseProjectJson(raw: string): JsonParseResult {
  if (raw.trim() === '') {
    return { ok: false, errors: ['工程文件为空文件'] };
  }
  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, errors: [`工程文件不是合法的 JSON：${detail}`] };
  }
}

/** 由工程名推导默认文件名。 */
export function suggestFileName(projectName: string): string {
  const safe = projectName.replace(/[\\/:*?"<>|]/g, '_').trim();
  const base = safe === '' ? '未命名工程' : safe;
  return base.endsWith(PROJECT_FILE_EXTENSION) ? base : base + PROJECT_FILE_EXTENSION;
}

/** 文档 schema 版本，与文件容器版本相互独立但当前保持一致。 */
export const DOCUMENT_SCHEMA_VERSION = SCHEMA_VERSION;
