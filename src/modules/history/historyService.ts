/**
 * 撤销 / 重做应用服务。
 *
 * 界面层与各业务服务只通过本服务登记和回退文档修改，
 * 不直接接触 `CommandHistory` 实例：
 * - 执行命令时自动把文档上下文接到历史栈上；
 * - 每次历史变化后同步历史状态，供按钮可用状态实时刷新。
 */

import type { Command, CommandContext, CommandResult } from '../../core/history/command';
import { CommandHistory } from '../../core/history/history';
import { useDocumentStore } from '../../stores/documentStore';
import { useHistoryStore } from '../../stores/historyStore';

/** 历史操作结果：成功时附带被撤销 / 重做的命令名称。 */
export interface HistoryResult extends CommandResult {
  /** 被撤销或重做的命令名称，成功时给出。 */
  label?: string;
}

/** 以工程文档为后端的命令上下文。 */
function createDocumentContext(): CommandContext {
  return {
    getObjects: () => useDocumentStore.getState().document.objects,
    setObjects: (objects) => useDocumentStore.getState().replaceObjects(objects),
    getSelectedObjectId: () => useDocumentStore.getState().selectedObjectId,
    setSelectedObjectId: (id) => useDocumentStore.getState().selectObject(id),
    markDirty: () => useDocumentStore.getState().markDirty(),
  };
}

/** 全局唯一的命令历史栈。 */
const history = new CommandHistory();

/** 与历史栈绑定的文档上下文。 */
const context = createDocumentContext();

/** 把历史栈状态同步到界面状态存储。 */
function syncHistoryState(): void {
  useHistoryStore.getState().sync(history.snapshot());
}

export const historyService = {
  /**
   * 执行命令并登记到历史。
   *
   * 执行失败的操作不会进入历史栈，调用方据此反馈错误。
   */
  execute(command: Command): HistoryResult {
    const result = history.execute(command, context);
    syncHistoryState();
    if (!result.ok) {
      return result;
    }
    return { ok: true, errors: [], label: command.label };
  },

  /** 撤销最近一次操作。 */
  undo(): HistoryResult {
    const label = history.undoLabel;
    const result = history.undo(context);
    syncHistoryState();
    if (!result.ok) {
      return result;
    }
    return { ok: true, errors: [], label: label ?? undefined };
  },

  /** 重做最近一次被撤销的操作。 */
  redo(): HistoryResult {
    const label = history.redoLabel;
    const result = history.redo(context);
    syncHistoryState();
    if (!result.ok) {
      return result;
    }
    return { ok: true, errors: [], label: label ?? undefined };
  },

  /** 是否存在可撤销的操作。 */
  canUndo(): boolean {
    return history.canUndo;
  },

  /** 是否存在可重做的操作。 */
  canRedo(): boolean {
    return history.canRedo;
  },

  /**
   * 清空历史。
   *
   * 新建工程、打开工程与恢复自动保存后调用：
   * 那些场景换掉了整个文档，旧的撤销步骤已失去意义。
   */
  clear(): void {
    history.clear();
    syncHistoryState();
  },
};
