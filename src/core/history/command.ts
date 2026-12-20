/**
 * 可撤销命令接口（核心领域层）。
 *
 * 命令是「一次可回退的文档修改」的统一表达：
 * - `execute` 施加修改，`undo` 精确回退；
 * - 命令不接触 React、Zustand 与 Three.js，只通过 `CommandContext` 读写文档；
 * - `mergeGroup` 表达「连续操作」分组，相同分组的相邻命令会合并为一步。
 */

import type { ModelObject } from '../types/document';

/**
 * 命令执行上下文。
 *
 * 由应用服务提供实现，核心层因此不依赖任何具体状态容器。
 */
export interface CommandContext {
  /** 读取当前文档中的模型对象（顺序即模型树显示顺序）。 */
  getObjects(): ModelObject[];
  /** 整体替换文档中的模型对象列表。 */
  setObjects(objects: ModelObject[]): void;
  /** 读取当前选中的对象 ID。 */
  getSelectedObjectId(): string | null;
  /** 设置当前选中的对象 ID；引用不存在的对象时按清除处理。 */
  setSelectedObjectId(id: string | null): void;
  /** 标记工程存在未保存修改。 */
  markDirty(): void;
}

/** 命令执行结果。 */
export interface CommandResult {
  ok: boolean;
  /** 失败原因，成功时为空数组。 */
  errors: string[];
}

/** 可撤销命令。 */
export interface Command {
  /** 命令类型标识，便于日志与调试。 */
  readonly id: string;
  /** 面向用户的操作名称，用于状态栏提示。 */
  readonly label: string;
  /**
   * 合并分组标识。
   *
   * 为 null 表示该命令不与任何命令合并；
   * 相同非空分组且相邻的命令会合并为一步（例如一次连续拖拽）。
   */
  readonly mergeGroup: string | null;
  /** 施加修改。 */
  execute(context: CommandContext): CommandResult;
  /** 回退修改。 */
  undo(context: CommandContext): CommandResult;
  /**
   * 吸收后续同类命令。
   *
   * 返回 true 表示本次命令已被合并，调用方不应再把它压入历史栈。
   */
  mergeWith?(next: Command): boolean;
}

/** 构造成功结果。 */
export function commandOk(): CommandResult {
  return { ok: true, errors: [] };
}

/** 构造失败结果。 */
export function commandFail(errors: string[]): CommandResult {
  return { ok: false, errors };
}
