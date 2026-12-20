/**
 * 创建对象命令（可撤销）。
 *
 * 执行时把对象写入文档并选中新对象；
 * 撤销时移除该对象并恢复此前的选中状态。
 */

import {
  commandFail,
  commandOk,
  type Command,
  type CommandContext,
  type CommandResult,
} from '../command';
import type { ModelObject } from '../../types/document';

export class CreateObjectCommand implements Command {
  readonly id = 'object.create';

  readonly label: string;

  readonly mergeGroup = null;

  private readonly object: ModelObject;

  /** 首次执行时记录的实际插入位置，重做时复用，保证顺序稳定。 */
  private insertIndex: number | null = null;

  /** 执行前被选中的对象，撤销时恢复。 */
  private previousSelectionId: string | null = null;

  constructor(object: ModelObject) {
    this.object = object;
    this.label = `创建 ${object.name}`;
  }

  /** 被创建对象的 ID。 */
  get targetId(): string {
    return this.object.id;
  }

  execute(context: CommandContext): CommandResult {
    const objects = context.getObjects();
    if (objects.some((item) => item.id === this.object.id)) {
      return commandFail([`对象 ID 重复：${this.object.id}`]);
    }
    this.previousSelectionId = context.getSelectedObjectId();
    const next = [...objects];
    const insertAt = this.insertIndex ?? next.length;
    this.insertIndex = insertAt;
    next.splice(insertAt, 0, this.object);
    context.setObjects(next);
    context.setSelectedObjectId(this.object.id);
    context.markDirty();
    return commandOk();
  }

  undo(context: CommandContext): CommandResult {
    const objects = context.getObjects();
    const index = objects.findIndex((item) => item.id === this.object.id);
    if (index < 0) {
      return commandFail([`对象不存在，无法撤销创建：${this.object.id}`]);
    }
    const next = [...objects];
    next.splice(index, 1);
    context.setObjects(next);
    context.setSelectedObjectId(this.previousSelectionId);
    context.markDirty();
    return commandOk();
  }
}
