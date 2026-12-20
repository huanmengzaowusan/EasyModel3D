import * as THREE from 'three';

function disposeMaterial(material: THREE.Material): void {
  for (const value of Object.values(material as unknown as Record<string, unknown>)) {
    if (value && typeof value === 'object' && 'isTexture' in value) {
      const texture = value as THREE.Texture;
      if (texture.isTexture) {
        texture.dispose();
      }
    }
  }
  material.dispose();
}

/**
 * 释放场景树中所有几何体、材质与贴图。
 * 视口卸载时必须调用，避免 GPU 资源泄漏。
 */
export function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((object) => {
    const renderable = object as Partial<THREE.Mesh>;
    if (renderable.geometry) {
      renderable.geometry.dispose();
    }
    const material = renderable.material;
    if (!material) {
      return;
    }
    if (Array.isArray(material)) {
      for (const item of material) {
        disposeMaterial(item);
      }
      return;
    }
    disposeMaterial(material);
  });
}
