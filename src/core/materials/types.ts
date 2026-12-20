/**
 * 材料数据结构（核心领域层）。
 *
 * 约定：
 * - 每个物性值都必须带单位，物理量与单位的对应关系由 MATERIAL_PROPERTY_UNITS 统一声明；
 * - 每种材料都必须写明数据来源（source）与适用范围（scope）；
 * - 不同牌号必须使用各自的参数，不得共用一套未经说明的数据。
 */

/** 材料类别。 */
export const MATERIAL_CATEGORIES = ['metal', 'plastic', 'wood', 'ceramic', 'composite'] as const;

export type MaterialCategory = (typeof MATERIAL_CATEGORIES)[number];

/** 材料类别的中文名称。 */
export const MATERIAL_CATEGORY_LABELS: Record<MaterialCategory, string> = {
  metal: '金属',
  plastic: '塑料',
  wood: '木材',
  ceramic: '陶瓷与玻璃',
  composite: '复合材料',
};

/** 物性值与单位的对应关系。 */
export const MATERIAL_PROPERTY_UNITS = {
  /** 密度。 */
  density: 'g/cm³',
  /** 弹性模量。 */
  elasticModulus: 'MPa',
  /** 泊松比。 */
  poissonRatio: '-',
  /** 屈服强度 / 规定塑性延伸强度。 */
  yieldStrength: 'MPa',
  /** 导热系数。 */
  thermalConductivity: 'W/(m·K)',
} as const;

/** 材料物性集合。 */
export interface MaterialProperties {
  /** 密度，g/cm³。质量计算的依据。 */
  density: number;
  /** 弹性模量，MPa；缺省表示该材料暂不参与静力学分析。 */
  elasticModulus?: number;
  /** 泊松比，无量纲。 */
  poissonRatio?: number;
  /** 屈服强度 / 规定塑性延伸强度，MPa。 */
  yieldStrength?: number;
  /** 导热系数，W/(m·K)。 */
  thermalConductivity?: number;
}

/** 一种材料。 */
export interface Material {
  /** 稳定唯一 ID。 */
  id: string;
  /** 中文名称，如「碳素结构钢」。 */
  name: string;
  /** 牌号，如 Q235、6061-T6。 */
  grade: string;
  /** 类别。 */
  category: MaterialCategory;
  /** 物性参数。 */
  properties: MaterialProperties;
  /** 数据来源：标准号、手册章节或典型值说明。 */
  source: string;
  /** 适用范围与限制条件。 */
  scope: string;
  /** 补充说明。 */
  notes?: string;
}

/**
 * 工程文件中的材料快照。
 *
 * 保存工程时把实际用到的材料完整写入文件，使工程自包含：
 * 即使用户本机的材料库发生变化，重新打开工程仍能得到当时的结果。
 */
export type MaterialSnapshot = Material;

/** 材料库文件结构。 */
export interface MaterialLibraryData {
  /** 材料库版本号。 */
  schemaVersion: string;
  /** 材料列表。 */
  materials: Material[];
}
