import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ModelLayer } from '../../src/engines/renderer/modelLayer';
import { VIEWPORT_PALETTES } from '../../src/engines/renderer/theme';
import type { ModelObject, PrimitiveModelObject } from '../../src/core/types/document';

function box(id: string, width: number, height: number, depth: number): PrimitiveModelObject {
  return {
    id,
    name: id,
    kind: 'primitive',
    primitiveType: 'box',
    parameters: { width, height, depth },
    transform: { position: [10, 20, 30], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

function createLayer(): { layer: ModelLayer; root: THREE.Group } {
  const root = new THREE.Group();
  const layer = new ModelLayer(root, VIEWPORT_PALETTES.dark);
  return { layer, root };
}

describe('模型图层', () => {
  it('按文档对象创建显示网格，几何体参数与对象一致', () => {
    const { layer, root } = createLayer();
    const object = box('body-1', 100, 50, 30);

    layer.reconcile([object]);

    expect(layer.count).toBe(1);
    const mesh = layer.getMesh('body-1');
    expect(mesh).toBeTruthy();
    expect(root.children).toHaveLength(1);

    const parameters = (mesh!.geometry as THREE.BoxGeometry).parameters;
    expect(parameters.width).toBe(100);
    expect(parameters.height).toBe(50);
    expect(parameters.depth).toBe(30);
    expect(mesh!.userData.objectId).toBe('body-1');
    expect(mesh!.position.toArray()).toEqual([10, 20, 30]);
  });

  it('文档中删除对象后从场景移除网格', () => {
    const { layer, root } = createLayer();
    layer.reconcile([box('body-1', 10, 10, 10)]);

    layer.reconcile([]);

    expect(layer.count).toBe(0);
    expect(root.children).toHaveLength(0);
  });

  it('参数变化时重建几何体，显隐跟随文档', () => {
    const { layer } = createLayer();
    layer.reconcile([box('body-1', 100, 50, 30)]);
    const before = layer.getMesh('body-1')!.geometry;

    const updated = box('body-1', 200, 50, 30);
    updated.visible = false;
    layer.reconcile([updated]);

    const after = layer.getMesh('body-1')!;
    expect(after.geometry).not.toBe(before);
    expect((after.geometry as THREE.BoxGeometry).parameters.width).toBe(200);
    expect(after.visible).toBe(false);
  });

  it('切换主题时更新模型配色', () => {
    const { layer } = createLayer();
    layer.reconcile([box('body-1', 10, 10, 10)]);

    layer.setTheme(VIEWPORT_PALETTES.light);

    const material = layer.getMesh('body-1')!.material as THREE.MeshStandardMaterial;
    expect(material.color.getHex()).toBe(VIEWPORT_PALETTES.light.model);
  });

  it('释放图层后不残留网格', () => {
    const { layer, root } = createLayer();
    layer.reconcile([box('body-1', 10, 10, 10)]);

    layer.dispose();

    expect(layer.count).toBe(0);
    expect(root.children).toHaveLength(0);
  });

  it('非基础几何体对象暂不显示', () => {
    const { layer } = createLayer();
    const meshObject: ModelObject = {
      id: 'mesh-1',
      name: '网格',
      kind: 'mesh',
      parameters: {},
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    };

    layer.reconcile([meshObject]);

    expect(layer.count).toBe(0);
  });
});
