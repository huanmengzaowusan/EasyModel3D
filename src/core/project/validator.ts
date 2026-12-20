/**
 * 工程文件校验器。
 *
 * 打开外部文件时必须先校验结构：字段缺失、类型错误、数值越界、
 * ID 重复都要给出明确错误，而不是让坏数据进入工程文档。
 * 本模块为纯函数，不依赖 Electron、React 与状态层，可独立单测。
 */

import type { BooleanOperation, FeatureType } from '../cad/types';
import { getPrimitiveSpec } from '../modeling/primitiveSpecs';
import { findBuiltInMaterial } from '../materials/library';
import { validateMaterial } from '../materials/validator';
import type { MaterialSnapshot } from '../materials/types';
import type { SketchPlane } from '../sketch/types';
import {
  MODEL_TREE_GROUPS,
  type LengthUnit,
  type MassUnit,
  type ModelObjectKind,
  type PrimitiveType,
} from '../types/document';

/** 校验结果。 */
export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

const LENGTH_UNITS: LengthUnit[] = ['mm', 'cm', 'm', 'in'];
const MASS_UNITS: MassUnit[] = ['kg', 'g', 't'];
const PRIMITIVE_TYPES: PrimitiveType[] = ['box', 'sphere', 'cylinder', 'cone'];

const KNOWN_KINDS: ModelObjectKind[] = MODEL_TREE_GROUPS.flatMap((group) => group.kinds);

/** 草图所在平面。 */
const SKETCH_PLANES: SketchPlane[] = ['xy', 'xz', 'yz'];

/** 草图几何实体类型。 */
const SKETCH_ENTITY_KINDS = ['line', 'circle', 'rectangle'];

/** 特征类型。 */
const FEATURE_TYPES: FeatureType[] = ['extrude', 'revolve'];

/** 布尔运算类型。 */
const BOOLEAN_OPERATIONS: BooleanOperation[] = ['union', 'difference', 'intersection'];

/** 判断是否为普通对象（排除 null 与数组）。 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateTransform(value: unknown, label: string, errors: string[]): void {
  if (!isPlainObject(value)) {
    errors.push(`${label}：transform 必须是对象`);
    return;
  }
  for (const key of ['position', 'rotation', 'scale'] as const) {
    const vector = value[key];
    if (!Array.isArray(vector) || vector.length !== 3) {
      errors.push(`${label}：transform.${key} 必须是长度为 3 的数组`);
      continue;
    }
    vector.forEach((item, index) => {
      if (typeof item !== 'number' || !Number.isFinite(item)) {
        errors.push(`${label}：transform.${key}[${index}] 必须是有限数字`);
      }
    });
  }
  const scale = value['scale'];
  if (
    Array.isArray(scale) &&
    scale.every((item) => typeof item === 'number' && Number.isFinite(item))
  ) {
    if (scale.some((item) => Math.abs(item) < 0.01 || Math.abs(item) > 1000)) {
      errors.push(`${label}：transform.scale 各项的绝对值必须在 0.01 ~ 1000 之间`);
    }
  }
}

function validatePrimitiveParameters(
  type: PrimitiveType,
  value: unknown,
  label: string,
  errors: string[],
): void {
  const spec = getPrimitiveSpec(type);
  if (!isPlainObject(value)) {
    errors.push(`${label}：parameters 必须是对象`);
    return;
  }
  for (const parameter of spec.parameters) {
    const raw = value[parameter.key];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      errors.push(`${label}：缺少参数「${parameter.label}」或其不是有限数字`);
      continue;
    }
    if (raw < parameter.min || raw > parameter.max) {
      errors.push(
        `${label}：参数「${parameter.label}」必须在 ${parameter.min} ~ ${parameter.max} mm 之间，当前为 ${raw}`,
      );
    }
  }
}

/** 校验草图平面坐标。 */
function validateSketchPoint(value: unknown, label: string, errors: string[]): void {
  if (!isPlainObject(value)) {
    errors.push(`${label} 必须是包含 x / y 的对象`);
    return;
  }
  for (const key of ['x', 'y']) {
    const item = value[key];
    if (typeof item !== 'number' || !Number.isFinite(item)) {
      errors.push(`${label}.${key} 必须是有限数字`);
    }
  }
}

/** 校验单个草图实体。 */
function validateSketchEntity(value: unknown, label: string, errors: string[]): void {
  if (!isPlainObject(value)) {
    errors.push(`${label}：草图实体必须是对象`);
    return;
  }
  const kind = value['kind'];
  if (typeof kind !== 'string' || !SKETCH_ENTITY_KINDS.includes(kind)) {
    errors.push(`${label}：kind 必须是 ${SKETCH_ENTITY_KINDS.join(' / ')} 之一`);
    return;
  }
  if (typeof value['id'] !== 'string' || value['id'].trim() === '') {
    errors.push(`${label}：id 必须是非空字符串`);
  }
  switch (kind) {
    case 'line':
      validateSketchPoint(value['start'], `${label}.start`, errors);
      validateSketchPoint(value['end'], `${label}.end`, errors);
      break;
    case 'circle': {
      validateSketchPoint(value['center'], `${label}.center`, errors);
      const radius = value['radius'];
      if (typeof radius !== 'number' || !Number.isFinite(radius) || radius <= 0) {
        errors.push(`${label}：radius 必须是大于 0 的有限数字`);
      }
      break;
    }
    case 'rectangle': {
      validateSketchPoint(value['corner'], `${label}.corner`, errors);
      for (const key of ['width', 'height']) {
        const size = value[key];
        if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) {
          errors.push(`${label}：${key} 必须是大于 0 的有限数字`);
        }
      }
      break;
    }
  }
}

/** 校验草图数据（几何实体与约束）。 */
function validateSketchData(value: unknown, label: string, errors: string[]): void {
  if (!isPlainObject(value)) {
    errors.push(`${label}：sketch 必须是对象`);
    return;
  }
  const plane = value['plane'];
  if (typeof plane !== 'string' || !SKETCH_PLANES.includes(plane as SketchPlane)) {
    errors.push(`${label}：sketch.plane 必须是 ${SKETCH_PLANES.join(' / ')} 之一`);
  }
  const entities = value['entities'];
  if (!Array.isArray(entities)) {
    errors.push(`${label}：sketch.entities 必须是数组`);
  } else {
    entities.forEach((entity, index) =>
      validateSketchEntity(entity, `${label}.entities[${index}]`, errors),
    );
  }
  const constraints = value['constraints'];
  if (!Array.isArray(constraints)) {
    errors.push(`${label}：sketch.constraints 必须是数组`);
  } else {
    constraints.forEach((constraint, index) => {
      const constraintLabel = `${label}.constraints[${index}]`;
      if (!isPlainObject(constraint)) {
        errors.push(`${constraintLabel}：约束必须是对象`);
        return;
      }
      if (typeof constraint['kind'] !== 'string' || constraint['kind'].trim() === '') {
        errors.push(`${constraintLabel}：kind 必须是非空字符串`);
      }
      if (!Array.isArray(constraint['entities'])) {
        errors.push(`${constraintLabel}：entities 必须是数组`);
      }
    });
  }
}

/** 校验特征定义（类型与依赖的草图）。 */
function validateFeatureDefinition(value: unknown, label: string, errors: string[]): void {
  if (!isPlainObject(value)) {
    errors.push(`${label}：feature 必须是对象`);
    return;
  }
  const type = value['type'];
  if (typeof type !== 'string' || !FEATURE_TYPES.includes(type as FeatureType)) {
    errors.push(`${label}：feature.type 必须是 ${FEATURE_TYPES.join(' / ')} 之一`);
  }
  const sketchId = value['sketchId'];
  if (typeof sketchId !== 'string' || sketchId.trim() === '') {
    errors.push(`${label}：feature.sketchId 必须是非空字符串`);
  }
  const axis = value['axis'];
  if (axis !== undefined) {
    if (!isPlainObject(axis)) {
      errors.push(`${label}：feature.axis 必须是对象`);
      return;
    }
    for (const key of ['point', 'direction'] as const) {
      const vector = axis[key];
      if (!Array.isArray(vector) || vector.length !== 3) {
        errors.push(`${label}：feature.axis.${key} 必须是长度为 3 的数组`);
        continue;
      }
      vector.forEach((item, index) => {
        if (typeof item !== 'number' || !Number.isFinite(item)) {
          errors.push(`${label}：feature.axis.${key}[${index}] 必须是有限数字`);
        }
      });
    }
    const direction = axis['direction'];
    if (
      Array.isArray(direction) &&
      direction.every((item) => typeof item === 'number' && Number.isFinite(item)) &&
      Math.hypot(direction[0], direction[1], direction[2]) === 0
    ) {
      errors.push(`${label}：feature.axis.direction 不能是零向量`);
    }
  }
}

/** 校验实体来源（布尔运算或 STEP 导入）。 */
function validateSolidSource(value: unknown, label: string, errors: string[]): void {
  if (!isPlainObject(value)) {
    errors.push(`${label}：solid 必须是对象`);
    return;
  }
  const type = value['type'];
  if (type === 'boolean') {
    const operation = value['operation'];
    if (
      typeof operation !== 'string' ||
      !BOOLEAN_OPERATIONS.includes(operation as BooleanOperation)
    ) {
      errors.push(`${label}：solid.operation 必须是 ${BOOLEAN_OPERATIONS.join(' / ')} 之一`);
    }
    for (const key of ['firstObjectId', 'secondObjectId']) {
      const id = value[key];
      if (typeof id !== 'string' || id.trim() === '') {
        errors.push(`${label}：solid.${key} 必须是非空字符串`);
      }
    }
    return;
  }
  if (type === 'imported') {
    const step = value['step'];
    if (typeof step !== 'string' || step.trim() === '') {
      errors.push(`${label}：solid.step 必须是非空字符串`);
    }
    const fileName = value['fileName'];
    if (fileName !== undefined && (typeof fileName !== 'string' || fileName.trim() === '')) {
      errors.push(`${label}：solid.fileName 必须是非空字符串`);
    }
    const solidIndex = value['solidIndex'];
    if (
      solidIndex !== undefined &&
      (typeof solidIndex !== 'number' || !Number.isInteger(solidIndex) || solidIndex < 0)
    ) {
      errors.push(`${label}：solid.solidIndex 必须是大于等于 0 的整数`);
    }
    return;
  }
  errors.push(`${label}：solid.type 必须是 boolean / imported 之一`);
}

function validateObject(
  value: unknown,
  index: number,
  errors: string[],
  seenIds: Set<string>,
): void {
  const label = `objects[${index}]`;
  if (!isPlainObject(value)) {
    errors.push(`${label}：模型对象必须是对象`);
    return;
  }

  const id = value['id'];
  if (typeof id !== 'string' || id.trim() === '') {
    errors.push(`${label}：id 必须是非空字符串`);
  } else if (seenIds.has(id)) {
    errors.push(`${label}：id「${id}」重复，模型对象 ID 必须唯一`);
  } else {
    seenIds.add(id);
  }

  const name = value['name'];
  if (typeof name !== 'string' || name.trim() === '') {
    errors.push(`${label}：name 必须是非空字符串`);
  }

  const kind = value['kind'];
  if (typeof kind !== 'string' || !KNOWN_KINDS.includes(kind as ModelObjectKind)) {
    errors.push(`${label}：kind 必须是 ${KNOWN_KINDS.join(' / ')} 之一`);
  }

  const materialId = value['materialId'];
  if (materialId !== null && materialId !== undefined && typeof materialId !== 'string') {
    errors.push(`${label}：materialId 必须是字符串或 null`);
  }

  if (typeof value['visible'] !== 'boolean') {
    errors.push(`${label}：visible 必须是布尔值`);
  }

  validateTransform(value['transform'], label, errors);

  if (kind === 'primitive') {
    const primitiveType = value['primitiveType'];
    if (
      typeof primitiveType !== 'string' ||
      !PRIMITIVE_TYPES.includes(primitiveType as PrimitiveType)
    ) {
      errors.push(`${label}：primitiveType 必须是 ${PRIMITIVE_TYPES.join(' / ')} 之一`);
    } else {
      validatePrimitiveParameters(
        primitiveType as PrimitiveType,
        value['parameters'],
        label,
        errors,
      );
    }
    return;
  }

  // 阶段 8：草图 / 特征 / 实体。
  if (kind === 'sketch') {
    validateSketchData(value['sketch'], label, errors);
    return;
  }
  if (kind === 'feature') {
    validateFeatureDefinition(value['feature'], label, errors);
    return;
  }
  if (kind === 'solid') {
    validateSolidSource(value['solid'], label, errors);
  }
}

/**
 * 校验工程文件内容。
 *
 * 只做结构与数值合法性检查，不负责版本迁移；
 * 迁移应在校验之前由 `migrateProjectFile` 完成。
 */
export function validateProjectFile(value: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isPlainObject(value)) {
    return { ok: false, errors: ['工程文件根节点必须是 JSON 对象'], warnings };
  }

  const manifest = value['manifest'];
  if (!isPlainObject(manifest)) {
    errors.push('缺少 manifest 元信息');
  } else {
    const manifestVersion = manifest['schemaVersion'];
    if (typeof manifestVersion !== 'string' || manifestVersion.trim() === '') {
      errors.push('manifest.schemaVersion 必须是非空字符串');
    }
    const format = manifest['format'];
    if (typeof format !== 'string' || format.trim() === '') {
      errors.push('manifest.format 必须是非空字符串');
    } else if (format !== 'em3d') {
      warnings.push(`manifest.format 为「${format}」，与当前格式「em3d」不一致`);
    }
  }

  const document = value['document'];
  if (!isPlainObject(document)) {
    errors.push('缺少 document 工程文档');
    return { ok: false, errors, warnings };
  }

  const documentVersion = document['schemaVersion'];
  if (typeof documentVersion !== 'string' || documentVersion.trim() === '') {
    errors.push('document.schemaVersion 必须是非空字符串');
  }

  const projectId = document['projectId'];
  if (typeof projectId !== 'string' || projectId.trim() === '') {
    errors.push('document.projectId 必须是非空字符串');
  }

  const name = document['name'];
  if (typeof name !== 'string' || name.trim() === '') {
    errors.push('document.name 必须是非空字符串');
  }

  const lengthUnit = document['lengthUnit'];
  if (typeof lengthUnit !== 'string' || !LENGTH_UNITS.includes(lengthUnit as LengthUnit)) {
    errors.push(`document.lengthUnit 必须是 ${LENGTH_UNITS.join(' / ')} 之一`);
  }

  const massUnit = document['massUnit'];
  if (typeof massUnit !== 'string' || !MASS_UNITS.includes(massUnit as MassUnit)) {
    errors.push(`document.massUnit 必须是 ${MASS_UNITS.join(' / ')} 之一`);
  }

  const objects = document['objects'];
  const snapshotIds = new Set<string>();
  if (!Array.isArray(objects)) {
    errors.push('document.objects 必须是数组');
  } else {
    const seenIds = new Set<string>();
    objects.forEach((object, index) => validateObject(object, index, errors, seenIds));
  }

  // 阶段 7：材料快照段是可选的，但存在时必须逐条合法。
  const materials = document['materials'];
  if (materials !== undefined && materials !== null) {
    if (!Array.isArray(materials)) {
      errors.push('document.materials 必须是数组');
    } else {
      materials.forEach((entry, index) => {
        const result = validateMaterial(entry, `materials[${index}]`);
        errors.push(...result.errors);
        warnings.push(...result.warnings);
        if (result.ok) {
          const material = entry as MaterialSnapshot;
          if (snapshotIds.has(material.id)) {
            errors.push(`materials[${index}]：材料快照 id「${material.id}」重复`);
          }
          snapshotIds.add(material.id);
        }
      });
    }
  }

  // 阶段 8：特征与实体引用的来源对象必须存在，否则无法重新求值。
  if (Array.isArray(objects)) {
    const objectIds = new Set<string>();
    for (const object of objects) {
      if (isPlainObject(object) && typeof object['id'] === 'string') {
        objectIds.add(object['id']);
      }
    }
    for (const object of objects) {
      if (!isPlainObject(object)) {
        continue;
      }
      const label = `对象「${String(object['name'] ?? object['id'])}」`;
      if (object['kind'] === 'feature') {
        const feature = object['feature'];
        if (
          isPlainObject(feature) &&
          typeof feature['sketchId'] === 'string' &&
          !objectIds.has(feature['sketchId'])
        ) {
          warnings.push(`${label}引用的草图「${feature['sketchId']}」不存在，特征无法重新求值`);
        }
      }
      if (object['kind'] === 'solid') {
        const solid = object['solid'];
        if (isPlainObject(solid) && solid['type'] === 'boolean') {
          for (const key of ['firstObjectId', 'secondObjectId']) {
            const id = solid[key];
            if (typeof id === 'string' && !objectIds.has(id)) {
              warnings.push(`${label}的布尔来源对象「${id}」不存在，实体无法重新求值`);
            }
          }
        }
      }
    }
  }

  // 对象引用的材料必须能在快照或内置材料库中找到，否则质量无法计算。
  if (Array.isArray(objects)) {
    for (const object of objects) {
      if (!isPlainObject(object)) {
        continue;
      }
      const materialId = object['materialId'];
      if (typeof materialId !== 'string' || materialId === '') {
        continue;
      }
      if (snapshotIds.has(materialId) || findBuiltInMaterial(materialId)) {
        continue;
      }
      warnings.push(
        `对象「${String(object['name'] ?? object['id'])}」引用的材料「${materialId}」在材料快照与内置材料库中都不存在，质量无法计算`,
      );
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}
