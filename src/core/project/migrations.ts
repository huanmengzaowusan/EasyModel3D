/**
 * 工程文件版本迁移链。
 *
 * 迁移规则：把某个历史版本的工程文件升级到当前支持的版本。
 * 规则以「源版本」为键，逐级向上迁移，每一步都必须让版本号严格递增，
 * 防止出现循环迁移导致应用卡死。
 *
 * 规则只做数据形状的转换，不做业务校验；
 * 校验由 `validateProjectFile` 在迁移完成后统一执行。
 */

import { isPlainObject } from './validator';
import {
  LEGACY_FLAT_SCHEMA_VERSION,
  PROJECT_FILE_SCHEMA_VERSION,
  PROJECT_FILE_SCHEMA_VERSION_1_0,
  PROJECT_FILE_SCHEMA_VERSION_1_1,
  PROJECT_FILE_SCHEMA_VERSION_1_2,
} from './schema';
import type { Em3dFile } from './schema';

/** 迁移结果。 */
export interface MigrationResult {
  ok: boolean;
  errors: string[];
  /** 已执行的迁移说明，例如「0.9 → 1.0」。 */
  applied: string[];
  /** 迁移完成后的工程文件。 */
  file?: Em3dFile;
}

/** 单条迁移规则：接收旧结构，返回新结构。 */
type MigrationRule = (value: Record<string, unknown>) => Record<string, unknown>;

/** 迁移链：键为源版本号。 */
const MIGRATIONS: Record<string, MigrationRule> = {
  /**
   * v0.9：阶段 5 之前设计稿约定的扁平日历文档（只有 document 内容，没有 manifest）。
   * 升级方式：补上 manifest 包装层，并把文档 schema 版本同步到当前版本。
   */
  [LEGACY_FLAT_SCHEMA_VERSION]: (value) => {
    const legacyDocument = isPlainObject(value['document']) ? value['document'] : value;
    const now = new Date().toISOString();
    const createdAt = typeof value['createdAt'] === 'string' ? value['createdAt'] : now;
    const document = {
      ...legacyDocument,
      schemaVersion: PROJECT_FILE_SCHEMA_VERSION_1_0,
    };
    return {
      manifest: {
        format: 'em3d',
        application: 'EasyModel 3D',
        schemaVersion: PROJECT_FILE_SCHEMA_VERSION_1_0,
        createdAt,
        modifiedAt: now,
      },
      document,
    };
  },

  /**
   * v1.0：阶段 7 的工程文件，只包含基础几何体对象。
   * 阶段 8 引入草图 / 特征 / 实体三类对象，工程文件 schema 升级为 1.1。
   *
   * 旧文件里的对象结构完全兼容（基础几何体的字段没有变化），
   * 因此这一步只推进版本号：文档内的 schemaVersion 同步更新。
   */
  [PROJECT_FILE_SCHEMA_VERSION_1_0]: (value) => {
    const now = new Date().toISOString();
    const manifest = isPlainObject(value['manifest']) ? value['manifest'] : {};
    const document = isPlainObject(value['document']) ? value['document'] : {};
    return {
      ...value,
      manifest: {
        format: 'em3d',
        application: 'EasyModel 3D',
        createdAt: typeof manifest['createdAt'] === 'string' ? manifest['createdAt'] : now,
        modifiedAt: now,
        schemaVersion: PROJECT_FILE_SCHEMA_VERSION_1_1,
      },
      document: {
        ...document,
        schemaVersion: PROJECT_FILE_SCHEMA_VERSION_1_1,
      },
    };
  },

  /**
   * v1.1：阶段 8 的工程文件。
   * 阶段 9 为网格对象补充网格数据、为文档增加可选分析工况（simulation）。
   *
   * 两个新字段都是可选且向后兼容的：旧文件没有这些字段，
   * 打开后表现为「尚未生成网格 / 尚未创建分析」，因此这一步只推进版本号。
   */
  [PROJECT_FILE_SCHEMA_VERSION_1_1]: (value) => {
    const now = new Date().toISOString();
    const manifest = isPlainObject(value['manifest']) ? value['manifest'] : {};
    const document = isPlainObject(value['document']) ? value['document'] : {};
    return {
      ...value,
      manifest: {
        ...manifest,
        format: 'em3d',
        application: 'EasyModel 3D',
        createdAt: typeof manifest['createdAt'] === 'string' ? manifest['createdAt'] : now,
        modifiedAt: now,
        schemaVersion: PROJECT_FILE_SCHEMA_VERSION_1_2,
      },
      document: {
        ...document,
        schemaVersion: PROJECT_FILE_SCHEMA_VERSION_1_2,
      },
    };
  },

  /**
   * v1.2：阶段 9 至 1.0.1 的工程文件，simulation 是单个工况对象。
   * 1.1.0 把仿真升级为多工况容器（cases + results + activeCaseId）。
   *
   * - 旧文件没有 simulation → 保持缺失（打开后表现为尚未创建分析）；
   * - 旧的单工况 → 包装为 `cases: [工况]` 并设为激活工况，结果列表为空；
   * - 旧工况缺少 createdAt / modifiedAt（1.2 不要求）→ 补充迁移时刻。
   */
  [PROJECT_FILE_SCHEMA_VERSION_1_2]: (value) => {
    const now = new Date().toISOString();
    const manifest = isPlainObject(value['manifest']) ? value['manifest'] : {};
    const document = isPlainObject(value['document']) ? value['document'] : {};
    const legacy = document['simulation'];
    let simulation: Record<string, unknown> | undefined;
    if (isPlainObject(legacy) && typeof legacy['id'] === 'string') {
      simulation = {
        activeCaseId: legacy['id'],
        cases: [
          {
            ...legacy,
            createdAt: typeof legacy['createdAt'] === 'string' ? legacy['createdAt'] : now,
            modifiedAt: typeof legacy['modifiedAt'] === 'string' ? legacy['modifiedAt'] : now,
          },
        ],
        results: [],
      };
    }
    return {
      ...value,
      manifest: {
        ...manifest,
        format: 'em3d',
        application: 'EasyModel 3D',
        createdAt: typeof manifest['createdAt'] === 'string' ? manifest['createdAt'] : now,
        modifiedAt: now,
        schemaVersion: PROJECT_FILE_SCHEMA_VERSION,
      },
      document: {
        ...document,
        ...(simulation ? { simulation } : { simulation: undefined }),
        schemaVersion: PROJECT_FILE_SCHEMA_VERSION,
      },
    };
  },
};

/** 比较两个语义化版本号，返回负数 / 0 / 正数。 */
export function compareVersions(left: string, right: string): number {
  const parse = (version: string): number[] =>
    version.split('.').map((part) => {
      const value = Number.parseInt(part, 10);
      return Number.isFinite(value) ? value : 0;
    });
  const a = parse(left);
  const b = parse(right);
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0);
    if (diff !== 0) {
      return diff < 0 ? -1 : 1;
    }
  }
  return 0;
}

/** 探测工程文件的版本号：优先 manifest，其次 document，最后根节点。 */
export function detectSchemaVersion(value: unknown): string | null {
  if (!isPlainObject(value)) {
    return null;
  }
  const manifest = value['manifest'];
  if (isPlainObject(manifest) && typeof manifest['schemaVersion'] === 'string') {
    return manifest['schemaVersion'];
  }
  const document = value['document'];
  if (isPlainObject(document) && typeof document['schemaVersion'] === 'string') {
    return document['schemaVersion'];
  }
  if (typeof value['schemaVersion'] === 'string') {
    return value['schemaVersion'];
  }
  return null;
}

/**
 * 把任意工程文件内容迁移到当前支持的版本。
 *
 * - 未来版本（版本号高于当前）直接报错，提示用户升级应用；
 * - 历史版本按迁移链逐级升级；
 * - 缺少迁移规则时明确报错，不做「尽力而为」的静默处理。
 */
export function migrateProjectFile(value: unknown): MigrationResult {
  const applied: string[] = [];

  let version = detectSchemaVersion(value);
  if (version === null) {
    return {
      ok: false,
      errors: ['无法识别工程文件版本：缺少 schemaVersion 字段'],
      applied,
    };
  }

  if (compareVersions(version, PROJECT_FILE_SCHEMA_VERSION) > 0) {
    return {
      ok: false,
      errors: [
        `工程文件版本 v${version} 高于当前应用支持的 v${PROJECT_FILE_SCHEMA_VERSION}，请升级 EasyModel 3D 后再打开`,
      ],
      applied,
    };
  }

  let current = value;
  let guard = 0;

  while (compareVersions(version, PROJECT_FILE_SCHEMA_VERSION) < 0) {
    guard += 1;
    if (guard > 20) {
      return {
        ok: false,
        errors: ['工程文件迁移异常：版本迭代次数过多'],
        applied,
      };
    }
    const rule = MIGRATIONS[version];
    if (!rule) {
      return {
        ok: false,
        errors: [
          `缺少从工程文件版本 v${version} 升级到 v${PROJECT_FILE_SCHEMA_VERSION} 的迁移规则`,
        ],
        applied,
      };
    }
    if (!isPlainObject(current)) {
      return { ok: false, errors: ['工程文件结构在迁移过程中损坏'], applied };
    }
    const next = rule(current);
    const nextVersion = detectSchemaVersion(next);
    if (nextVersion === null || compareVersions(nextVersion, version) <= 0) {
      return {
        ok: false,
        errors: [
          `从 v${version} 迁移后版本号未正确推进${nextVersion ? `（得到 ${nextVersion}）` : ''}`,
        ],
        applied,
      };
    }
    applied.push(`${version} → ${nextVersion}`);
    current = next;
    version = nextVersion;
  }

  return {
    ok: true,
    errors: [],
    applied,
    file: current as Em3dFile,
  };
}
