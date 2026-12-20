/**
 * 重命名命令（可撤销）。
 *
 * 重命名同样会修改工程文档，因此纳入历史系统，
 * 避免出现「名称改了却无法回退」的历史空洞。
 */

import {
  commandFail,
  commandOk,
  type Command,
  type CommandContext,
  type CommandResult,
} from '../command';
import type { ModelObject } from '../../types/document';

export class RenameObjectCommand implements Command {
  readonly id = 'object.rename';

  readonly label = '重命名对象';

  readonly mergeGroup = null;

  private readonly objectId: string;

  private readonly before: string;

  private readonly after: string;

  constructor(objectId: string, before: string, after: string) {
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
        item.id === this.objectId ? ({ ...item, name: this.after } as ModelObject) : item,
      ),
    );
    context.markDirty();
    return commandOk();
  }

  undo(context: CommandContext): CommandResult {
    const objects = context.getObjects();
    if (!objects.some((item) => item.id === this.objectId)) {
      return commandFail([`对象不存在，无法撤销重命名：${this.objectId}`]);
    }
    context.setObjects(
      objects.map((item) =>
        item.id === this.objectId ? ({ ...item, name: this.before } as ModelObject) : item,
      ),
    );
    context.markDirty();
    return commandOk();
  }
}
