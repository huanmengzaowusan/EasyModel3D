/**
 * 模型图层：把工程文档中的模型对象映射为三维场景中的显示网格。
 *
 * 职责边界：
 * - 只负责显示，不参与建模逻辑，不直接修改工程文档；
 * - 以对象 ID 为唯一键做增量同步，新增 / 删除 / 参数变化时才重建几何体；
 * - 几何体与材质由本层创建并回收，避免 GPU 资源泄漏；
 * - 维护选中与悬停高亮，高亮只影响材质配色，不改变几何数据。
 */

import * as THREE from 'three';
import type { ModelObject, PrimitiveModelObject, Transform3D } from '../../core/types/document';
import { isPrimitiveObject } from '../../core/types/document';
import { createPrimitiveGeometry } from '../geometry/primitiveGeometry';
import type { ViewportPalette } from './theme';

/** 把领域变换写入 Three.js 对象（旋转按角度换算为弧度）。 */
export function applyTransform(target: THREE.Object3D, transform: Transform3D): void {
  target.position.set(transform.position[0], transform.position[1], transform.position[2]);
  target.rotation.set(
    THREE.MathUtils.degToRad(transform.rotation[0]),
    THREE.MathUtils.degToRad(transform.rotation[1]),
    THREE.MathUtils.degToRad(transform.rotation[2]),
  );
  target.scale.set(transform.scale[0], transform.scale[1], transform.scale[2]);
}

/** 创建模型显示材质。 */
export function createModelMaterial(palette: ViewportPalette): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: palette.model,
    roughness: 0.55,
    metalness: 0.12,
  });
}

/** 为一个基础几何体对象创建显示网格。 */
export function createModelMesh(
  object: PrimitiveModelObject,
  palette: ViewportPalette,
): THREE.Mesh {
  const geometry = createPrimitiveGeometry(object.primitiveType, object.parameters);
  const mesh = new THREE.Mesh(geometry, createModelMaterial(palette));
  mesh.name = object.id;
  mesh.userData.objectId = object.id;
  mesh.userData.geometrySignature = geometrySignature(object);
  mesh.visible = object.visible;
  applyTransform(mesh, object.transform);
  return mesh;
}

/** 几何体签名：类型与参数变化时才需要重建几何体。 */
function geometrySignature(object: PrimitiveModelObject): string {
  return `${object.primitiveType}:${JSON.stringify(object.parameters)}`;
}

export class ModelLayer {
  private readonly meshes = new Map<string, THREE.Mesh>();

  private palette: ViewportPalette;

  /** 当前选中对象 ID。 */
  private selectedId: string | null = null;

  /** 当前悬停对象 ID。 */
  private hoveredId: string | null = null;

  constructor(
    private readonly root: THREE.Group,
    palette: ViewportPalette,
  ) {
    this.palette = palette;
  }

  /** 当前已显示的网格数量。 */
  get count(): number {
    return this.meshes.size;
  }

  /** 按对象 ID 取得显示网格。 */
  getMesh(objectId: string): THREE.Mesh | undefined {
    return this.meshes.get(objectId);
  }

  /** 参与拾取的可见网格。 */
  getPickableMeshes(): THREE.Mesh[] {
    return [...this.meshes.values()].filter((mesh) => mesh.visible);
  }

  /** 设置选中对象；传入 null 清除高亮。 */
  setSelected(objectId: string | null): void {
    if (this.selectedId === objectId) {
      return;
    }
    const previous = this.selectedId;
    this.selectedId = objectId;
    this.refreshHighlight(previous);
    this.refreshHighlight(objectId);
  }

  /** 设置悬停对象；传入 null 清除高亮。 */
  setHovered(objectId: string | null): void {
    if (this.hoveredId === objectId) {
      return;
    }
    const previous = this.hoveredId;
    this.hoveredId = objectId;
    this.refreshHighlight(previous);
    this.refreshHighlight(objectId);
  }

  private refreshHighlight(objectId: string | null): void {
    if (!objectId) {
      return;
    }
    const mesh = this.meshes.get(objectId);
    if (!mesh) {
      return;
    }
    this.applyHighlight(mesh);
  }

  /** 按当前选中与悬停状态刷新单个网格的材质外观。 */
  private applyHighlight(mesh: THREE.Mesh): void {
    const material = mesh.material as THREE.MeshStandardMaterial;
    const objectId = mesh.userData.objectId as string | undefined;
    const isSelected = objectId !== undefined && objectId === this.selectedId;
    const isHovered = objectId !== undefined && objectId === this.hoveredId;

    if (isSelected) {
      material.color.setHex(this.palette.selected);
      material.emissive.setHex(this.palette.selectedEmissive);
      material.emissiveIntensity = 0.45;
    } else if (isHovered) {
      material.color.setHex(this.palette.hover);
      material.emissive.setHex(0x000000);
      material.emissiveIntensity = 0;
    } else {
      material.color.setHex(this.palette.model);
      material.emissive.setHex(0x000000);
      material.emissiveIntensity = 0;
    }
    material.needsUpdate = true;
  }

  /**
   * 以文档对象列表为准同步场景内容。
   *
   * 新增对象创建网格；参数变化时重建几何体；文档中已删除的对象从场景移除。
   */
  reconcile(objects: ModelObject[]): void {
    const alive = new Set<string>();

    for (const object of objects) {
      // 阶段 3 只显示基础几何体，其余类型的显示支持随对应阶段接入。
      if (!isPrimitiveObject(object)) {
        continue;
      }
      alive.add(object.id);
      const existing = this.meshes.get(object.id);
      if (existing) {
        this.updateMesh(existing, object);
        continue;
      }
      const mesh = createModelMesh(object, this.palette);
      this.applyHighlight(mesh);
      this.meshes.set(object.id, mesh);
      this.root.add(mesh);
    }

    for (const [id, mesh] of [...this.meshes]) {
      if (alive.has(id)) {
        continue;
      }
      this.removeMesh(mesh);
      this.meshes.delete(id);
    }
  }

  private updateMesh(mesh: THREE.Mesh, object: PrimitiveModelObject): void {
    const signature = geometrySignature(object);
    if (mesh.userData.geometrySignature !== signature) {
      mesh.geometry.dispose();
      mesh.geometry = createPrimitiveGeometry(object.primitiveType, object.parameters);
      mesh.userData.geometrySignature = signature;
    }
    mesh.name = object.id;
    mesh.userData.objectId = object.id;
    mesh.visible = object.visible;
    applyTransform(mesh, object.transform);
    this.applyHighlight(mesh);
  }

  /** 切换配色（跟随界面明暗主题）。 */
  setTheme(palette: ViewportPalette): void {
    this.palette = palette;
    for (const mesh of this.meshes.values()) {
      this.applyHighlight(mesh);
    }
  }

  private removeMesh(mesh: THREE.Mesh): void {
    this.root.remove(mesh);
    mesh.geometry.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) {
      material.forEach((item) => item.dispose());
    } else {
      material.dispose();
    }
  }

  /** 释放全部显示网格。 */
  dispose(): void {
    for (const mesh of this.meshes.values()) {
      this.removeMesh(mesh);
    }
    this.meshes.clear();
    this.selectedId = null;
    this.hoveredId = null;
  }
}
