/**
 * 几何属性解析计算（核心领域层，纯函数）。
 *
 * 重要说明（阶段 7 的诚实边界）：
 * 视口中的基础几何体是 Three.js 三角网格近似，本模块给出的是
 * 「参数化定义」的解析结果——对长方体、圆柱体、圆锥体这些直壁直母线体，
 * 解析公式与理想实体完全一致；但它不是 B-rep 精确内核的计算结果，
 * 也不能替代阶段 8 的几何内核。
 *
 * 为了让用户看到三角网格离散带来的误差，
 * 界面同时给出网格实测值（由 src/engines/geometry/meshMeasurement.ts 计算）
 * 与两者的偏差。
 */

import type {
  BoxParameters,
  ConeParameters,
  CylinderParameters,
  PrimitiveParameters,
  PrimitiveType,
  SphereParameters,
  Transform3D,
  Vec3,
} from '../types/document';

/** 单位变换的默认值。 */
export const IDENTITY_TRANSFORM: Transform3D = {
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
};

/** 几何属性计算结果。 */
export interface GeometryProperties {
  /** 解析体积（mm³）。已计入变换缩放。 */
  volume: number;
  /** 解析表面积（mm²）；无闭式解时为 null。 */
  surfaceArea: number | null;
  /** 表面积不可用时的原因说明。 */
  surfaceAreaNote: string | null;
  /** 体积缩放系数 |sx · sy · sz|。 */
  volumeScale: number;
  /** 缩放是否各向同性（各轴绝对值相等）。 */
  uniformScale: boolean;
}

/** 判断缩放是否各向同性。 */
export function isUniformScale(scale: [number, number, number]): boolean {
  const [sx, sy, sz] = scale.map((value) => Math.abs(value));
  const epsilon = 1e-9;
  return Math.abs(sx - sy) < epsilon && Math.abs(sy - sz) < epsilon;
}

const NON_UNIFORM_SURFACE_AREA_NOTE = '非均匀缩放下表面积没有闭式解，请参考网格实测值';

/**
 * 计算基础几何体的解析属性。
 *
 * 缩放规则：
 * - 体积按 |sx · sy · sz| 缩放（镜像不改变体积）；
 * - 长方体表面积按每个面的方向分别缩放，任意缩放下都精确；
 * - 球体、圆柱体、圆锥体在非均匀缩放下退化为椭球 / 椭圆柱 / 椭圆锥，
 *   闭式解不存在，此时 surfaceArea 返回 null 并给出说明。
 */
export function computeGeometryProperties(
  type: PrimitiveType,
  parameters: PrimitiveParameters,
  transform: Transform3D = IDENTITY_TRANSFORM,
): GeometryProperties {
  const [sx, sy, sz] = transform.scale.map((value) => Math.abs(value));
  const volumeScale = sx * sy * sz;
  const uniformScale = isUniformScale(transform.scale);
  const scaleArea = uniformScale ? sx * sx : 0;

  switch (type) {
    case 'box': {
      const { width, height, depth } = parameters as BoxParameters;
      const volume = width * height * depth * volumeScale;
      // 六个面按法向分别缩放：±X 面乘 |sy·sz|，±Y 面乘 |sx·sz|，±Z 面乘 |sx·sy|。
      const surfaceArea =
        2 * height * depth * sy * sz + 2 * width * depth * sx * sz + 2 * width * height * sx * sy;
      return { volume, surfaceArea, surfaceAreaNote: null, volumeScale, uniformScale };
    }
    case 'sphere': {
      const { radius } = parameters as SphereParameters;
      const volume = (4 / 3) * Math.PI * radius ** 3 * volumeScale;
      const surfaceArea = uniformScale ? 4 * Math.PI * radius ** 2 * scaleArea : null;
      return {
        volume,
        surfaceArea,
        surfaceAreaNote: surfaceArea === null ? NON_UNIFORM_SURFACE_AREA_NOTE : null,
        volumeScale,
        uniformScale,
      };
    }
    case 'cylinder': {
      const { radius, height } = parameters as CylinderParameters;
      const volume = Math.PI * radius ** 2 * height * volumeScale;
      const surfaceArea = uniformScale
        ? (2 * Math.PI * radius ** 2 + 2 * Math.PI * radius * height) * scaleArea
        : null;
      return {
        volume,
        surfaceArea,
        surfaceAreaNote: surfaceArea === null ? NON_UNIFORM_SURFACE_AREA_NOTE : null,
        volumeScale,
        uniformScale,
      };
    }
    case 'cone': {
      const { radius, height } = parameters as ConeParameters;
      const volume = (1 / 3) * Math.PI * radius ** 2 * height * volumeScale;
      const slant = Math.sqrt(radius ** 2 + height ** 2);
      const surfaceArea = uniformScale
        ? (Math.PI * radius ** 2 + Math.PI * radius * slant) * scaleArea
        : null;
      return {
        volume,
        surfaceArea,
        surfaceAreaNote: surfaceArea === null ? NON_UNIFORM_SURFACE_AREA_NOTE : null,
        volumeScale,
        uniformScale,
      };
    }
    default: {
      const exhaustive: never = type;
      throw new Error(`未支持的几何体类型：${String(exhaustive)}`);
    }
  }
}

/**
 * 计算局部坐标下的重心（mm）。
 *
 * 四种基础几何体中，只有圆锥体的重心不在几何中心：
 * 圆锥体重心位于距底面 h/4 处，即局部坐标 y = -h/4。
 */
export function computeLocalCentroid(type: PrimitiveType, parameters: PrimitiveParameters): Vec3 {
  switch (type) {
    case 'box':
    case 'sphere':
    case 'cylinder':
      return [0, 0, 0];
    case 'cone': {
      const { height } = parameters as ConeParameters;
      return [0, -height / 4, 0];
    }
    default: {
      const exhaustive: never = type;
      throw new Error(`未支持的几何体类型：${String(exhaustive)}`);
    }
  }
}

/**
 * 计算世界坐标下的重心（mm）。
 *
 * 旋转顺序与视口保持一致（Three.js 默认 XYZ 内旋顺序：先绕 Z，再绕 Y，最后绕 X）。
 */
export function computeCentroid(
  type: PrimitiveType,
  parameters: PrimitiveParameters,
  transform: Transform3D = IDENTITY_TRANSFORM,
): Vec3 {
  const local = computeLocalCentroid(type, parameters);
  const scaled: Vec3 = [
    local[0] * transform.scale[0],
    local[1] * transform.scale[1],
    local[2] * transform.scale[2],
  ];
  const rotated = applyRotation(scaled, transform.rotation);
  return [
    rotated[0] + transform.position[0],
    rotated[1] + transform.position[1],
    rotated[2] + transform.position[2],
  ];
}

/** 按 Three.js 的 XYZ 内旋顺序旋转向量。 */
function applyRotation(vector: Vec3, rotationDeg: Vec3): Vec3 {
  const toRad = Math.PI / 180;
  const rx = rotationDeg[0] * toRad;
  const ry = rotationDeg[1] * toRad;
  const rz = rotationDeg[2] * toRad;

  let [x, y, z] = vector;

  const cosZ = Math.cos(rz);
  const sinZ = Math.sin(rz);
  [x, y] = [x * cosZ - y * sinZ, x * sinZ + y * cosZ];

  const cosY = Math.cos(ry);
  const sinY = Math.sin(ry);
  [x, z] = [x * cosY + z * sinY, -x * sinY + z * cosY];

  const cosX = Math.cos(rx);
  const sinX = Math.sin(rx);
  [y, z] = [y * cosX - z * sinX, y * sinX + z * cosX];

  return [x, y, z];
}

/**
 * 计算质量。
 *
 * 体积以 mm³ 给出，密度以 g/cm³ 给出，结果单位为克。
 * 调用方负责按工程质量单位换算显示。
 */
export function computeMass(volumeMm3: number, densityGCm3: number): number {
  if (!Number.isFinite(volumeMm3) || !Number.isFinite(densityGCm3)) {
    throw new Error('质量计算需要有限的体积与密度');
  }
  if (densityGCm3 <= 0) {
    throw new Error(`密度必须大于 0，当前为 ${densityGCm3}`);
  }
  // 1 cm³ = 1000 mm³
  return (volumeMm3 / 1000) * densityGCm3;
}
