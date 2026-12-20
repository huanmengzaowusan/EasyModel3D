/**
 * 仿真前处理核心类型（核心领域层，阶段 9）。
 *
 * 单位约定（与内核 mm 几何一致，全链路禁止隐式换算）：
 * - 坐标 / 尺寸：mm
 * - 力：N
 * - 压力：MPa（= N/mm²）
 *
 * 本模块只描述数据形状，不含逻辑；依赖它的解析、质量与校验
 * 均为可独立单测的纯函数。
 */

import type { Vec3 } from '../types/document';

/** 网格生成设置。 */
export interface MeshSettings {
  /** 目标单元尺寸（mm），gmsh Mesh.MeshSizeMax。 */
  elementSize: number;
}

/** 网格面组：按 gmsh 几何面实体 tag 分组的表面三角形。 */
export interface MeshSurfaceGroup {
  /** gmsh 表面实体 tag（MSH 2.2 元素的第二个 tag）。 */
  entityTag: number;
  /**
   * 组内三角形编号列表，指向 `surfaceTriangles` 的三角形序号
   * （三角形 i 占用顶点索引 surfaceTriangles[3i] ~ surfaceTriangles[3i + 2]）。
   */
  triangleIndices: number[];
}

/** 网格质量摘要（线性四面体 Tet4）。 */
export interface MeshQualitySummary {
  /** 四面体单元数量。 */
  tetCount: number;
  /** 节点数量。 */
  nodeCount: number;
  /** 最小单元体积（mm³，带符号）。 */
  minVolume: number;
  /** 最大单元体积（mm³，带符号）。 */
  maxVolume: number;
  /** 负体积（翻转）单元数量。 */
  negativeVolumeCount: number;
  /** 最小长宽比（最长边 / 最短边）。 */
  minAspectRatio: number;
  /** 最大长宽比。 */
  maxAspectRatio: number;
  /** 平均长宽比。 */
  meanAspectRatio: number;
  /** 网格化体积（四面体带符号体积之和，近似值，mm³）。 */
  meshVolume: number;
}

/**
 * 网格数据（JSON 可序列化，随网格对象保存在工程内）。
 *
 * 数组使用普通 number[] 而不是 TypedArray，保证 .em3d（JSON）往返无损；
 * 渲染时按需转换为 TypedArray。
 */
export interface MeshData {
  /** 网格来源对象 ID（primitive / feature / solid）。 */
  sourceObjectId: string;
  /** 生成时的源对象签名（cad/signature），签名变化说明网格已过期。 */
  sourceSignature: string;
  /** 生成设置。 */
  settings: MeshSettings;
  /** 节点坐标，x,y,z 交错（mm）。 */
  nodes: number[];
  nodeCount: number;
  /** 四面体节点索引，每 4 个一个单元（Tet4）。 */
  tets: number[];
  tetCount: number;
  /** 表面三角形顶点索引，每 3 个一个三角形。 */
  surfaceTriangles: number[];
  /** 表面三角形数量。 */
  surfaceTriangleCount: number;
  /** 表面面组（BC / 载荷的施加目标）。 */
  surfaceGroups: MeshSurfaceGroup[];
  /** 质量摘要。 */
  quality: MeshQualitySummary;
  /** 生成器标识（例如 "Gmsh 4.13.1"），结果来源可追溯。 */
  generator: string;
}

/** 固定约束：所选面组的自由度完全固定。 */
export interface FixedSupport {
  id: string;
  kind: 'fixed-support';
  /** 施加的面组实体 tag 列表。 */
  faceGroupEntityTags: number[];
}

/** 集中力载荷（合力作用在所选面组上）。 */
export interface ForceLoad {
  id: string;
  kind: 'force';
  /** 施加的面组实体 tag 列表。 */
  faceGroupEntityTags: number[];
  /** 力向量分量（N）。 */
  components: Vec3;
}

/** 压力载荷：沿表面内法向压入，正值表示压力（MPa）。 */
export interface PressureLoad {
  id: string;
  kind: 'pressure';
  /** 施加的面组实体 tag 列表。 */
  faceGroupEntityTags: number[];
  /** 压力值（MPa），必须大于 0。 */
  value: number;
}

export type BoundaryCondition = FixedSupport;
export type Load = ForceLoad | PressureLoad;

/** 支持的边界条件类型白名单：未知类型必须报错，不允许静默忽略。 */
export const BOUNDARY_CONDITION_KINDS = ['fixed-support'] as const;

/** 支持的载荷类型白名单。 */
export const LOAD_KINDS = ['force', 'pressure'] as const;

/** 分析工况（阶段 9 为工程级单工况）。 */
export interface SimulationCase {
  id: string;
  name: string;
  /** 使用的网格对象 ID。 */
  meshObjectId: string;
  boundaryConditions: BoundaryCondition[];
  loads: Load[];
}

/** 创建默认网格设置。 */
export function createMeshSettings(elementSize: number): MeshSettings {
  return { elementSize };
}

/** 判断边界条件类型是否受支持。 */
export function isKnownBoundaryConditionKind(kind: string): boolean {
  return (BOUNDARY_CONDITION_KINDS as readonly string[]).includes(kind);
}

/** 判断载荷类型是否受支持。 */
export function isKnownLoadKind(kind: string): boolean {
  return (LOAD_KINDS as readonly string[]).includes(kind);
}
