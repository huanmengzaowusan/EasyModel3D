import { beforeEach, describe, expect, it } from 'vitest';
import { kernelService, setKernelFactory } from '../../src/modules/cad/kernelService';
import { shapeService } from '../../src/modules/cad/shapeService';
import { kernelOk } from '../../src/engines/kernel/types';
import type {
  GeometryKernel,
  KernelAxis,
  KernelBooleanOperation,
  KernelInfo,
  KernelMeshData,
  KernelPrimitiveSpec,
  KernelProfile,
  KernelResult,
  KernelShape,
} from '../../src/engines/kernel/types';
import type { Transform3D } from '../../src/core/types/document';
import type {
  FeatureModelObject,
  ModelObject,
  PrimitiveModelObject,
  SketchModelObject,
  SolidModelObject,
} from '../../src/core/types/document';

/** 替身内核记录的形状数据。 */
interface StubData {
  volume: number;
  area: number;
  center: [number, number, number];
}

let shapeCounter = 0;

function createStubShape(data: StubData): KernelShape {
  shapeCounter += 1;
  return { id: `stub-${shapeCounter}`, kind: 'solid', native: data };
}

/** 多边形面积（用 x / y 平面上的鞋带公式）。 */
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
 * 只实现求值链路需要的语义：拉伸体积 = 轮廓面积 × 距离，
 * 布尔并集体积 = 两者之和，变换按缩放系数放大体积。
 */
class StubKernel implements GeometryKernel {
  readonly info: KernelInfo = { name: 'StubKernel', version: '1.0.0', license: 'test' };

  extrudeCalls = 0;

  booleanCalls = 0;

  createPrimitive(spec: KernelPrimitiveSpec): KernelResult<KernelShape> {
    const width = spec.width ?? 0;
    const height = spec.height ?? 0;
    const depth = spec.depth ?? 0;
    const radius = spec.radius ?? 0;
    const volume =
      spec.type === 'box'
        ? width * height * depth
        : spec.type === 'sphere'
          ? (4 / 3) * Math.PI * radius ** 3
          : spec.type === 'cylinder'
            ? Math.PI * radius ** 2 * height
            : (1 / 3) * Math.PI * radius ** 2 * height;
    return kernelOk(createStubShape({ volume, area: volume, center: [0, 0, 0] }));
  }

  booleanOperation(
    operation: KernelBooleanOperation,
    first: KernelShape,
    second: KernelShape,
  ): KernelResult<KernelShape> {
    this.booleanCalls += 1;
    const a = first.native as StubData;
    const b = second.native as StubData;
    const volume =
      operation === 'union'
        ? a.volume + b.volume
        : operation === 'difference'
          ? a.volume - b.volume
          : Math.min(a.volume, b.volume);
    return kernelOk(createStubShape({ volume, area: a.area + b.area, center: [0, 0, 0] }));
  }

  extrude(profile: KernelProfile, distance: number): KernelResult<KernelShape> {
    this.extrudeCalls += 1;
    const area =
      profile.kind === 'circle'
        ? Math.PI * profile.radius * profile.radius
        : polygonArea(profile.points) -
          (profile.holes ?? []).reduce((sum, hole) => sum + polygonArea(hole), 0);
    return kernelOk(
      createStubShape({ volume: area * distance, area: 2 * area, center: [0, 0, 0] }),
    );
  }

  revolve(profile: KernelProfile, _axis: KernelAxis, angleDeg: number): KernelResult<KernelShape> {
    const extruded = this.extrude(profile, 1);
    if (!extruded.ok) {
      return extruded;
    }
    const data = extruded.value.native as StubData;
    const factor = angleDeg / 360;
    return kernelOk(
      createStubShape({
        volume: data.volume * factor,
        area: data.area * factor,
        center: [0, 0, 0],
      }),
    );
  }

  transform(shape: KernelShape, transform: Transform3D): KernelResult<KernelShape> {
    const data = shape.native as StubData;
    const scale = Math.abs(transform.scale[0] * transform.scale[1] * transform.scale[2]);
    return kernelOk(
      createStubShape({
        volume: data.volume * scale,
        area: data.area * scale,
        center: [
          data.center[0] + transform.position[0],
          data.center[1] + transform.position[1],
          data.center[2] + transform.position[2],
        ],
      }),
    );
  }

  measure(shape: KernelShape): KernelResult<{
    volume: number;
    surfaceArea: number;
    centerOfMass: [number, number, number];
  }> {
    const data = shape.native as StubData;
    return kernelOk({
      volume: data.volume,
      surfaceArea: data.area,
      centerOfMass: data.center,
    });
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
    return kernelOk('ISO-10303-21;');
  }

  importStep(): KernelResult<KernelShape[]> {
    return kernelOk([createStubShape({ volume: 1, area: 1, center: [0, 0, 0] })]);
  }

  dispose(): void {}
}

let stub: StubKernel;

beforeEach(async () => {
  kernelService.dispose();
  shapeService.clear();
  stub = new StubKernel();
  setKernelFactory(async () => stub);
  await kernelService.ensureReady();
});

function createSketch(id: string, width: number): SketchModelObject {
  return {
    id,
    name: id,
    kind: 'sketch',
    sketch: {
      plane: 'xy',
      entities: [{ id: 'r1', kind: 'rectangle', corner: { x: 0, y: 0 }, width, height: 20 }],
      constraints: [],
    },
    parameters: {},
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

function createFeature(id: string, sketchId: string, distance: number): FeatureModelObject {
  return {
    id,
    name: id,
    kind: 'feature',
    feature: { type: 'extrude', sketchId },
    parameters: { distance },
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

function createBox(id: string, width: number): PrimitiveModelObject {
  return {
    id,
    name: id,
    kind: 'primitive',
    primitiveType: 'box',
    parameters: { width, height: 50, depth: 30 },
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

function createSolid(id: string, firstObjectId: string, secondObjectId: string): SolidModelObject {
  return {
    id,
    name: id,
    kind: 'solid',
    solid: { type: 'boolean', operation: 'union', firstObjectId, secondObjectId },
    parameters: {},
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

describe('形状求值服务', () => {
  it('特征按草图轮廓拉伸得到正确的体积', () => {
    const sketchObject = createSketch('sketch-1', 10);
    const featureObject = createFeature('feature-1', 'sketch-1', 5);
    const objects: ModelObject[] = [sketchObject, featureObject];

    const measured = shapeService.measure(featureObject, objects);
    expect(measured.ok).toBe(true);
    if (measured.ok) {
      expect(measured.value.volume).toBeCloseTo(10 * 20 * 5, 6);
    }
  });

  it('草图变化后特征自动重新求值（参数依赖更新）', () => {
    const featureObject = createFeature('feature-1', 'sketch-1', 5);

    const before = shapeService.measure(featureObject, [
      createSketch('sketch-1', 10),
      featureObject,
    ]);
    expect(before.ok).toBe(true);
    if (before.ok) {
      expect(before.value.volume).toBeCloseTo(1000, 6);
    }

    const after = shapeService.measure(featureObject, [
      createSketch('sketch-1', 20),
      featureObject,
    ]);
    expect(after.ok).toBe(true);
    if (after.ok) {
      expect(after.value.volume).toBeCloseTo(2000, 6);
    }
    // 草图变了才会重新调用内核；签名未变时命中缓存。
    expect(stub.extrudeCalls).toBe(2);
  });

  it('特征参数变化后自动重新求值', () => {
    const featureObject = createFeature('feature-1', 'sketch-1', 5);
    const objects: ModelObject[] = [createSketch('sketch-1', 10), featureObject];

    shapeService.measure(featureObject, objects);
    const changed: FeatureModelObject = {
      ...featureObject,
      parameters: { distance: 10 },
    };
    const measured = shapeService.measure(changed, [objects[0], changed]);
    expect(measured.ok).toBe(true);
    if (measured.ok) {
      expect(measured.value.volume).toBeCloseTo(2000, 6);
    }
  });

  it('布尔实体在来源对象变化后自动重新求值', () => {
    const result = createSolid('solid-1', 'body-1', 'body-2');

    const before = shapeService.measure(result, [
      createBox('body-1', 100),
      createBox('body-2', 100),
      result,
    ]);
    expect(before.ok).toBe(true);
    if (before.ok) {
      expect(before.value.volume).toBeCloseTo(300000, 6);
    }

    const after = shapeService.measure(result, [
      createBox('body-1', 200),
      createBox('body-2', 100),
      result,
    ]);
    expect(after.ok).toBe(true);
    if (after.ok) {
      expect(after.value.volume).toBeCloseTo(450000, 6);
    }
    expect(stub.booleanCalls).toBe(2);
  });

  it('对象的缩放计入精确体积', () => {
    const featureObject = createFeature('feature-1', 'sketch-1', 5);
    const scaled: FeatureModelObject = {
      ...featureObject,
      transform: { ...featureObject.transform, scale: [2, 1, 1] },
    };
    const measured = shapeService.measure(scaled, [createSketch('sketch-1', 10), scaled]);
    expect(measured.ok).toBe(true);
    if (measured.ok) {
      expect(measured.value.volume).toBeCloseTo(2000, 6);
    }
  });

  it('内核未就绪时返回可识别的 NOT_READY 错误', () => {
    kernelService.dispose();
    const featureObject = createFeature('feature-1', 'sketch-1', 5);
    const result = shapeService.measure(featureObject, [
      createSketch('sketch-1', 10),
      featureObject,
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('NOT_READY');
    }
  });

  it('缺少依赖草图时返回 INVALID_INPUT 错误', () => {
    const featureObject = createFeature('feature-1', 'missing-sketch', 5);
    const result = shapeService.resolveShape(featureObject, [featureObject]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_INPUT');
    }
  });
});
