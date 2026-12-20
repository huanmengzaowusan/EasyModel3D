/**
 * 撤销 / 重做历史栈（核心领域层）。
 *
 * 只负责历史条目的进出与合并，不关心命令具体做了什么；
 * 任何命令的读写都通过 `CommandContext` 完成，便于脱离界面单独测试。
 */

import type { Command, CommandContext, CommandResult } from './command';
import { commandFail } from './command';

/** 历史栈默认容量：超出后丢弃最早的一条。 */
export const DEFAULT_HISTORY_LIMIT = 100;

/** 历史栈对外暴露的只读快照，供界面决定按钮可用状态。 */
export interface HistorySnapshot {
  canUndo: boolean;
  canRedo: boolean;
  /** 待撤销命令的名称，无可撤销操作时为 null。 */
  undoLabel: string | null;
  /** 待重做命令的名称，无可重做操作时为 null。 */
  redoLabel: string | null;
  undoDepth: number;
  redoDepth: number;
}

/**
 * 命令历史管理器。
 *
 * 约定：
 * - 执行失败的操作不会进入历史栈；
 * - 撤销失败时命令会回到原位置，保证历史与文档始终一致；
 * - 任何新的操作都会清空重做栈。
 */
export class CommandHistory {
  private readonly undoStack: Command[] = [];

  private readonly redoStack: Command[] = [];

  private readonly limit: number;

  constructor(limit: number = DEFAULT_HISTORY_LIMIT) {
    this.limit = Math.max(1, Math.floor(limit));
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get undoLabel(): string | null {
    return this.undoStack.length > 0 ? this.undoStack[this.undoStack.length - 1].label : null;
  }

  get redoLabel(): string | null {
    return this.redoStack.length > 0 ? this.redoStack[this.redoStack.length - 1].label : null;
  }

  /** 当前历史状态快照。 */
  snapshot(): HistorySnapshot {
    return {
      canUndo: this.canUndo,
      canRedo: this.canRedo,
      undoLabel: this.undoLabel,
      redoLabel: this.redoLabel,
      undoDepth: this.undoStack.length,
      redoDepth: this.redoStack.length,
    };
  }

  /**
   * 执行命令并登记到历史。
   *
   * 执行成功后会尝试与栈顶命令合并：合并成功时历史深度不增加，
   * 但栈顶命令的「修改后状态」会被更新为本次结果，
   * 因此一次撤销即可回到本次连续操作开始之前的状态。
   */
  execute(command: Command, context: CommandContext): CommandResult {
    const result = command.execute(context);
    if (!result.ok) {
      return result;
    }

    const top = this.undoStack.length > 0 ? this.undoStack[this.undoStack.length - 1] : null;
    if (top && top.mergeWith && top.mergeWith(command)) {
      // 已合并：新操作同样使重做栈失效。
      this.redoStack.length = 0;
      return result;
    }

    this.undoStack.push(command);
    if (this.undoStack.length > this.limit) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
    return result;
  }

  /** 撤销最近一次操作。 */
  undo(context: CommandContext): CommandResult {
    if (this.undoStack.length === 0) {
      return commandFail(['没有可撤销的操作']);
    }
    const command = this.undoStack.pop()!;
    const result = command.undo(context);
    if (!result.ok) {
      // 撤销失败：把命令放回栈顶，避免历史与文档出现不一致。
      this.undoStack.push(command);
      return result;
    }
    this.redoStack.push(command);
    return result;
  }

  /** 重做最近一次被撤销的操作。 */
  redo(context: CommandContext): CommandResult {
    if (this.redoStack.length === 0) {
      return commandFail(['没有可重做的操作']);
    }
    const command = this.redoStack.pop()!;
    const result = command.execute(context);
    if (!result.ok) {
      this.redoStack.push(command);
      return result;
    }
    this.undoStack.push(command);
    if (this.undoStack.length > this.limit) {
      this.undoStack.shift();
    }
    return result;
  }

  /** 清空两侧历史。 */
  clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }
}
