/**
 * 参数更新命令（可撤销）。
 *
 * 与变换命令类似，记录参数修改前后的快照。
 * 属性面板中的每次提交都是一次独立操作，不做合并：
 * 用户连续修改同一个尺寸时，撤销一次只回退最后一次修改。
 */

import {
  commandFail,
  commandOk,
  type Command,
  type CommandContext,
  type CommandResult,
} from '../command';
import type { ModelObject } from '../../types/document';

/** 模型对象的参数集合（基础几何体参数与通用对象参数的联合）。 */
export type ObjectParameters = ModelObject['parameters'];

export class UpdateParametersCommand implements Command {
  readonly id = 'object.updateParameters';

  readonly label = '修改尺寸参数';

  readonly mergeGroup = null;

  private readonly objectId: string;

  private readonly before: ObjectParameters;

  private readonly after: ObjectParameters;

  constructor(objectId: string, before: ObjectParameters, after: ObjectParameters) {
    this.objectId = objectId;
    this.before = { ...before };
    this.after = { ...after };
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
    const after = { ...this.after };
    context.setObjects(
      objects.map((item) =>
        item.id === this.objectId ? ({ ...item, parameters: after } as ModelObject) : item,
      ),
    );
    context.markDirty();
    return commandOk();
  }

  undo(context: CommandContext): CommandResult {
    const objects = context.getObjects();
    if (!objects.some((item) => item.id === this.objectId)) {
      return commandFail([`对象不存在，无法撤销参数修改：${this.objectId}`]);
    }
    const before = { ...this.before };
    context.setObjects(
      objects.map((item) =>
        item.id === this.objectId ? ({ ...item, parameters: before } as ModelObject) : item,
      ),
    );
    context.markDirty();
    return commandOk();
  }
}
