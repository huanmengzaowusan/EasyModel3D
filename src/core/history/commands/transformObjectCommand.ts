/**
 * 变换对象命令（可撤销）。
 *
 * 记录变换前后的位姿，实现「移动、旋转、缩放」三类编辑的回退。
 * `mergeGroup` 用于连续拖拽合并：一次鼠标按下到释放之间的连续回写
 * 只会产生一条历史记录，撤销一次即可回到拖拽开始之前。
 */

import {
  commandFail,
  commandOk,
  type Command,
  type CommandContext,
  type CommandResult,
} from '../command';
import type { ModelObject, Transform3D, Vec3 } from '../../types/document';

/** 深拷贝位姿，避免命令保存的快照被后续修改污染。 */
function cloneTransform(transform: Transform3D): Transform3D {
  return {
    position: [...transform.position] as Vec3,
    rotation: [...transform.rotation] as Vec3,
    scale: [...transform.scale] as Vec3,
  };
}

export class TransformObjectCommand implements Command {
  readonly id = 'object.transform';

  readonly label = '修改变换';

  readonly mergeGroup: string | null;

  private readonly objectId: string;

  private readonly before: Transform3D;

  private after: Transform3D;

  constructor(
    objectId: string,
    before: Transform3D,
    after: Transform3D,
    mergeGroup: string | null = null,
  ) {
    this.objectId = objectId;
    this.before = cloneTransform(before);
    this.after = cloneTransform(after);
    this.mergeGroup = mergeGroup;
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
    const after = cloneTransform(this.after);
    context.setObjects(
      objects.map((item) =>
        item.id === this.objectId ? ({ ...item, transform: after } as ModelObject) : item,
      ),
    );
    context.markDirty();
    return commandOk();
  }

  undo(context: CommandContext): CommandResult {
    const objects = context.getObjects();
    if (!objects.some((item) => item.id === this.objectId)) {
      return commandFail([`对象不存在，无法撤销变换：${this.objectId}`]);
    }
    const before = cloneTransform(this.before);
    context.setObjects(
      objects.map((item) =>
        item.id === this.objectId ? ({ ...item, transform: before } as ModelObject) : item,
      ),
    );
    context.markDirty();
    return commandOk();
  }

  /**
   * 合并同一次拖拽中的后续回写。
   *
   * 只在分组标识相同且非空时合并，属性面板的每次提交因此保持为独立步骤。
   */
  mergeWith(next: Command): boolean {
    if (!(next instanceof TransformObjectCommand)) {
      return false;
    }
    if (!this.mergeGroup || this.mergeGroup !== next.mergeGroup) {
      return false;
    }
    this.after = cloneTransform(next.after);
    return true;
  }
}
