/**
 * 对象求值签名（核心领域层，纯函数）。
 *
 * 签名描述「这个对象当前应该长成什么样」：
 * - 自身参数变化 → 签名变化；
 * - 依赖对象（草图、布尔运算的来源）变化 → 签名变化。
 *
 * 几何服务据此判断是否需要重新求值，
 * 这就是参数化 CAD 的「参数依赖更新机制」的数据基础。
 */

import type { ModelObject } from '../types/document';

/** 哈希缓存：STEP 文本较大，重复计算会拖慢界面刷新。 */
const hashCache = new Map<string, string>();

/** 计算字符串的短哈希（用于体积较大的 STEP 文本）。 */
export function hashText(text: string): string {
  const cached = hashCache.get(text);
  if (cached !== undefined) {
    return cached;
  }
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const result = hash.toString(16);
  hashCache.set(text, result);
  return result;
}

/** 依赖解析上下文。 */
interface SignatureContext {
  objects: Map<string, ModelObject>;
  /** 当前解析路径，用于检测循环依赖。 */
  stack: string[];
}

/**
 * 计算对象签名。
 *
 * 循环依赖（布尔运算互相引用）会返回 `cycle:<id>`，
 * 不会无限递归。
 */
export function computeObjectSignature(
  object: ModelObject,
  objects: ModelObject[],
): string {
  const context: SignatureContext = {
    objects: new Map(objects.map((item) => [item.id, item])),
    stack: [],
  };
  return signatureOf(object, context);
}

function signatureOf(object: ModelObject, context: SignatureContext): string {
  if (context.stack.includes(object.id)) {
    return `cycle:${object.id}`;
  }
  context.stack.push(object.id);
  try {
    const transform = JSON.stringify(object.transform);
    switch (object.kind) {
      case 'primitive':
        return `primitive:${object.primitiveType}:${JSON.stringify(object.parameters)}:${transform}`;
      case 'sketch':
        return `sketch:${JSON.stringify(object.sketch)}:${transform}`;
      case 'feature': {
        const sketch = context.objects.get(object.feature.sketchId);
        const sketchSignature = sketch ? signatureOf(sketch, context) : 'missing-sketch';
        const axisSignature = object.feature.axis
          ? JSON.stringify(object.feature.axis)
          : 'default-axis';
        return `feature:${object.feature.type}:${sketchSignature}:${JSON.stringify(
          object.parameters,
        )}:${axisSignature}:${transform}`;
      }
      case 'solid': {
        if (object.solid.type === 'boolean') {
          const first = context.objects.get(object.solid.firstObjectId);
          const second = context.objects.get(object.solid.secondObjectId);
          const firstSignature = first ? signatureOf(first, context) : 'missing-first';
          const secondSignature = second ? signatureOf(second, context) : 'missing-second';
          return `solid:boolean:${object.solid.operation}:${firstSignature}:${secondSignature}:${transform}`;
        }
        return `solid:imported:${hashText(object.solid.step)}:${object.solid.solidIndex ?? 0}:${transform}`;
      }
      default:
        return `mesh:${JSON.stringify(object.parameters)}:${transform}`;
    }
  } finally {
    context.stack.pop();
  }
}

/**
 * 列出依赖某个对象的全部对象 ID（直接依赖）。
 *
 * 用于「修改草图后哪些特征需要重算」这类提示。
 */
export function listDependents(objectId: string, objects: ModelObject[]): string[] {
  const dependents: string[] = [];
  for (const object of objects) {
    if (object.kind === 'feature' && object.feature.sketchId === objectId) {
      dependents.push(object.id);
      continue;
    }
    if (
      object.kind === 'solid' &&
      object.solid.type === 'boolean' &&
      (object.solid.firstObjectId === objectId || object.solid.secondObjectId === objectId)
    ) {
      dependents.push(object.id);
    }
  }
  return dependents;
}
