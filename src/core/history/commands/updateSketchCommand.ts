/**
 * 草图更新命令（可撤销）。
 *
 * 草图的数据整体替换：编辑、增删几何与约束都走这一条命令，
 * 因此「绘制 → 撤销」可以完整回退到编辑之前的状态。
 */

import {
  commandFail,
  commandOk,
  type Command,
  type CommandContext,
  type CommandResult,
} from '../command';
import type { ModelObject } from '../../types/document';
import type { SketchData } from '../../sketch/types';

export class UpdateSketchCommand implements Command {
  readonly id = 'sketch.update';

  readonly label: string;

  readonly mergeGroup = null;

  private readonly objectId: string;

  private readonly before: SketchData | null;

  private readonly after: SketchData;

  constructor(objectId: string, before: SketchData | null, after: SketchData) {
    this.objectId = objectId;
    this.before = before ? cloneSketchData(before) : null;
    this.after = cloneSketchData(after);
    this.label = '修改草图';
  }

  /** 被修改对象的 ID。 */
  get targetId(): string {
    return this.objectId;
  }

  execute(context: CommandContext): CommandResult {
    const objects = context.getObjects();
    const target = objects.find((item) => item.id === this.objectId);
    if (!target || target.kind !== 'sketch') {
      return commandFail([`草图不存在：${this.objectId}`]);
    }
    const after = cloneSketchData(this.after);
    context.setObjects(
      objects.map((item) =>
        item.id === this.objectId ? ({ ...item, sketch: after } as ModelObject) : item,
      ),
    );
    context.markDirty();
    return commandOk();
  }

  undo(context: CommandContext): CommandResult {
    const objects = context.getObjects();
    const target = objects.find((item) => item.id === this.objectId);
    if (!target || target.kind !== 'sketch') {
      return commandFail([`草图不存在，无法撤销修改：${this.objectId}`]);
    }
    if (!this.before) {
      return commandFail(['草图缺少修改前的数据，无法撤销']);
    }
    const before = cloneSketchData(this.before);
    context.setObjects(
      objects.map((item) =>
        item.id === this.objectId ? ({ ...item, sketch: before } as ModelObject) : item,
      ),
    );
    context.markDirty();
    return commandOk();
  }
}

/** 深拷贝草图数据。 */
function cloneSketchData(sketch: SketchData): SketchData {
  return {
    plane: sketch.plane,
    entities: sketch.entities.map((entity) => {
      switch (entity.kind) {
        case 'line':
          return { ...entity, start: { ...entity.start }, end: { ...entity.end } };
        case 'circle':
          return { ...entity, center: { ...entity.center } };
        default:
          return { ...entity, corner: { ...entity.corner } };
      }
    }),
    constraints: sketch.constraints.map((constraint) => ({
      ...constraint,
      entities: [...constraint.entities],
      points: constraint.points ? [...constraint.points] : undefined,
    })),
  };
}
