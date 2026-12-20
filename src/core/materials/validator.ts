/**
 * 材料数据校验（核心领域层，纯函数）。
 *
 * 材料库是用户可编辑的数据文件，因此必须在读取时逐条校验：
 * 密度为 0、弹性模量写成 GPa、来源为空等问题必须当场暴露，
 * 不能把坏数据带进质量计算。
 */

import {
  MATERIAL_CATEGORIES,
  MATERIAL_CATEGORY_LABELS,
  type Material,
  type MaterialCategory,
  type MaterialLibraryData,
  type MaterialProperties,
} from './types';

/** 密度允许范围（g/cm³）：覆盖从泡沫塑料到锇的常见工程材料。 */
export const MIN_DENSITY = 0.05;
export const MAX_DENSITY = 30;

/** 弹性模量允许范围（MPa）。 */
export const MIN_ELASTIC_MODULUS = 50;
export const MAX_ELASTIC_MODULUS = 800_000;

/** 泊松比允许范围。 */
export const MIN_POISSON_RATIO = -1;
export const MAX_POISSON_RATIO = 0.5;

/** 屈服强度允许范围（MPa）。 */
export const MAX_YIELD_STRENGTH = 5000;

/** 导热系数允许范围（W/(m·K)）。 */
export const MAX_THERMAL_CONDUCTIVITY = 5000;

/** 校验结果。 */
export interface MaterialValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkFiniteNumber(value: unknown, label: string, errors: string[]): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    errors.push(`${label} 必须是有限数字`);
    return false;
  }
  return true;
}

/** 校验单个材料的物性参数。 */
export function validateMaterialProperties(
  value: unknown,
  label: string,
  errors: string[],
): value is MaterialProperties {
  if (!isPlainObject(value)) {
    errors.push(`${label}：properties 必须是对象`);
    return false;
  }

  const density = value['density'];
  if (checkFiniteNumber(density, `${label}：密度`, errors)) {
    if (density <= 0) {
      errors.push(`${label}：密度必须大于 0`);
    } else if (density < MIN_DENSITY || density > MAX_DENSITY) {
      errors.push(
        `${label}：密度 ${density} g/cm³ 超出合理范围 ${MIN_DENSITY} ~ ${MAX_DENSITY} g/cm³，请确认单位是否为 g/cm³`,
      );
    }
  }

  const elasticModulus = value['elasticModulus'];
  if (elasticModulus !== undefined) {
    if (checkFiniteNumber(elasticModulus, `${label}：弹性模量`, errors)) {
      if (elasticModulus < MIN_ELASTIC_MODULUS || elasticModulus > MAX_ELASTIC_MODULUS) {
        errors.push(
          `${label}：弹性模量 ${elasticModulus} MPa 超出合理范围 ${MIN_ELASTIC_MODULUS} ~ ${MAX_ELASTIC_MODULUS} MPa，请确认单位是否为 MPa`,
        );
      }
    }
  }

  const poissonRatio = value['poissonRatio'];
  if (poissonRatio !== undefined) {
    if (checkFiniteNumber(poissonRatio, `${label}：泊松比`, errors)) {
      if (poissonRatio < MIN_POISSON_RATIO || poissonRatio > MAX_POISSON_RATIO) {
        errors.push(
          `${label}：泊松比 ${poissonRatio} 超出合理范围 ${MIN_POISSON_RATIO} ~ ${MAX_POISSON_RATIO}`,
        );
      }
    }
  }

  const yieldStrength = value['yieldStrength'];
  if (yieldStrength !== undefined) {
    if (checkFiniteNumber(yieldStrength, `${label}：屈服强度`, errors)) {
      if (yieldStrength < 0 || yieldStrength > MAX_YIELD_STRENGTH) {
        errors.push(
          `${label}：屈服强度 ${yieldStrength} MPa 超出合理范围 0 ~ ${MAX_YIELD_STRENGTH} MPa`,
        );
      }
    }
  }

  const thermalConductivity = value['thermalConductivity'];
  if (thermalConductivity !== undefined) {
    if (checkFiniteNumber(thermalConductivity, `${label}：导热系数`, errors)) {
      if (thermalConductivity < 0 || thermalConductivity > MAX_THERMAL_CONDUCTIVITY) {
        errors.push(
          `${label}：导热系数 ${thermalConductivity} W/(m·K) 超出合理范围 0 ~ ${MAX_THERMAL_CONDUCTIVITY}`,
        );
      }
    }
  }

  return errors.length === 0;
}

/**
 * 校验单个材料。
 *
 * 缺失来源或适用范围的材料会被拒绝：没有来源的参数无法追溯，
 * 没有适用范围的参数会被误用到不相干的工况上。
 */
export function validateMaterial(value: unknown, label = '材料'): MaterialValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isPlainObject(value)) {
    return { ok: false, errors: [`${label} 必须是对象`], warnings };
  }

  const id = value['id'];
  if (typeof id !== 'string' || id.trim() === '') {
    errors.push(`${label}：id 必须是非空字符串`);
  }

  const name = value['name'];
  if (typeof name !== 'string' || name.trim() === '') {
    errors.push(`${label}：name 必须是非空字符串`);
  }

  const grade = value['grade'];
  if (typeof grade !== 'string' || grade.trim() === '') {
    errors.push(`${label}：grade（牌号）必须是非空字符串`);
  }

  const category = value['category'];
  if (typeof category !== 'string' || !MATERIAL_CATEGORIES.includes(category as MaterialCategory)) {
    errors.push(
      `${label}：category 必须是 ${MATERIAL_CATEGORIES.map(
        (item) => `${item}(${MATERIAL_CATEGORY_LABELS[item]})`,
      ).join(' / ')} 之一`,
    );
  }

  validateMaterialProperties(value['properties'], label, errors);

  const source = value['source'];
  if (typeof source !== 'string' || source.trim() === '') {
    errors.push(`${label}：source（数据来源）必须是非空字符串，材料参数必须可追溯`);
  }

  const scope = value['scope'];
  if (typeof scope !== 'string' || scope.trim() === '') {
    errors.push(`${label}：scope（适用范围）必须是非空字符串`);
  }

  const notes = value['notes'];
  if (notes !== undefined && typeof notes !== 'string') {
    errors.push(`${label}：notes 必须是字符串`);
  }

  return { ok: errors.length === 0, errors, warnings };
}

/** 材料库校验结果。 */
export interface MaterialLibraryValidation extends MaterialValidation {
  /** 校验通过时的材料库数据。 */
  library?: MaterialLibraryData;
}

/**
 * 校验材料库整体结构。
 *
 * 除逐条校验材料外，还检查 ID 唯一性：
 * ID 重复会导致两个不同牌号互相覆盖，必须当场报错。
 */
export function validateMaterialLibrary(value: unknown): MaterialLibraryValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isPlainObject(value)) {
    return { ok: false, errors: ['材料库根节点必须是对象'], warnings };
  }

  const schemaVersion = value['schemaVersion'];
  if (typeof schemaVersion !== 'string' || schemaVersion.trim() === '') {
    errors.push('材料库：schemaVersion 必须是非空字符串');
  }

  const materials = value['materials'];
  if (!Array.isArray(materials)) {
    errors.push('材料库：materials 必须是数组');
    return { ok: false, errors, warnings };
  }

  const seenIds = new Set<string>();
  const validated: Material[] = [];

  materials.forEach((entry, index) => {
    const label = `materials[${index}]`;
    const result = validateMaterial(entry, label);
    errors.push(...result.errors);
    warnings.push(...result.warnings);
    if (!result.ok) {
      return;
    }
    const material = entry as Material;
    if (seenIds.has(material.id)) {
      errors.push(`${label}：id「${material.id}」重复，材料 ID 必须唯一`);
      return;
    }
    seenIds.add(material.id);
    validated.push(material);
  });

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }

  return {
    ok: true,
    errors: [],
    warnings,
    library: { schemaVersion: schemaVersion as string, materials: validated },
  };
}
