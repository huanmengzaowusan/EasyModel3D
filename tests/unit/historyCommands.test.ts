import { describe, expect, it } from 'vitest';
import {
  CreateObjectCommand,
  DeleteObjectCommand,
  RenameObjectCommand,
  SetVisibilityCommand,
  TransformObjectCommand,
  UpdateParametersCommand,
} from '../../src/core/history/commands';
import type { CommandContext } from '../../src/core/history/command';
import type { ModelObject, Transform3D } from '../../src/core/types/document';

interface TestContext {
  context: CommandContext;
  objects: () => ModelObject[];
  selected: () => string | null;
}

function createContext(initial: ModelObject[] = []): TestContext {
  let objects = initial;
  let selected: string | null = null;
  return {
    context: {
      getObjects: () => objects,
      setObjects: (next) => {
        objects = next;
      },
      getSelectedObjectId: () => selected,
      setSelectedObjectId: (id) => {
        selected = id;
      },
      markDirty: () => undefined,
    },
    objects: () => objects,
    selected: () => selected,
  };
}

function createBox(id = 'body-1', name = '长方体 1'): ModelObject {
  return {
    id,
    name,
    kind: 'primitive',
    primitiveType: 'box',
    parameters: { width: 100, height: 50, depth: 30 },
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

function transform(position: [number, number, number]): Transform3D {
  return { position, rotation: [0, 0, 0], scale: [1, 1, 1] };
}

describe('创建对象命令', () => {
  it('执行后对象写入文档并被选中', () => {
    const { context, objects, selected } = createContext();
    const command = new CreateObjectCommand(createBox());

    const result = command.execute(context);

    expect(result.ok).toBe(true);
    expect(objects()).toHaveLength(1);
    expect(selected()).toBe('body-1');
  });

  it('撤销后对象被移除并恢复此前的选中状态', () => {
    const { context, objects, selected } = createContext();
    const command = new CreateObjectCommand(createBox());
    command.execute(context);
    selected();

    const result = command.undo(context);

    expect(result.ok).toBe(true);
    expect(objects()).toHaveLength(0);
    expect(selected()).toBeNull();
  });

  it('重做后对象回到原来的插入位置', () => {
    const { context, objects } = createContext([createBox('body-0', '既有对象')]);
    const command = new CreateObjectCommand(createBox('body-1'));
    command.execute(context);
    command.undo(context);

    command.execute(context);

    expect(objects().map((item) => item.id)).toEqual(['body-0', 'body-1']);
  });

  it('对象 ID 重复时执行失败且不写入文档', () => {
    const { context, objects } = createContext([createBox()]);
    const command = new CreateObjectCommand(createBox());

    const result = command.execute(context);

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('重复');
    expect(objects()).toHaveLength(1);
  });
});

describe('删除对象命令', () => {
  it('执行后对象从文档中移除', () => {
    const box = createBox();
    const { context, objects } = createContext([box]);
    const command = new DeleteObjectCommand(box, 0);

    const result = command.execute(context);

    expect(result.ok).toBe(true);
    expect(objects()).toHaveLength(0);
  });

  it('撤销后对象按原位置插回并恢复选中状态', () => {
    const first = createBox('body-1', '甲');
    const second = createBox('body-2', '乙');
    const { context, objects, selected } = createContext([first, second]);
    const command = new DeleteObjectCommand(first, 0);
    context.setSelectedObjectId('body-1');
    command.execute(context);
    // 删除选中对象后选择被清理。
    expect(selected()).toBeNull();

    const result = command.undo(context);

    expect(result.ok).toBe(true);
    expect(objects().map((item) => item.id)).toEqual(['body-1', 'body-2']);
    expect(selected()).toBe('body-1');
  });

  it('重做后对象再次被删除', () => {
    const box = createBox();
    const { context, objects } = createContext([box]);
    const command = new DeleteObjectCommand(box, 0);
    command.execute(context);
    command.undo(context);

    command.execute(context);

    expect(objects()).toHaveLength(0);
  });
});

describe('变换对象命令', () => {
  it('执行、撤销与重做分别写入新位姿、恢复旧位姿与再次写入', () => {
    const box = createBox();
    const { context, objects } = createContext([box]);
    const command = new TransformObjectCommand(
      'body-1',
      transform([0, 0, 0]),
      transform([10, 20, 30]),
    );

    command.execute(context);
    expect(objects()[0].transform.position).toEqual([10, 20, 30]);

    command.undo(context);
    expect(objects()[0].transform.position).toEqual([0, 0, 0]);

    command.execute(context);
    expect(objects()[0].transform.position).toEqual([10, 20, 30]);
  });

  it('同组命令会合并，合并后撤销回到最初位姿', () => {
    const box = createBox();
    const { context, objects } = createContext([box]);
    const first = new TransformObjectCommand(
      'body-1',
      transform([0, 0, 0]),
      transform([5, 0, 0]),
      'drag-1',
    );
    const second = new TransformObjectCommand(
      'body-1',
      transform([5, 0, 0]),
      transform([12, 0, 0]),
      'drag-1',
    );
    first.execute(context);
    second.execute(context);

    expect(first.mergeWith(second)).toBe(true);
    first.undo(context);

    expect(objects()[0].transform.position).toEqual([0, 0, 0]);
  });

  it('不同分组的命令不会合并', () => {
    const box = createBox();
    createContext([box]);
    const first = new TransformObjectCommand(
      'body-1',
      transform([0, 0, 0]),
      transform([5, 0, 0]),
      'drag-1',
    );
    const second = new TransformObjectCommand(
      'body-1',
      transform([5, 0, 0]),
      transform([12, 0, 0]),
      'drag-2',
    );

    expect(first.mergeWith(second)).toBe(false);
  });

  it('没有分组的命令不会合并', () => {
    const box = createBox();
    createContext([box]);
    const first = new TransformObjectCommand('body-1', transform([0, 0, 0]), transform([5, 0, 0]));
    const second = new TransformObjectCommand(
      'body-1',
      transform([5, 0, 0]),
      transform([12, 0, 0]),
    );

    expect(first.mergeWith(second)).toBe(false);
  });
});

describe('参数更新命令', () => {
  it('执行、撤销与重做分别写入新参数、恢复旧参数与再次写入', () => {
    const box = createBox();
    const { context, objects } = createContext([box]);
    const command = new UpdateParametersCommand(
      'body-1',
      { width: 100, height: 50, depth: 30 },
      { width: 120, height: 50, depth: 30 },
    );

    command.execute(context);
    expect(objects()[0].parameters).toEqual({ width: 120, height: 50, depth: 30 });

    command.undo(context);
    expect(objects()[0].parameters).toEqual({ width: 100, height: 50, depth: 30 });

    command.execute(context);
    expect(objects()[0].parameters).toEqual({ width: 120, height: 50, depth: 30 });
  });

  it('对象不存在时给出明确错误', () => {
    const { context } = createContext();
    const command = new UpdateParametersCommand(
      'body-missing',
      { width: 100, height: 50, depth: 30 },
      { width: 120, height: 50, depth: 30 },
    );

    const result = command.execute(context);

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('对象不存在');
  });
});

describe('重命名与显隐命令', () => {
  it('重命名可以撤销并重做', () => {
    const box = createBox();
    const { context, objects } = createContext([box]);
    const command = new RenameObjectCommand('body-1', '长方体 1', '底板');

    command.execute(context);
    expect(objects()[0].name).toBe('底板');

    command.undo(context);
    expect(objects()[0].name).toBe('长方体 1');

    command.execute(context);
    expect(objects()[0].name).toBe('底板');
  });

  it('显隐切换可以撤销并重做', () => {
    const box = createBox();
    const { context, objects } = createContext([box]);
    const command = new SetVisibilityCommand('body-1', true, false);

    command.execute(context);
    expect(objects()[0].visible).toBe(false);

    command.undo(context);
    expect(objects()[0].visible).toBe(true);

    command.execute(context);
    expect(objects()[0].visible).toBe(false);
  });
});
