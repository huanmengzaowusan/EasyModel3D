/**
 * 几何内核实测（阶段 8）。
 *
 * 这些用例直接驱动 OpenCascade 几何内核，
 * 用已知解析解的基准模型校验体积、表面积与布尔运算结果，
 * 确保「精确 B-rep」名副其实，而不是三角网格近似。
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { GeometryKernelAdapter } from '../../src/engines/kernel';
import { OcctKernel } from '../../src/engines/kernel/occt/occtAdapter';
import { createNodeKernelBinarySource } from '../../src/engines/kernel/occt/bootstrap.node';
import { loadOcctModule } from '../../src/engines/kernel/occt/occtLoader';
import type { GeometryKernel, KernelShape } from '../../src/engines/kernel/types';

let kernel: GeometryKernel;

/** 断言体积与期望值一致（允许浮点误差）。 */
function expectVolume(shape: KernelShape, expected: number): void {
  const measured = kernel.measure(shape);
  expect(measured.ok).toBe(true);
  if (!measured.ok) {
    return;
  }
  expect(measured.value.volume).toBeCloseTo(expected, 6);
}

beforeAll(async () => {
  const module = await loadOcctModule(createNodeKernelBinarySource());
  const instance = new OcctKernel(module);
  const adapter = new GeometryKernelAdapter(async () => instance);
  const ready = await adapter.ensureReady();
  expect(ready.ok).toBe(true);
  kernel = instance;
}, 120_000);

describe('几何内核：基础实体', () => {
  it('长方体体积与表面积精确', () => {
    const shape = kernel.createPrimitive({ type: 'box', width: 100, height: 50, depth: 30 });
    expect(shape.ok).toBe(true);
    if (!shape.ok) {
      return;
    }
    const measured = kernel.measure(shape.value);
    expect(measured.ok).toBe(true);
    if (!measured.ok) {
      return;
    }
    expect(measured.value.volume).toBeCloseTo(150_000, 6);
    expect(measured.value.surfaceArea).toBeCloseTo(19_000, 6);
    expect(measured.value.centerOfMass[0]).toBeCloseTo(0, 6);
    expect(measured.value.centerOfMass[1]).toBeCloseTo(0, 6);
    expect(measured.value.centerOfMass[2]).toBeCloseTo(0, 6);
  });

  it('球体体积精确', () => {
    const shape = kernel.createPrimitive({ type: 'sphere', radius: 30 });
    expect(shape.ok).toBe(true);
    if (!shape.ok) {
      return;
    }
    expectVolume(shape.value, (4 / 3) * Math.PI * 30 ** 3);
  });

  it('圆柱体体积精确', () => {
    const shape = kernel.createPrimitive({ type: 'cylinder', radius: 25, height: 60 });
    expect(shape.ok).toBe(true);
    if (!shape.ok) {
      return;
    }
    expectVolume(shape.value, Math.PI * 25 ** 2 * 60);
  });

  it('圆锥体体积精确', () => {
    const shape = kernel.createPrimitive({ type: 'cone', radius: 25, height: 60 });
    expect(shape.ok).toBe(true);
    if (!shape.ok) {
      return;
    }
    expectVolume(shape.value, (Math.PI * 25 ** 2 * 60) / 3);
  });

  it('非法参数被拒绝', () => {
    const shape = kernel.createPrimitive({ type: 'box', width: 0, height: 10, depth: 10 });
    expect(shape.ok).toBe(false);
    if (shape.ok) {
      return;
    }
    expect(shape.error.code).toBe('INVALID_INPUT');
  });
});

describe('几何内核：布尔运算', () => {
  const makeBox = (x: number, y: number, z: number): KernelShape => {
    const shape = kernel.createPrimitive({ type: 'box', width: 100, height: 100, depth: 100 });
    if (!shape.ok) {
      throw new Error('创建基准立方体失败');
    }
    const moved = kernel.transform(shape.value, {
      position: [x, y, z],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    });
    if (!moved.ok) {
      throw new Error('平移基准立方体失败');
    }
    return moved.value;
  };

  it('并集体积等于两者之和减去交集', () => {
    const a = makeBox(0, 0, 0);
    const b = makeBox(50, 50, 50);
    const union = kernel.booleanOperation('union', a, b);
    expect(union.ok).toBe(true);
    if (!union.ok) {
      return;
    }
    expectVolume(union.value, 1_000_000 + 1_000_000 - 125_000);
  });

  it('差集体积正确', () => {
    const a = makeBox(0, 0, 0);
    const b = makeBox(50, 50, 50);
    const difference = kernel.booleanOperation('difference', a, b);
    expect(difference.ok).toBe(true);
    if (!difference.ok) {
      return;
    }
    expectVolume(difference.value, 1_000_000 - 125_000);
  });

  it('交集体积正确', () => {
    const a = makeBox(0, 0, 0);
    const b = makeBox(50, 50, 50);
    const intersection = kernel.booleanOperation('intersection', a, b);
    expect(intersection.ok).toBe(true);
    if (!intersection.ok) {
      return;
    }
    expectVolume(intersection.value, 125_000);
  });

  it('不相交的实体做交集会返回明确错误', () => {
    const a = makeBox(0, 0, 0);
    const b = makeBox(500, 500, 500);
    const intersection = kernel.booleanOperation('intersection', a, b);
    expect(intersection.ok).toBe(false);
    if (intersection.ok) {
      return;
    }
    expect(intersection.error.code).toBe('OPERATION_FAILED');
  });
});

describe('几何内核：拉伸与旋转', () => {
  const rectangle = {
    kind: 'loop' as const,
    points: [
      [0, 0, 0],
      [100, 0, 0],
      [100, 50, 0],
      [0, 50, 0],
    ] as [number, number, number][],
  };

  it('拉伸矩形得到精确体积', () => {
    const shape = kernel.extrude(rectangle, 30, [0, 0, 1]);
    expect(shape.ok).toBe(true);
    if (!shape.ok) {
      return;
    }
    expectVolume(shape.value, 100 * 50 * 30);
  });

  it('带内轮廓的拉伸得到带孔实体', () => {
    const shape = kernel.extrude(
      {
        ...rectangle,
        holes: [
          [
            [25, 10, 0],
            [75, 10, 0],
            [75, 40, 0],
            [25, 40, 0],
          ],
        ],
      },
      30,
      [0, 0, 1],
    );
    expect(shape.ok).toBe(true);
    if (!shape.ok) {
      return;
    }
    expectVolume(shape.value, 100 * 50 * 30 - 50 * 30 * 30);
  });

  it('圆形轮廓拉伸得到圆柱', () => {
    const shape = kernel.extrude(
      { kind: 'circle', center: [0, 0, 0], axis: 'z', radius: 25 },
      60,
      [0, 0, 1],
    );
    expect(shape.ok).toBe(true);
    if (!shape.ok) {
      return;
    }
    expectVolume(shape.value, Math.PI * 25 ** 2 * 60);
  });

  it('旋转矩形得到精确体积', () => {
    const shape = kernel.revolve(
      {
        kind: 'loop',
        points: [
          [30, 0, 0],
          [50, 0, 0],
          [50, 0, 20],
          [30, 0, 20],
        ],
      },
      { point: [0, 0, 0], direction: [0, 0, 1] },
      360,
    );
    expect(shape.ok).toBe(true);
    if (!shape.ok) {
      return;
    }
    expectVolume(shape.value, Math.PI * (50 ** 2 - 30 ** 2) * 20);
  });

  it('非法拉伸距离被拒绝', () => {
    const shape = kernel.extrude(rectangle, 0, [0, 0, 1]);
    expect(shape.ok).toBe(false);
    if (shape.ok) {
      return;
    }
    expect(shape.error.code).toBe('INVALID_INPUT');
  });
});

describe('几何内核：变换', () => {
  it('非均匀缩放后的体积按比例变化', () => {
    const shape = kernel.createPrimitive({ type: 'box', width: 100, height: 50, depth: 30 });
    expect(shape.ok).toBe(true);
    if (!shape.ok) {
      return;
    }
    const scaled = kernel.transform(shape.value, {
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [2, 1, 1],
    });
    expect(scaled.ok).toBe(true);
    if (!scaled.ok) {
      return;
    }
    expectVolume(scaled.value, 150_000 * 2);
  });

  it('平移不改变体积但改变重心', () => {
    const shape = kernel.createPrimitive({ type: 'box', width: 100, height: 50, depth: 30 });
    expect(shape.ok).toBe(true);
    if (!shape.ok) {
      return;
    }
    const moved = kernel.transform(shape.value, {
      position: [10, 20, 30],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    });
    expect(moved.ok).toBe(true);
    if (!moved.ok) {
      return;
    }
    const measured = kernel.measure(moved.value);
    expect(measured.ok).toBe(true);
    if (!measured.ok) {
      return;
    }
    expect(measured.value.volume).toBeCloseTo(150_000, 6);
    expect(measured.value.centerOfMass[0]).toBeCloseTo(10, 6);
    expect(measured.value.centerOfMass[1]).toBeCloseTo(20, 6);
    expect(measured.value.centerOfMass[2]).toBeCloseTo(30, 6);
  });
});

describe('几何内核：显示网格', () => {
  it('生成有限且非空的三角网格', () => {
    const shape = kernel.createPrimitive({ type: 'box', width: 100, height: 50, depth: 30 });
    expect(shape.ok).toBe(true);
    if (!shape.ok) {
      return;
    }
    const mesh = kernel.tessellate(shape.value, 0.001);
    expect(mesh.ok).toBe(true);
    if (!mesh.ok) {
      return;
    }
    expect(mesh.value.triangleCount).toBeGreaterThan(0);
    expect(mesh.value.vertexCount).toBeGreaterThan(0);
    expect(mesh.value.positions.length).toBe(mesh.value.vertexCount * 3);
    expect(mesh.value.indices.length).toBe(mesh.value.triangleCount * 3);
    for (const value of mesh.value.positions) {
      expect(Number.isFinite(value)).toBe(true);
    }
    for (const value of mesh.value.normals) {
      expect(Number.isFinite(value)).toBe(true);
    }
  });
});

describe('几何内核：STEP 交换', () => {
  it('导出后重新导入，体积保持一致', () => {
    const shape = kernel.createPrimitive({ type: 'box', width: 100, height: 50, depth: 30 });
    expect(shape.ok).toBe(true);
    if (!shape.ok) {
      return;
    }
    const exported = kernel.exportStep(shape.value);
    expect(exported.ok).toBe(true);
    if (!exported.ok) {
      return;
    }
    expect(exported.value.startsWith('ISO-10303-21')).toBe(true);

    const imported = kernel.importStep(exported.value);
    expect(imported.ok).toBe(true);
    if (!imported.ok) {
      return;
    }
    expect(imported.value.length).toBeGreaterThan(0);
    expectVolume(imported.value[0], 150_000);
  });

  it('导入空内容返回明确错误', () => {
    const imported = kernel.importStep('');
    expect(imported.ok).toBe(false);
    if (imported.ok) {
      return;
    }
    expect(imported.error.code).toBe('INVALID_INPUT');
  });
});

describe('几何内核：错误可识别', () => {
  it('内核未就绪时返回 NOT_READY', async () => {
    const adapter = new GeometryKernelAdapter(async () => {
      throw new Error('故意失败');
    });
    const result = adapter.createPrimitive({ type: 'box', width: 1, height: 1, depth: 1 });
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.error.code).toBe('NOT_READY');
  });

  it('加载失败后状态为 failed 且不会重复加载', async () => {
    let attempts = 0;
    const adapter = new GeometryKernelAdapter(async () => {
      attempts += 1;
      throw new Error('测试用失败');
    });
    const first = await adapter.ensureReady();
    expect(first.ok).toBe(false);
    expect(adapter.getStatus()).toBe('failed');
    const second = await adapter.ensureReady();
    expect(second.ok).toBe(false);
    expect(attempts).toBe(1);
    expect(adapter.getError()?.message).toContain('测试用失败');
  });
});
