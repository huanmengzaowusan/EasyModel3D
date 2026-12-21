/**
 * 统一应用错误分类（核心层，1.0.1 错误处理规范）。
 *
 * 设计约定（对应 docs/audit/1.0.1-security-review.md 与阶段 A 方案）：
 * - 几何内核已有独立的 `GeometryKernelError`（NOT_READY / OPERATION_FAILED 等），
 *   本模块通过 KERNEL_NOT_READY / KERNEL_OPERATION_FAILED 与之映射，不重复建体系；
 * - 每个错误必须带错误码与发生阶段，便于日志定位；用户界面只展示
 *   `message`（简洁中文），不展示堆栈与诊断上下文；
 * - 日志只输出阶段、错误码与明确给定的上下文，不记录敏感本地路径或用户数据；
 * - 不允许静默回退到虚假结果：失败必须带码上抛。
 */

/** 应用级错误码（覆盖工程 / CAD / CAE 主链路）。 */
export type AppErrorCode =
  /** 输入校验失败（参数非法、工况未就绪等）。 */
  | 'VALIDATION_ERROR'
  /** 工程文件读写失败（磁盘 IO、权限、体积超限）。 */
  | 'PROJECT_IO_ERROR'
  /** 工程文件格式错误（解析、迁移、结构校验不通过）。 */
  | 'PROJECT_FORMAT_ERROR'
  /** 几何内核未就绪（映射内核 NOT_READY）。 */
  | 'KERNEL_NOT_READY'
  /** 几何内核运算失败（映射内核 OPERATION_FAILED）。 */
  | 'KERNEL_OPERATION_FAILED'
  /** 网格生成失败。 */
  | 'MESH_GENERATION_FAILED'
  /** 未检测到求解器。 */
  | 'SOLVER_NOT_FOUND'
  /** 求解器运行失败（非零退出码、结果缺失等）。 */
  | 'SOLVER_FAILED'
  /** 求解超时。 */
  | 'SOLVER_TIMEOUT'
  /** 求解被用户取消。 */
  | 'SOLVER_CANCELLED'
  /** 求解结果解析失败。 */
  | 'RESULT_PARSE_FAILED'
  /** 结果已过期，不可作为当前模型结果使用。 */
  | 'RESULT_STALE';

/** 可识别的应用错误对象。 */
export class AppError extends Error {
  readonly code: AppErrorCode;
  /** 发生阶段（如 'project.open'、'solve'、'mesh.generate'），用于日志定位。 */
  readonly stage: string;
  /** 可诊断上下文（不得包含敏感本地路径或用户数据）。 */
  readonly detail: string | undefined;

  constructor(code: AppErrorCode, stage: string, message: string, detail?: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.stage = stage;
    this.detail = detail;
  }
}

/** 判断任意值是否为 AppError。 */
export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}

/**
 * 从任意抛出的值提取「给用户看」的简洁中文消息。
 *
 * 不返回堆栈；Error 取 message，其余取字符串化结果；
 * 全部失败时返回调用方提供的兜底文案。
 */
export function describeError(value: unknown, fallback = '操作失败，请查看日志了解详情'): string {
  if (value instanceof Error) {
    const message = value.message.trim();
    // 空 message 的 Error 直接走兜底，避免把 "Error:" 当作用户提示。
    return message !== '' ? message : fallback;
  }
  const text = typeof value === 'string' ? value.trim() : String(value ?? '').trim();
  return text !== '' ? text : fallback;
}

/** 日志前缀，便于在控制台中过滤。 */
const LOG_PREFIX = '[EM3D]';

/**
 * 记录一条应用错误日志：阶段 + 错误码 + 可诊断上下文。
 *
 * 堆栈只进控制台（诊断用途），调用方不得把它放进用户提示。
 * `context` 只记录明确传入的非敏感键值对。
 */
export function logAppError(
  scope: string,
  error: unknown,
  context?: Record<string, string | number | boolean>,
): void {
  const code = isAppError(error) ? error.code : 'UNCLASSIFIED';
  const stage = isAppError(error) ? error.stage : scope;
  const contextParts = Object.entries(context ?? {}).map(
    ([key, value]) => `${key}=${String(value)}`,
  );
  const contextText = contextParts.length > 0 ? ` ${contextParts.join(' ')}` : '';
  const message = describeError(error, '无错误消息');
  // console.error 保留堆栈供诊断；用户界面永远只使用 describeError 的结果。
  console.error(`${LOG_PREFIX}[${scope}] stage=${stage} code=${code}${contextText} :: ${message}`);
}
