/**
 * 显隐切换命令（可撤销）。
 *
 * 模型树上的显隐开关会修改工程文档，因此同样进入历史系统，
 * 保证「隐藏 → 显示」这类操作可以完整回退。
 */

import {
  commandFail,
  commandOk,
  type Command,
  type CommandContext,
  type CommandResult,
} from '../command';
import type { ModelObject } from '../../types/document';

export class SetVisibilityCommand implements Command {
  readonly id = 'object.setVisibility';

  readonly label = '切换显示状态';

  readonly mergeGroup = null;

  private readonly objectId: string;

  private readonly before: boolean;

  private readonly after: boolean;

  constructor(objectId: string, before: boolean, after: boolean) {
    this.objectId = objectId;
    this.before = before;
    this.after = after;
  }

  /** 被修改对象的 ID。 */
  get targetId(): string {
    return this.objectId;
  }

  execute(context: CommandContext): CommandResult {
    const objects = context.getObjects();
    if (!objects.some((item) => item.id === this.objectId)) {
      return commandFail([`对象不存在：${this.objectId}`]);
    }
    context.setObjects(
      objects.map((item) =>
        item.id === this.objectId ? ({ ...item, visible: this.after } as ModelObject) : item,
      ),
    );
    context.markDirty();
    return commandOk();
  }

  undo(context: CommandContext): CommandResult {
    const objects = context.getObjects();
    if (!objects.some((item) => item.id === this.objectId)) {
      return commandFail([`对象不存在，无法撤销显隐切换：${this.objectId}`]);
    }
    context.setObjects(
      objects.map((item) =>
        item.id === this.objectId ? ({ ...item, visible: this.before } as ModelObject) : item,
      ),
    );
    context.markDirty();
    return commandOk();
  }
}
