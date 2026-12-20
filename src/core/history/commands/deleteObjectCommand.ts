/**
 * 删除对象命令（可撤销）。
 *
 * 记录被删除对象及其原始位置，撤销时按原位置插回，
 * 因此删除后新增的对象不会改变被删除对象的相对顺序。
 */

import {
  commandFail,
  commandOk,
  type Command,
  type CommandContext,
  type CommandResult,
} from '../command';
import type { ModelObject } from '../../types/document';

export class DeleteObjectCommand implements Command {
  readonly id = 'object.delete';

  readonly label: string;

  readonly mergeGroup = null;

  private readonly object: ModelObject;

  private readonly originalIndex: number;

  /** 删除前的选中状态，撤销时恢复。 */
  private previousSelectionId: string | null = null;

  constructor(object: ModelObject, originalIndex: number) {
    this.object = object;
    this.originalIndex = originalIndex;
    this.label = `删除 ${object.name}`;
  }

  /** 被删除对象的 ID。 */
  get targetId(): string {
    return this.object.id;
  }

  execute(context: CommandContext): CommandResult {
    const objects = context.getObjects();
    const index = objects.findIndex((item) => item.id === this.object.id);
    if (index < 0) {
      return commandFail([`对象不存在：${this.object.id}`]);
    }
    this.previousSelectionId = context.getSelectedObjectId();
    const next = [...objects];
    next.splice(index, 1);
    context.setObjects(next);
    if (this.previousSelectionId === this.object.id) {
      context.setSelectedObjectId(null);
    }
    context.markDirty();
    return commandOk();
  }

  undo(context: CommandContext): CommandResult {
    const objects = context.getObjects();
    if (objects.some((item) => item.id === this.object.id)) {
      return commandFail([`对象已存在，无法撤销删除：${this.object.id}`]);
    }
    const next = [...objects];
    next.splice(Math.min(this.originalIndex, next.length), 0, this.object);
    context.setObjects(next);
    context.setSelectedObjectId(this.previousSelectionId);
    context.markDirty();
    return commandOk();
  }
}
