/**
 * 形状求值服务（应用服务层）。
 *
 * 职责：把工程文档里的对象求值成几何内核形状，并管理缓存。
 *
 * 关键机制——参数依赖更新：
 * 每个对象都有一个「求值签名」（自身参数 + 依赖对象的签名），
 * 签名变化即意味着形状需要重新计算。
 * 因此草图改了、布尔运算的来源改了、特征参数改了，
 * 依赖它们的实体会自动重新求值，无需手工刷新。
 *
 * 分层约定：本服务可以调用几何内核适配器，
 * 但界面层不得直接调用内核，必须经过这里。
 */

import * as THREE from 'three';
import { computeObjectSignature } from '../../core/cad/signature';
import {
  applyTransformToDirection,
  applyTransformToPoint,
  isUniformScale,
} from '../../core/cad/transform';
import { buildSketchProfiles, type SketchProfile } from '../../core/sketch/profile';
import {
  isFeatureObject,
  isPrimitiveObject,
  isSketchObject,
  isSolidObject,
  type ModelObject,
  type PrimitiveModelObject,
  type Transform3D,
  type Vec3,
} from '../../core/types/document';
import { createBrepGeometry } from '../../engines/geometry/brepMesh';
import {
  kernelFail,
  kernelOk,
  type KernelMeasurements,
  type KernelProfile,
  type KernelResult,
  type KernelShape,
} from '../../engines/kernel/types';
import { geometryKernel } from './kernelService';

/** 网格离散相对偏差（相对模型尺寸的 0.1%）。 */
export const MESH_RELATIVE_DEFLECTION = 0.001;

/** 形状缓存条目。 */
interface ShapeCacheEntry {
  signature: string;
  shape: KernelShape;
}

/** 显示网格缓存条目。 */
interface GeometryCacheEntry {
  signature: string;
  geometry: THREE.BufferGeometry;
}

/** 精确测量结果缓存条目。 */
interface MeasurementCacheEntry {
  signature: string;
  measurements: KernelMeasurements;
}

/** 求值失败信息。 */
const evaluationErrors = new Map<string, string>();

/** 把基础几何体参数转换为内核规格。 */
function primitiveSpec(object: PrimitiveModelObject): {
  type: 'box' | 'sphere' | 'cylinder' | 'cone';
  width?: number;
  height?: number;
  depth?: number;
  radius?: number;
} {
  const parameters = object.parameters as unknown as Record<string, number>;
  switch (object.primitiveType) {
    case 'box':
      return {
        type: 'box',
        width: parameters['width'],
        height: parameters['height'],
        depth: parameters['depth'],
      };
    case 'sphere':
      return { type: 'sphere', radius: parameters['radius'] };
    case 'cylinder':
      return { type: 'cylinder', radius: parameters['radius'], height: parameters['height'] };
    default:
      return { type: 'cone', radius: parameters['radius'], height: parameters['height'] };
  }
}

/** 判断向量最接近哪个坐标轴。 */
function dominantAxis(vector: Vec3): { axis: 'x' | 'y' | 'z'; aligned: boolean } {
  const absolute = vector.map((value) => Math.abs(value));
  const max = Math.max(...absolute);
  const index = absolute.indexOf(max);
  const axis = index === 0 ? 'x' : index === 1 ? 'y' : 'z';
  // 与坐标轴的偏差超过 1° 即认为已倾斜。
  const aligned = max > 0 && Math.acos(Math.min(1, max / Math.hypot(...vector))) < 0.0175;
  return { axis, aligned };
}

/** 形状求值服务。 */
class ShapeService {
  private readonly shapes = new Map<string, ShapeCacheEntry>();

  private readonly geometries = new Map<string, GeometryCacheEntry>();

  private readonly measurements = new Map<string, MeasurementCacheEntry>();

  /** 清空缓存（工程切换或内核重建后调用）。 */
  clear(): void {
    for (const entry of this.geometries.values()) {
      entry.geometry.dispose();
    }
    this.shapes.clear();
    this.geometries.clear();
    this.measurements.clear();
    evaluationErrors.clear();
  }

  /** 求值失败时给出的原因。 */
  getError(objectId: string): string | null {
    return evaluationErrors.get(objectId) ?? null;
  }

  /**
   * 求值对象的形状（局部坐标）。
   *
   * 布尔运算结果在世界坐标下计算，因此其对象的变换保持为单位变换。
   */
  resolveShape(object: ModelObject, objects: ModelObject[]): KernelResult<KernelShape> {
    const signature = computeObjectSignature(object, objects);
    const cached = this.shapes.get(object.id);
    if (cached && cached.signature === signature) {
      return kernelOk(cached.shape);
    }

    const result = this.computeShape(object, objects);
    if (result.ok) {
      this.shapes.set(object.id, { signature, shape: result.value });
      evaluationErrors.delete(object.id);
    } else {
      evaluationErrors.set(object.id, result.error.message);
    }
    return result;
  }

  private computeShape(object: ModelObject, objects: ModelObject[]): KernelResult<KernelShape> {
    if (isPrimitiveObject(object)) {
      return geometryKernel.createPrimitive(primitiveSpec(object));
    }
    if (isFeatureObject(object)) {
      return this.computeFeatureShape(object, objects);
    }
    if (isSolidObject(object)) {
      return this.computeSolidShape(object, objects);
    }
    return kernelFail('UNSUPPORTED', `对象类型「${object.kind}」暂不支持内核求值`);
  }

  /** 特征：由草图轮廓拉伸或旋转得到实体。 */
  private computeFeatureShape(
    object: Extract<ModelObject, { kind: 'feature' }>,
    objects: ModelObject[],
  ): KernelResult<KernelShape> {
    const sketch = objects.find((item) => item.id === object.feature.sketchId);
    if (!sketch || !isSketchObject(sketch)) {
      return kernelFail('INVALID_INPUT', '特征引用的草图不存在');
    }

    const profileResult = buildSketchProfiles(sketch.sketch);
    if (!profileResult.ok || profileResult.profiles.length === 0) {
      return kernelFail(
        'INVALID_INPUT',
        profileResult.errors.join('；') || '草图中没有可用于生成特征的闭合轮廓',
      );
    }

    const profile = this.transformProfile(profileResult.profiles[0], sketch.transform);
    if (!profile.ok) {
      return profile;
    }

    if (object.feature.type === 'extrude') {
      const distance = Number(object.parameters['distance'] ?? 20);
      if (!Number.isFinite(distance) || distance <= 0) {
        return kernelFail('INVALID_INPUT', '拉伸距离必须大于 0');
      }
      const direction = applyTransformToDirection([0, 0, 1], sketch.transform);
      return geometryKernel.extrude(profile.value, distance, direction);
    }

    const angle = Number(object.parameters['angle'] ?? 360);
    if (!Number.isFinite(angle) || Math.abs(angle) <= 0) {
      return kernelFail('INVALID_INPUT', '旋转角度必须大于 0');
    }
    const axis = object.feature.axis ?? { point: [0, 0, 0], direction: [0, 0, 1] };
    return geometryKernel.revolve(profile.value, axis, angle);
  }

  /** 实体：布尔运算结果或 STEP 导入结果。 */
  private computeSolidShape(
    object: Extract<ModelObject, { kind: 'solid' }>,
    objects: ModelObject[],
  ): KernelResult<KernelShape> {
    const source = object.solid;
    if (source.type === 'imported') {
      const imported = geometryKernel.importStep(source.step);
      if (!imported.ok) {
        return imported;
      }
      // 一个 STEP 文件可能含多个实体，按记录的索引取自己那一个；
      // 旧工程没有索引字段时按第 0 个处理，索引越界也回退到第 0 个。
      const requested = source.solidIndex ?? 0;
      const index = Number.isInteger(requested) && requested >= 0 ? requested : 0;
      const shape = imported.value[index] ?? imported.value[0];
      if (!shape) {
        return kernelFail('OPERATION_FAILED', 'STEP 文件中没有可用实体');
      }
      return kernelOk(shape);
    }

    const first = objects.find((item) => item.id === source.firstObjectId);
    const second = objects.find((item) => item.id === source.secondObjectId);
    if (!first || !second) {
      return kernelFail('INVALID_INPUT', '布尔运算引用的对象不存在');
    }

    const firstShape = this.resolveShape(first, objects);
    if (!firstShape.ok) {
      return firstShape;
    }
    const secondShape = this.resolveShape(second, objects);
    if (!secondShape.ok) {
      return secondShape;
    }

    // 布尔运算在世界坐标下进行，因此两个运算对象都要带上自身变换。
    const firstWorld = geometryKernel.transform(firstShape.value, first.transform);
    if (!firstWorld.ok) {
      return firstWorld;
    }
    const secondWorld = geometryKernel.transform(secondShape.value, second.transform);
    if (!secondWorld.ok) {
      return secondWorld;
    }

    return geometryKernel.booleanOperation(
      source.operation,
      firstWorld.value,
      secondWorld.value,
    );
  }

  /** 按草图的变换调整轮廓坐标。 */
  private transformProfile(
    profile: SketchProfile,
    transform: Transform3D,
  ): KernelResult<KernelProfile> {
    if (profile.kind === 'loop') {
      return kernelOk({
        kind: 'loop',
        points: profile.points.map((point) => applyTransformToPoint(point, transform)),
        holes: (profile.holes ?? []).map((hole) =>
          hole.map((point) => applyTransformToPoint(point, transform)),
        ),
      });
    }

    if (!isUniformScale(transform.scale)) {
      return kernelFail('INVALID_INPUT', '圆形轮廓不能使用非均匀缩放（会变成椭圆）');
    }
    const normal = applyTransformToDirection(
      profile.axis === 'x' ? [1, 0, 0] : profile.axis === 'y' ? [0, 1, 0] : [0, 0, 1],
      transform,
    );
    const axis = dominantAxis(normal);
    if (!axis.aligned) {
      return kernelFail('INVALID_INPUT', '草图平面已倾斜，圆形轮廓暂不支持');
    }
    const scale = Math.abs(transform.scale[0]);
    return kernelOk({
      kind: 'circle',
      center: applyTransformToPoint(profile.center, transform),
      axis: axis.axis,
      radius: profile.radius * scale,
    });
  }

  /**
   * 测量对象的精确几何量。
   *
   * 先求值形状，再施加对象变换，最后读取体积、表面积与重心。
   * 因此缩放后的体积与表面积都是精确 B-rep 结果，
   * 不再依赖阶段 7 的解析公式。
   */
  measure(object: ModelObject, objects: ModelObject[]): KernelResult<KernelMeasurements> {
    const signature = computeObjectSignature(object, objects);
    const cached = this.measurements.get(object.id);
    if (cached && cached.signature === signature) {
      return kernelOk(cached.measurements);
    }

    const shape = this.resolveShape(object, objects);
    if (!shape.ok) {
      return shape;
    }
    const world = geometryKernel.transform(shape.value, object.transform);
    if (!world.ok) {
      return world;
    }
    const measured = geometryKernel.measure(world.value);
    if (measured.ok) {
      this.measurements.set(object.id, { signature, measurements: measured.value });
    }
    return measured;
  }

  /**
   * 批量测量特征与实体。
   *
   * 内核未就绪或求值失败的对象不会出现在结果中，
   * 因此调用方可以据此判断哪些对象还没有精确几何量。
   */
  measureAll(objects: ModelObject[]): Map<string, KernelMeasurements> {
    const results = new Map<string, KernelMeasurements>();
    for (const object of objects) {
      if (object.kind !== 'feature' && object.kind !== 'solid') {
        continue;
      }
      const measured = this.measure(object, objects);
      if (measured.ok) {
        results.set(object.id, measured.value);
      }
    }
    return results;
  }

  /**
   * 预先求值并生成显示网格。
   *
   * 内核尚未就绪时静默跳过：界面会继续使用阶段 3 的网格显示，
   * 内核就绪后再次调用即可补齐。
   */
  async prepareGeometries(objects: ModelObject[]): Promise<void> {
    const targets = objects.filter((object) => object.kind === 'solid' || object.kind === 'feature');
    if (targets.length === 0) {
      return;
    }
    const ready = await geometryKernel.ensureReady();
    if (!ready.ok) {
      return;
    }

    for (const object of targets) {
      const signature = computeObjectSignature(object, objects);
      const cached = this.geometries.get(object.id);
      if (cached && cached.signature === signature) {
        continue;
      }
      const shape = this.resolveShape(object, objects);
      if (!shape.ok) {
        continue;
      }
      const mesh = geometryKernel.tessellate(shape.value, MESH_RELATIVE_DEFLECTION);
      if (!mesh.ok) {
        evaluationErrors.set(object.id, mesh.error.message);
        continue;
      }
      cached?.geometry.dispose();
      this.geometries.set(object.id, {
        signature,
        geometry: createBrepGeometry(mesh.value),
      });
    }
  }

  /** 取得对象的显示网格；尚未生成或已过期时返回 null。 */
  getGeometry(object: ModelObject, objects: ModelObject[]): THREE.BufferGeometry | null {
    const cached = this.geometries.get(object.id);
    if (!cached) {
      return null;
    }
    if (cached.signature !== computeObjectSignature(object, objects)) {
      return null;
    }
    return cached.geometry;
  }
}

export const shapeService = new ShapeService();
