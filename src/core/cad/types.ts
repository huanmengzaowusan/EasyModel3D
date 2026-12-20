/**
 * 参数化 CAD 领域类型（核心领域层）。
 *
 * 本模块只描述「对象是如何生成的」，不涉及任何几何内核 API：
 * - 特征（feature）：由草图加参数生成实体；
 * - 实体（solid）：由布尔运算或 STEP 导入得到。
 *
 * 两者都记录生成配方，参数变化后可以重新求值，
 * 这正是「参数依赖更新机制」的数据基础。
 */

import type { Vec3 } from '../types/document';

/** 布尔运算类型。 */
export type BooleanOperation = 'union' | 'difference' | 'intersection';

/** 布尔运算的展示名称。 */
export const BOOLEAN_OPERATION_LABELS: Record<BooleanOperation, string> = {
  union: '并集',
  difference: '差集',
  intersection: '交集',
};

/** 特征类型。 */
export type FeatureType = 'extrude' | 'revolve';

/** 特征类型的展示名称。 */
export const FEATURE_TYPE_LABELS: Record<FeatureType, string> = {
  extrude: '拉伸',
  revolve: '旋转',
};

/** 旋转轴。 */
export interface FeatureAxis {
  /** 轴上一点（世界坐标，mm）。 */
  point: Vec3;
  /** 轴方向。 */
  direction: Vec3;
}

/** 特征定义：引用一张草图并说明特征类型。 */
export interface FeatureDefinition {
  type: FeatureType;
  /** 依赖的草图对象 ID。 */
  sketchId: string;
  /** 旋转轴（仅旋转特征使用）。 */
  axis?: FeatureAxis;
}

/**
 * 实体来源。
 *
 * - boolean：由两个已有实体做布尔运算得到；
 * - imported：由 STEP 文件导入，保存标准交换文本以便重新载入。
 */
export type SolidSource =
  | {
      type: 'boolean';
      operation: BooleanOperation;
      /** 第一个运算对象 ID。 */
      firstObjectId: string;
      /** 第二个运算对象 ID。 */
      secondObjectId: string;
    }
  | {
      type: 'imported';
      /** STEP 文本（标准交换格式，重新载入时据此重建实体）。 */
      step: string;
      /** 来源文件名，仅用于显示。 */
      fileName: string;
      /**
       * 该对象对应 STEP 文件中的第几个实体（从 0 开始）。
       * 一个 STEP 文件可能包含多个实体，每个对象只取自己那一个。
       * 旧工程文件没有此字段，按第 0 个实体处理。
       */
      solidIndex?: number;
    };
