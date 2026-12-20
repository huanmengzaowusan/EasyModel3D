/**
 * 材料分配命令（可撤销）。
 *
 * 材料分配会改变质量等工程计算结果，因此与参数修改一样进入历史系统，
 * 保证「分配材料 → 撤销」可以完整回退。
 */

import {
  commandFail,
  commandOk,
  type Command,
  type CommandContext,
  type CommandResult,
} from '../command';
import type { ModelObject } from '../../types/document';

export class SetMaterialCommand implements Command {
  readonly id = 'object.setMaterial';

  readonly label = '分配材料';

  readonly mergeGroup = null;

  private readonly objectId: string;

  private readonly before: string | null;

  private readonly after: string | null;

  constructor(objectId: string, before: string | null, after: string | null) {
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
        item.id === this.objectId ? ({ ...item, materialId: this.after } as ModelObject) : item,
      ),
    );
    context.markDirty();
    return commandOk();
  }

  undo(context: CommandContext): CommandResult {
    const objects = context.getObjects();
    if (!objects.some((item) => item.id === this.objectId)) {
      return commandFail([`对象不存在，无法撤销材料分配：${this.objectId}`]);
    }
    context.setObjects(
      objects.map((item) =>
        item.id === this.objectId ? ({ ...item, materialId: this.before } as ModelObject) : item,
      ),
    );
    context.markDirty();
    return commandOk();
  }
}
