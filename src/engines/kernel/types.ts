/**
 * 几何内核适配层的公共类型（计算引擎层）。
 *
 * 本模块只描述「内核能做什么」，不暴露任何 OpenCascade 细节：
 * 上层服务只依赖这些类型，因此更换几何内核不需要改动界面与应用服务。
 */

import type { Transform3D, Vec3 } from '../../core/types/document';

/** 内核运行状态。 */
export type KernelStatus = 'idle' | 'loading' | 'ready' | 'failed';

/** 内核错误分类，调用方可据此决定提示与降级策略。 */
export type KernelErrorCode =
  /** 内核尚未就绪（未加载或加载失败）。 */
  | 'NOT_READY'
  /** 输入参数非法。 */
  | 'INVALID_INPUT'
  /** 内核运算失败（布尔运算失败、形状非法等）。 */
  | 'OPERATION_FAILED'
  /** 当前内核不支持该操作。 */
  | 'UNSUPPORTED'
  /** 内核内部错误。 */
  | 'INTERNAL';

/** 可识别的内核错误。 */
export class GeometryKernelError extends Error {
  readonly code: KernelErrorCode;

  /** 补充说明，便于排查。 */
  readonly detail: string | undefined;

  constructor(code: KernelErrorCode, message: string, detail?: string) {
    super(message);
    this.name = 'GeometryKernelError';
    this.code = code;
    this.detail = detail;
  }
}

/** 内核错误的类型别名，便于在接口签名中引用。 */
export type KernelError = GeometryKernelError;

/**
 * 内核操作结果。
 *
 * 内核调用一律返回结果对象而不是抛异常：
 * 界面必须能拿到明确失败原因，而不是静默失败。
 */
export type KernelResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: GeometryKernelError };

/** 构造成功结果。 */
export function kernelOk<T>(value: T): KernelResult<T> {
  return { ok: true, value };
}

/** 构造失败结果。 */
export function kernelFail<T>(code: KernelErrorCode, message: string, detail?: string): KernelResult<T> {
  return { ok: false, error: new GeometryKernelError(code, message, detail) };
}

/** 形状类别。 */
export type KernelShapeKind = 'solid' | 'shell' | 'compound' | 'face' | 'other';

/**
 * 内核形状句柄。
 *
 * `native` 是内核实现的私有数据，只有内核适配器可以解释；
 * 上层只能把它当作不透明标识传递。
 */
export interface KernelShape {
  readonly id: string;
  readonly kind: KernelShapeKind;
  readonly native: unknown;
}

/** 三角网格数据，与 Three.js 无关。 */
export interface KernelMeshData {
  /** 顶点坐标（xyz 交错，mm）。 */
  positions: Float32Array;
  /** 顶点法线（xyz 交错）。 */
  normals: Float32Array;
  /** 三角形索引。 */
  indices: Uint32Array;
  /** 三角形数量。 */
  triangleCount: number;
  /** 顶点数量。 */
  vertexCount: number;
}

/** 精确 B-rep 几何量。 */
export interface KernelMeasurements {
  /** 体积（mm³）。 */
  volume: number;
  /** 表面积（mm²）。 */
  surfaceArea: number;
  /** 重心（世界坐标，mm）。 */
  centerOfMass: Vec3;
}

/** 内核支持的基础几何体类型。 */
export type KernelPrimitiveType = 'box' | 'sphere' | 'cylinder' | 'cone';

/** 基础几何体参数。 */
export interface KernelPrimitiveSpec {
  type: KernelPrimitiveType;
  /** 长方体宽（mm）。 */
  width?: number;
  /** 长方体高 / 圆柱高 / 圆锥高（mm）。 */
  height?: number;
  /** 长方体深（mm）。 */
  depth?: number;
  /** 球半径 / 圆柱半径 / 圆锥底半径（mm）。 */
  radius?: number;
}

/** 布尔运算类型。 */
export type KernelBooleanOperation = 'union' | 'difference' | 'intersection';

/** 闭合轮廓（按顺序排列的世界坐标顶点，mm）。 */
export interface KernelLoopProfile {
  kind: 'loop';
  points: Vec3[];
  /** 内轮廓（孔）：每个内轮廓也是一组世界坐标顶点。 */
  holes?: Vec3[][];
}

/** 圆形轮廓（用于拉伸成圆柱）。 */
export interface KernelCircleProfile {
  kind: 'circle';
  center: Vec3;
  /** 轮廓所在平面的法向轴。 */
  axis: 'x' | 'y' | 'z';
  radius: number;
}

export type KernelProfile = KernelLoopProfile | KernelCircleProfile;

/** 旋转轴。 */
export interface KernelAxis {
  /** 轴上一点（世界坐标，mm）。 */
  point: Vec3;
  /** 轴方向（不必归一化）。 */
  direction: Vec3;
}

/**
 * 几何内核能力接口。
 *
 * 具体实现（当前为 OpenCascade）不得泄漏到该接口之外：
 * 界面与用服务只通过 `GeometryKernelAdapter` 使用内核。
 */
export interface GeometryKernel {
  /** 内核标识与版本信息。 */
  readonly info: KernelInfo;
  /** 创建基础实体。 */
  createPrimitive(spec: KernelPrimitiveSpec): KernelResult<KernelShape>;
  /** 布尔运算。 */
  booleanOperation(
    operation: KernelBooleanOperation,
    first: KernelShape,
    second: KernelShape,
  ): KernelResult<KernelShape>;
  /** 拉伸轮廓生成实体。 */
  extrude(
    profile: KernelProfile,
    distance: number,
    direction: Vec3,
  ): KernelResult<KernelShape>;
  /** 旋转轮廓生成实体。 */
  revolve(
    profile: KernelProfile,
    axis: KernelAxis,
    angleDeg: number,
  ): KernelResult<KernelShape>;
  /** 对形状施加变换（位置 / 旋转 / 缩放）。 */
  transform(shape: KernelShape, transform: Transform3D): KernelResult<KernelShape>;
  /** 读取精确体积、表面积与重心。 */
  measure(shape: KernelShape): KernelResult<KernelMeasurements>;
  /** 生成显示用三角网格。 */
  tessellate(shape: KernelShape, deflection: number): KernelResult<KernelMeshData>;
  /** 导出为 STEP 文本。 */
  exportStep(shape: KernelShape): KernelResult<string>;
  /** 从 STEP 文本导入实体。 */
  importStep(text: string): KernelResult<KernelShape[]>;
  /** 释放内核资源。 */
  dispose(): void;
}

/** 内核信息。 */
export interface KernelInfo {
  /** 内核名称。 */
  name: string;
  /** 内核版本。 */
  version: string;
  /** 许可证标识。 */
  license: string;
}
