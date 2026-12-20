/**
 * 视口拾取（纯函数）。
 *
 * 把屏幕坐标换算为归一化设备坐标，再用射线求交找到命中的模型对象。
 * 不依赖 DOM 事件与渲染器，便于单元测试。
 */

import * as THREE from 'three';

/** 画布矩形，只需 left / top / width / height。 */
export interface ViewportRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** 归一化设备坐标（NDC，取值 -1 ~ 1）。 */
export interface NormalizedPointer {
  x: number;
  y: number;
}

/**
 * 把客户端坐标换算为归一化设备坐标。
 *
 * 画布尺寸无效（未布局或已隐藏）时返回 null，调用方应视为「没有命中」。
 */
export function toNormalizedPointer(
  clientX: number,
  clientY: number,
  rect: ViewportRect,
): NormalizedPointer | null {
  if (!Number.isFinite(rect.width) || !Number.isFinite(rect.height)) {
    return null;
  }
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  const x = ((clientX - rect.left) / rect.width) * 2 - 1;
  const y = -((clientY - rect.top) / rect.height) * 2 + 1;
  return { x, y };
}

/**
 * 射线拾取模型对象 ID。
 *
 * 候选对象需带有 userData.objectId；未命中或候选为空时返回 null。
 */
export function pickObjectId(
  camera: THREE.Camera,
  pointer: NormalizedPointer,
  candidates: THREE.Object3D[],
  raycaster: THREE.Raycaster = new THREE.Raycaster(),
): string | null {
  if (candidates.length === 0) {
    return null;
  }
  raycaster.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), camera);
  const hits = raycaster.intersectObjects(candidates, false);
  for (const hit of hits) {
    const objectId = hit.object.userData?.objectId;
    if (typeof objectId === 'string' && objectId.length > 0) {
      return objectId;
    }
  }
  return null;
}
