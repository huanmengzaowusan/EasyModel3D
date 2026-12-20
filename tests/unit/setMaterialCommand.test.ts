import { describe, expect, it } from 'vitest';
import { SetMaterialCommand } from '../../src/core/history/commands';
import type { CommandContext } from '../../src/core/history/command';
import type { ModelObject } from '../../src/core/types/document';

function createContext(initial: ModelObject[] = []): {
  context: CommandContext;
  objects: () => ModelObject[];
} {
  let objects = initial;
  return {
    context: {
      getObjects: () => objects,
      setObjects: (next) => {
        objects = next;
      },
      getSelectedObjectId: () => null,
      setSelectedObjectId: () => undefined,
      markDirty: () => undefined,
    },
    objects: () => objects,
  };
}

function createBox(materialId: string | null = null): ModelObject {
  return {
    id: 'body-1',
    name: '长方体 1',
    kind: 'primitive',
    primitiveType: 'box',
    parameters: { width: 100, height: 50, depth: 30 },
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId,
    visible: true,
  };
}

describe('材料分配命令', () => {
  it('执行后对象写入新的材料 ID', () => {
    const { context, objects } = createContext([createBox()]);
    const command = new SetMaterialCommand('body-1', null, 'steel-q235');

    const result = command.execute(context);

    expect(result.ok).toBe(true);
    expect(objects()[0].materialId).toBe('steel-q235');
  });

  it('撤销后恢复原材料，重做后再次写入', () => {
    const { context, objects } = createContext([createBox('steel-q235')]);
    const command = new SetMaterialCommand('body-1', 'steel-q235', 'al-6061t6');

    command.execute(context);
    expect(objects()[0].materialId).toBe('al-6061t6');

    command.undo(context);
    expect(objects()[0].materialId).toBe('steel-q235');

    command.execute(context);
    expect(objects()[0].materialId).toBe('al-6061t6');
  });

  it('清除材料时可以撤销', () => {
    const { context, objects } = createContext([createBox('steel-q235')]);
    const command = new SetMaterialCommand('body-1', 'steel-q235', null);

    command.execute(context);
    expect(objects()[0].materialId).toBeNull();

    command.undo(context);
    expect(objects()[0].materialId).toBe('steel-q235');
  });

  it('对象不存在时给出明确错误', () => {
    const { context } = createContext();
    const command = new SetMaterialCommand('body-missing', null, 'steel-q235');

    const result = command.execute(context);

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('对象不存在');
  });
});
