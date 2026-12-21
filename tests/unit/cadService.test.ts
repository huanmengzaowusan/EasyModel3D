import { beforeEach, describe, expect, it } from 'vitest';
import { computeObjectSignature } from '../../src/core/cad/signature';
import type { SketchData } from '../../src/core/sketch/types';
import type { SolidModelObject } from '../../src/core/types/document';
import { kernelFail, kernelOk } from '../../src/engines/kernel/types';
import type {
  GeometryKernel,
  KernelAxis,
  KernelBooleanOperation,
  KernelInfo,
  KernelMeasurements,
  KernelMeshData,
  KernelPrimitiveSpec,
  KernelProfile,
  KernelResult,
  KernelShape,
} from '../../src/engines/kernel/types';
import type { Transform3D } from '../../src/core/types/document';
import { cadService } from '../../src/modules/cad/cadService';
import { kernelService, setKernelFactory } from '../../src/modules/cad/kernelService';
import { shapeService } from '../../src/modules/cad/shapeService';
import { historyService } from '../../src/modules/history/historyService';
import { useDocumentStore } from '../../src/stores/documentStore';

/** 替身内核记录的形状数据。 */
interface StubData {
  volume: number;
}

let shapeCounter = 0;

function createStubShape(data: StubData): KernelShape {
  shapeCounter += 1;
  return { id: `stub-${shapeCounter}`, kind: 'solid', native: data };
}

/** 多边形面积（鞋带公式）。 */
function polygonArea(points: Array<[number, number, number]>): number {
  let sum = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    sum += current[0] * next[1] - next[0] * current[1];
  }
  return Math.abs(sum / 2);
}

/**
 * 测试用内核替身。
 *
 * 与 shapeService 测试保持一致的语义：
 * 拉伸体积 = 轮廓面积 × 距离，旋转按角度比例折算，
 * 布尔并集体积 = 两者之和。导入按预置形状列表返回。
 */
class CadStubKernel implements GeometryKernel {
  readonly info: KernelInfo = { name: 'CadStubKernel', version: '1.0.0', license: 'test' };

  extrudeCalls = 0;

  booleanCalls = 0;

  importCalls = 0;

  exportCalls = 0;

  lastAxis: KernelAxis | null = null;

  /** importStep 返回的形状列表，可按用例调整。 */
  importedShapes: KernelShape[] = [createStubShape({ volume: 111 })];

  /** 置为 true 时布尔运算返回失败，用于验证错误可见。 */
  failBoolean = false;

  createPrimitive(spec: KernelPrimitiveSpec): KernelResult<KernelShape> {
    const volume =
      spec.type === 'box'
        ? (spec.width ?? 0) * (spec.height ?? 0) * (spec.depth ?? 0)
        : spec.type === 'sphere'
          ? (4 / 3) * Math.PI * (spec.radius ?? 0) ** 3
          : spec.type === 'cylinder'
            ? Math.PI * (spec.radius ?? 0) ** 2 * (spec.height ?? 0)
            : (1 / 3) * Math.PI * (spec.radius ?? 0) ** 2 * (spec.height ?? 0);
    return kernelOk(createStubShape({ volume }));
  }

  booleanOperation(
    operation: KernelBooleanOperation,
    first: KernelShape,
    second: KernelShape,
  ): KernelResult<KernelShape> {
    this.booleanCalls += 1;
    if (this.failBoolean) {
      return kernelFail('OPERATION_FAILED', '替身内核：布尔运算失败');
    }
    const a = (first.native as StubData).volume;
    const b = (second.native as StubData).volume;
    const volume =
      operation === 'union' ? a + b : operation === 'difference' ? a - b : Math.min(a, b);
    return kernelOk(createStubShape({ volume }));
  }

  extrude(profile: KernelProfile, distance: number): KernelResult<KernelShape> {
    this.extrudeCalls += 1;
    const area =
      profile.kind === 'circle'
        ? Math.PI * profile.radius * profile.radius
        : polygonArea(profile.points) -
          (profile.holes ?? []).reduce((sum, hole) => sum + polygonArea(hole), 0);
    return kernelOk(createStubShape({ volume: area * distance }));
  }

  revolve(profile: KernelProfile, axis: KernelAxis, angleDeg: number): KernelResult<KernelShape> {
    this.lastAxis = axis;
    const extruded = this.extrude(profile, 1);
    if (!extruded.ok) {
      return extruded;
    }
    const volume = (extruded.value.native as StubData).volume * (angleDeg / 360);
    return kernelOk(createStubShape({ volume }));
  }

  transform(shape: KernelShape, transform: Transform3D): KernelResult<KernelShape> {
    const scale = Math.abs(transform.scale[0] * transform.scale[1] * transform.scale[2]);
    return kernelOk(createStubShape({ volume: (shape.native as StubData).volume * scale }));
  }

  measure(shape: KernelShape): KernelResult<KernelMeasurements> {
    const volume = (shape.native as StubData).volume;
    return kernelOk({ volume, surfaceArea: volume, centerOfMass: [0, 0, 0] });
  }

  tessellate(): KernelResult<KernelMeshData> {
    return kernelOk({
      positions: new Float32Array(),
      normals: new Float32Array(),
      indices: new Uint32Array(),
      triangleCount: 0,
      vertexCount: 0,
    });
  }

  exportStep(): KernelResult<string> {
    this.exportCalls += 1;
    return kernelOk('ISO-10303-21;');
  }

  importStep(): KernelResult<KernelShape[]> {
    this.importCalls += 1;
    return kernelOk(this.importedShapes);
  }

  dispose(): void {}
}

/** 带矩形的草图数据。 */
function rectangleSketch(width: number, height: number): SketchData {
  return {
    plane: 'xy',
    entities: [{ id: 'r1', kind: 'rectangle', corner: { x: 0, y: 0 }, width, height }],
    constraints: [],
  };
}

/** 桌面桥替身：只实现 CAD 服务用到的内核通道。 */
function installBridge(importResult: Em3dStepImportResult, exportResult?: Em3dStepExportResult) {
  const kernel: Em3dBridge['kernel'] = {
    readWasmBinary: async () => ({ ok: true }),
    importStep: async () => importResult,
    exportStep: async () =>
      exportResult ?? { ok: true, canceled: false, filePath: 'C:/temp/out.step' },
  };
  window.em3d = { kernel } as unknown as Em3dBridge;
}

let stub: CadStubKernel;

beforeEach(async () => {
  kernelService.dispose();
  shapeService.clear();
  historyService.clear();
  useDocumentStore.getState().resetDocument();
  delete window.em3d;
  stub = new CadStubKernel();
  setKernelFactory(async () => stub);
  await kernelService.ensureReady();
});

describe('草图服务', () => {
  it('创建草图进入文档并可撤销', () => {
    const result = cadService.createSketch();
    expect(result.ok).toBe(true);
    const objects = useDocumentStore.getState().document.objects;
    expect(objects).toHaveLength(1);
    expect(objects[0].kind).toBe('sketch');

    const undone = historyService.undo();
    expect(undone.ok).toBe(true);
    expect(useDocumentStore.getState().document.objects).toHaveLength(0);

    const redone = historyService.redo();
    expect(redone.ok).toBe(true);
    expect(useDocumentStore.getState().document.objects).toHaveLength(1);
  });

  it('草图名称自动编号不重复', () => {
    cadService.createSketch();
    const second = cadService.createSketch();
    expect(second.ok).toBe(true);
    expect(second.value?.name).toBe('草图 2');
  });

  it('更新草图写入新几何并可撤销', () => {
    const created = cadService.createSketch();
    expect(created.ok).toBe(true);
    const id = created.value?.id ?? '';
    const updated = cadService.updateSketch(id, rectangleSketch(30, 40));
    expect(updated.ok).toBe(true);
    const sketch = useDocumentStore.getState().document.objects[0];
    expect(sketch.kind === 'sketch' && sketch.sketch.entities).toHaveLength(1);

    historyService.undo();
    const restored = useDocumentStore.getState().document.objects[0];
    expect(restored.kind === 'sketch' && restored.sketch.entities).toHaveLength(0);
  });

  it('更新不存在的草图给出明确错误', () => {
    const result = cadService.updateSketch('missing', rectangleSketch(10, 10));
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('草图不存在');
  });
});

describe('特征创建', () => {
  it('拉伸特征按指定距离生成并可测量体积', async () => {
    const sketch = cadService.createSketch();
    expect(sketch.ok).toBe(true);
    const sketchId = sketch.value?.id ?? '';
    cadService.updateSketch(sketchId, rectangleSketch(10, 20));

    const result = await cadService.createFeature(sketchId, 'extrude', { distance: 5 });
    expect(result.ok).toBe(true);
    const feature = result.value;
    expect(feature?.parameters['distance']).toBe(5);

    const objects = useDocumentStore.getState().document.objects;
    const measured = shapeService.measure(feature!, objects);
    expect(measured.ok).toBe(true);
    if (measured.ok) {
      expect(measured.value.volume).toBeCloseTo(10 * 20 * 5, 6);
    }
  });

  it('未指定距离时使用默认 20 mm', async () => {
    const sketch = cadService.createSketch();
    const sketchId = sketch.value?.id ?? '';
    cadService.updateSketch(sketchId, rectangleSketch(10, 20));
    const result = await cadService.createFeature(sketchId, 'extrude');
    expect(result.ok).toBe(true);
    expect(result.value?.parameters['distance']).toBe(20);
  });

  it('旋转特征记录所选旋转轴并传给内核', async () => {
    const sketch = cadService.createSketch();
    const sketchId = sketch.value?.id ?? '';
    cadService.updateSketch(sketchId, rectangleSketch(10, 20));

    const axis = {
      point: [0, 0, 0] as [number, number, number],
      direction: [1, 0, 0] as [number, number, number],
    };
    const result = await cadService.createFeature(sketchId, 'revolve', { angle: 180, axis });
    expect(result.ok).toBe(true);
    expect(result.value?.feature.axis).toEqual(axis);
    expect(result.value?.parameters['angle']).toBe(180);
    expect(stub.lastAxis).toEqual(axis);
  });

  it('草图不存在时明确报错且不写入文档', async () => {
    const result = await cadService.createFeature('missing', 'extrude');
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('草图不存在');
    expect(useDocumentStore.getState().document.objects).toHaveLength(0);
  });

  it('空草图生成失败时给出明确错误', async () => {
    const sketch = cadService.createSketch();
    const sketchId = sketch.value?.id ?? '';
    const result = await cadService.createFeature(sketchId, 'extrude');
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('闭合轮廓');
  });
});

describe('布尔运算', () => {
  it('并集结果进入文档且体积为两者之和', async () => {
    const first = useDocumentStore.getState();
    first.addObject({
      id: 'box-1',
      name: '长方体 1',
      kind: 'primitive',
      primitiveType: 'box',
      parameters: { width: 10, height: 10, depth: 10 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    });
    useDocumentStore.getState().addObject({
      id: 'box-2',
      name: '长方体 2',
      kind: 'primitive',
      primitiveType: 'box',
      parameters: { width: 20, height: 10, depth: 10 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    });

    const result = await cadService.booleanOperation('union', 'box-1', 'box-2');
    expect(result.ok).toBe(true);
    const objects = useDocumentStore.getState().document.objects;
    expect(objects).toHaveLength(3);

    const measured = shapeService.measure(result.value!, objects);
    expect(measured.ok).toBe(true);
    if (measured.ok) {
      expect(measured.value.volume).toBeCloseTo(1000 + 2000, 6);
    }
  });

  it('同一个对象不能与自己运算', async () => {
    useDocumentStore.getState().addObject({
      id: 'box-1',
      name: '长方体 1',
      kind: 'primitive',
      primitiveType: 'box',
      parameters: { width: 10, height: 10, depth: 10 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    });
    const result = await cadService.booleanOperation('union', 'box-1', 'box-1');
    expect(result.ok).toBe(false);
    expect(useDocumentStore.getState().document.objects).toHaveLength(1);
  });

  it('内核运算失败时不写入文档', async () => {
    useDocumentStore.getState().addObject({
      id: 'box-1',
      name: '长方体 1',
      kind: 'primitive',
      primitiveType: 'box',
      parameters: { width: 10, height: 10, depth: 10 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    });
    useDocumentStore.getState().addObject({
      id: 'box-2',
      name: '长方体 2',
      kind: 'primitive',
      primitiveType: 'box',
      parameters: { width: 10, height: 10, depth: 10 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    });
    stub.failBoolean = true;
    const result = await cadService.booleanOperation('difference', 'box-1', 'box-2');
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('布尔运算失败');
    expect(useDocumentStore.getState().document.objects).toHaveLength(2);
  });
});

describe('STEP 导入', () => {
  it('多实体文件按索引拆分，各对象取各自的实体', async () => {
    stub.importedShapes = [createStubShape({ volume: 111 }), createStubShape({ volume: 222 })];
    installBridge({ ok: true, canceled: false, content: 'ISO-10303-21;', fileName: 'part.step' });

    const result = await cadService.importStep();
    expect(result.ok).toBe(true);
    expect(result.value).toHaveLength(2);

    const objects = useDocumentStore.getState().document.objects;
    expect(objects).toHaveLength(2);
    const [first, second] = objects as SolidModelObject[];
    expect(first.solid.type === 'imported' && first.solid.fileName).toBe('part.step');
    expect(first.solid.type === 'imported' && first.solid.solidIndex).toBe(0);
    expect(second.solid.type === 'imported' && second.solid.solidIndex).toBe(1);

    const firstMeasure = shapeService.measure(first, objects);
    const secondMeasure = shapeService.measure(second, objects);
    expect(firstMeasure.ok && firstMeasure.value.volume).toBe(111);
    expect(secondMeasure.ok && secondMeasure.value.volume).toBe(222);
  });

  it('没有桌面桥时明确报错', async () => {
    const result = await cadService.importStep();
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('桌面应用');
  });

  it('取消导入不写入文档', async () => {
    installBridge({ ok: true, canceled: true });
    const result = await cadService.importStep();
    expect(result.ok).toBe(false);
    expect(useDocumentStore.getState().document.objects).toHaveLength(0);
  });
});

describe('STEP 导出', () => {
  it('导出选中对象并返回写入路径', async () => {
    useDocumentStore.getState().addObject({
      id: 'box-1',
      name: '长方体 1',
      kind: 'primitive',
      primitiveType: 'box',
      parameters: { width: 10, height: 10, depth: 10 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    });
    installBridge(
      { ok: true, canceled: true },
      { ok: true, canceled: false, filePath: 'C:/temp/长方体 1.step' },
    );

    const result = await cadService.exportStep('box-1');
    expect(result.ok).toBe(true);
    expect(result.value).toBe('C:/temp/长方体 1.step');
    expect(stub.exportCalls).toBe(1);
  });

  it('对象不存在时明确报错', async () => {
    const result = await cadService.exportStep('missing');
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('对象不存在');
  });
});

describe('求值签名', () => {
  it('旋转轴变化会改变特征签名', () => {
    const sketch = cadService.createSketch();
    const sketchId = sketch.value?.id ?? '';
    cadService.updateSketch(sketchId, rectangleSketch(10, 20));
    const objects = useDocumentStore.getState().document.objects;
    const base = {
      id: 'feature-x',
      name: '旋转体',
      kind: 'feature' as const,
      feature: { type: 'revolve' as const, sketchId },
      parameters: { angle: 360 },
      transform: {
        position: [0, 0, 0] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
        scale: [1, 1, 1] as [number, number, number],
      },
      materialId: null,
      visible: true,
    };
    const withAxis = {
      ...base,
      feature: {
        ...base.feature,
        axis: {
          point: [0, 0, 0] as [number, number, number],
          direction: [1, 0, 0] as [number, number, number],
        },
      },
    };
    const before = computeObjectSignature(base, objects);
    const after = computeObjectSignature(withAxis, objects);
    expect(before).not.toBe(after);
  });

  it('导入实体索引不同则签名不同', () => {
    const base: SolidModelObject = {
      id: 'solid-x',
      name: '导入实体',
      kind: 'solid',
      solid: { type: 'imported', step: 'ISO-10303-21;', fileName: 'a.step', solidIndex: 0 },
      parameters: {},
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    };
    const other: SolidModelObject = {
      ...base,
      id: 'solid-y',
      solid: { ...base.solid, solidIndex: 1 } as SolidModelObject['solid'],
    };
    const objects = [base, other];
    expect(computeObjectSignature(base, objects)).not.toBe(computeObjectSignature(other, objects));
  });
});
