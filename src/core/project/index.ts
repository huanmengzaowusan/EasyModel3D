/**
 * 工程文件核心模块统一出口。
 *
 * `loadProjectFile` 是打开工程的唯一流程：
 * JSON 解析 → 版本迁移 → 结构校验，任何一步失败都返回明确错误，
 * 不会把不完整的数据写进工程文档。
 */

import { migrateProjectFile } from './migrations';
import { parseProjectJson } from './serializer';
import { validateProjectFile } from './validator';
import type { Em3dFile } from './schema';
import type { ProjectDocument } from '../types/document';

/** 工程文件载入结果。 */
export interface ProjectLoadResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  /** 已迁移的版本说明。 */
  applied: string[];
  /** 载入后的工程文件。 */
  file?: Em3dFile;
  /** 载入后的工程文档。 */
  document?: ProjectDocument;
}

/**
 * 载入工程文件文本。
 *
 * 校验失败时不会返回文档，调用方必须保留原文档不变。
 */
export function loadProjectFile(raw: string): ProjectLoadResult {
  const parsed = parseProjectJson(raw);
  if (!parsed.ok) {
    return { ok: false, errors: parsed.errors, warnings: [], applied: [] };
  }

  const migrated = migrateProjectFile(parsed.value);
  if (!migrated.ok || !migrated.file) {
    return { ok: false, errors: migrated.errors, warnings: [], applied: migrated.applied };
  }

  const validation = validateProjectFile(migrated.file);
  if (!validation.ok) {
    return {
      ok: false,
      errors: validation.errors,
      warnings: validation.warnings,
      applied: migrated.applied,
    };
  }

  return {
    ok: true,
    errors: [],
    warnings: validation.warnings,
    applied: migrated.applied,
    file: migrated.file,
    document: migrated.file.document,
  };
}

export * from './schema';
export * from './serializer';
export * from './validator';
export * from './migrations';
