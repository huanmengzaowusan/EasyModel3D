/**
 * 工程属性应用服务。
 *
 * 把领域层的解析计算、引擎层的网格实测与材料数据汇总成界面可直接展示的结果。
 * 界面层只读这里的结构，不自行拼装计算过程。
 */

import * as THREE from 'three';
import { computeCentroid, computeGeometryProperties, computeMass } from '../../core/properties';
import type { Material } from '../../core/materials';
import {
  isPrimitiveObject,
  type ModelObject,
  type PrimitiveType,
  type Vec3,
} from '../../core/types/document';
import { createPrimitiveGeometry } from '../../engines/geometry/primitiveGeometry';
import type { KernelMeasurements } from '../../engines/kernel/types';
import { measureGeometry, type MeshMeasurement } from '../../engines/geometry/meshMeasurement';
import { materialService } from '../materials/materialService';

/** 单个对象的工程属性。 */
export interface ObjectEngineeringProperties {
  objectId: string;
  name: string;
  primitiveType: PrimitiveType;
  /** 解析体积（mm³）。 */
  volume: number;
  /** 解析表面积（mm²）；无闭式解时为 null。 */
  surfaceArea: number | null;
  /** 表面积不可用时的说明。 */
  surfaceAreaNote: string | null;
  /** 网格实测体积（mm³）。 */
  meshVolume: number;
  /** 网格实测表面积（mm²）。 */
  meshSurfaceArea: number;
  /** 网格体积相对解析体积的偏差（百分比）；解析体积为 0 时为 null。 */
  meshVolumeDeviation: number | null;
  /** 体积缩放系数 |sx·sy·sz|。 */
  volumeScale: number;
  /** 缩放是否各向同性。 */
  uniformScale: boolean;
  /** 重心（世界坐标，mm）。 */
  centroid: Vec3;
  /** 已分配的材料；未指定时为 null。 */
  material: Material | null;
  /** 材料 ID。 */
  materialId: string | null;
  /** 质量（g）；未指定材料时为 null。 */
  mass: number | null;
  /** 网格三角形数量。 */
  triangleCount: number;
}

/** 工程整体属性汇总。 */
export interface ProjectEngineeringSummary {
  /** 对象总数。 */
  objectCount: number;
  /** 总体积（mm³）。 */
  totalVolume: number;
  /** 总表面积（mm²）；仅统计能给出解析表面积的对象。 */
  totalSurfaceArea: number;
  /** 无法给出解析表面积的对象数量。 */
  objectsWithoutSurfaceArea: number;
  /** 总质量（g）；只累加已指定材料的对象。 */
  totalMass: number;
  /** 已指定材料的对象数量。 */
  objectsWithMaterial: number;
  /** 未指定材料的对象数量。 */
  objectsWithoutMaterial: number;
  /** 工程中实际使用的材料。 */
  materialsInUse: { material: Material; count: number }[];
}

/** 网格实测结果缓存：几何体与缩放不变时结果不变。 */
const meshCache = new Map<string, MeshMeasurement>();

/** 清空网格实测缓存（材料库或几何体定义变更后调用）。 */
export function clearMeshMeasurementCache(): void {
  meshCache.clear();
}

/**
 * 测量显示网格的体积与表面积。
 *
 * 位置与旋转不改变体积和面积，因此测量矩阵只包含缩放；
 * 缓存键同样只包含类型、参数与缩放。
 */
function measureMesh(object: ModelObject): MeshMeasurement {
  if (!isPrimitiveObject(object)) {
    return { volume: 0, surfaceArea: 0, triangleCount: 0, vertexCount: 0 };
  }

  const key = [
    object.primitiveType,
    JSON.stringify(object.parameters),
    object.transform.scale.join(','),
  ].join('|');

  const cached = meshCache.get(key);
  if (cached) {
    return cached;
  }

  const geometry = createPrimitiveGeometry(object.primitiveType, object.parameters);
  const matrix = new THREE.Matrix4().makeScale(
    object.transform.scale[0],
    object.transform.scale[1],
    object.transform.scale[2],
  );
  const measurement = measureGeometry(geometry, matrix);
  geometry.dispose();

  meshCache.set(key, measurement);
  return measurement;
}

export const propertiesService = {
  /**
   * 计算单个对象的工程属性。
   *
   * 非基础几何体（后续阶段的实体、草图等）返回 null，
   * 因为阶段 7 的计算只覆盖四种基础几何体。
   */
  getObjectProperties(object: ModelObject | null): ObjectEngineeringProperties | null {
    if (!object || !isPrimitiveObject(object)) {
      return null;
    }

    const analytic = computeGeometryProperties(
      object.primitiveType,
      object.parameters,
      object.transform,
    );
    const mesh = measureMesh(object);
    const material = materialService.get(object.materialId);
    const mass = material ? computeMass(analytic.volume, material.properties.density) : null;

    const deviation =
      analytic.volume > 0 ? ((mesh.volume - analytic.volume) / analytic.volume) * 100 : null;

    return {
      objectId: object.id,
      name: object.name,
      primitiveType: object.primitiveType,
      volume: analytic.volume,
      surfaceArea: analytic.surfaceArea,
      surfaceAreaNote: analytic.surfaceAreaNote,
      meshVolume: mesh.volume,
      meshSurfaceArea: mesh.surfaceArea,
      meshVolumeDeviation: deviation,
      volumeScale: analytic.volumeScale,
      uniformScale: analytic.uniformScale,
      centroid: computeCentroid(object.primitiveType, object.parameters, object.transform),
      material,
      materialId: object.materialId,
      mass,
      triangleCount: mesh.triangleCount,
    };
  },

  /**
   * 汇总工程的整体属性。
   *
   * 精确几何量优先使用几何内核的测量结果（特征与实体），
   * 基础几何体仍使用阶段 7 的解析值；
   * 草图等没有体积的对象不参与统计。
   */
  getProjectSummary(
    objects: ModelObject[],
    kernelMeasurements: Map<string, KernelMeasurements> = new Map(),
  ): ProjectEngineeringSummary {
    let totalVolume = 0;
    let totalSurfaceArea = 0;
    let objectsWithoutSurfaceArea = 0;
    let totalMass = 0;
    let objectsWithMaterial = 0;
    let objectsWithoutMaterial = 0;

    const materialUsage = new Map<string, { material: Material; count: number }>();

    for (const object of objects) {
      const properties = propertiesService.getObjectProperties(object);
      const kernel = kernelMeasurements.get(object.id);
      const hasGeometry = properties !== null || kernel !== undefined;
      if (!hasGeometry) {
        continue;
      }

      const volume = kernel ? kernel.volume : (properties?.volume ?? 0);
      const surfaceArea = kernel ? kernel.surfaceArea : (properties?.surfaceArea ?? null);
      totalVolume += volume;
      if (surfaceArea === null) {
        objectsWithoutSurfaceArea += 1;
      } else {
        totalSurfaceArea += surfaceArea;
      }

      const material = materialService.get(object.materialId);
      if (material) {
        objectsWithMaterial += 1;
        totalMass += computeMass(volume, material.properties.density);
        const usage = materialUsage.get(material.id);
        if (usage) {
          usage.count += 1;
        } else {
          materialUsage.set(material.id, {
            material,
            count: 1,
          });
        }
      } else {
        objectsWithoutMaterial += 1;
      }
    }

    return {
      objectCount: objects.length,
      totalVolume,
      totalSurfaceArea,
      objectsWithoutSurfaceArea,
      totalMass,
      objectsWithMaterial,
      objectsWithoutMaterial,
      materialsInUse: [...materialUsage.values()],
    };
  },
};
