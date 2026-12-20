import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ModelLayer } from '../../src/engines/renderer/modelLayer';
import { VIEWPORT_PALETTES } from '../../src/engines/renderer/theme';
import type {
  FeatureModelObject,
  PrimitiveModelObject,
  SketchModelObject,
} from '../../src/core/types/document';
import { createSampleMeshObject } from '../helpers/projectFixtures';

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

  it('选中对象使用高亮配色，取消选中后恢复默认配色', () => {
    const { layer } = createLayer();
    layer.reconcile([box('body-1', 10, 10, 10)]);

    layer.setSelected('body-1');
    const selected = layer.getMesh('body-1')!.material as THREE.MeshStandardMaterial;
    expect(selected.color.getHex()).toBe(VIEWPORT_PALETTES.dark.selected);
    expect(selected.emissive.getHex()).toBe(VIEWPORT_PALETTES.dark.selectedEmissive);

    layer.setSelected(null);
    const released = layer.getMesh('body-1')!.material as THREE.MeshStandardMaterial;
    expect(released.color.getHex()).toBe(VIEWPORT_PALETTES.dark.model);
    expect(released.emissive.getHex()).toBe(0x000000);
  });

  it('悬停对象使用悬停配色，优先级低于选中', () => {
    const { layer } = createLayer();
    layer.reconcile([box('body-1', 10, 10, 10)]);

    layer.setHovered('body-1');
    const hovered = layer.getMesh('body-1')!.material as THREE.MeshStandardMaterial;
    expect(hovered.color.getHex()).toBe(VIEWPORT_PALETTES.dark.hover);

    layer.setSelected('body-1');
    const selected = layer.getMesh('body-1')!.material as THREE.MeshStandardMaterial;
    expect(selected.color.getHex()).toBe(VIEWPORT_PALETTES.dark.selected);
  });

  it('切换主题时保留选中高亮', () => {
    const { layer } = createLayer();
    layer.reconcile([box('body-1', 10, 10, 10)]);
    layer.setSelected('body-1');

    layer.setTheme(VIEWPORT_PALETTES.light);

    const material = layer.getMesh('body-1')!.material as THREE.MeshStandardMaterial;
    expect(material.color.getHex()).toBe(VIEWPORT_PALETTES.light.selected);
  });

  it('只返回可见网格参与拾取', () => {
    const { layer } = createLayer();
    const hidden = box('body-1', 10, 10, 10);
    hidden.visible = false;
    layer.reconcile([hidden, box('body-2', 10, 10, 10)]);

    expect(layer.getPickableMeshes()).toHaveLength(1);
    expect(layer.getPickableMeshes()[0].userData.objectId).toBe('body-2');
  });

  it('草图以线框方式显示，不参与网格拾取', () => {
    const { layer, root } = createLayer();
    const sketch: SketchModelObject = {
      id: 'sketch-1',
      name: '草图 1',
      kind: 'sketch',
      sketch: {
        plane: 'xy',
        entities: [{ id: 'r1', kind: 'rectangle', corner: { x: 0, y: 0 }, width: 10, height: 20 }],
        constraints: [],
      },
      parameters: {},
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    };

    layer.reconcile([sketch]);

    expect(layer.count).toBe(1);
    expect(layer.getSketchLines('sketch-1')).toBeTruthy();
    expect(layer.getMesh('sketch-1')).toBeUndefined();
    expect(layer.getPickableMeshes()).toHaveLength(0);
    expect(root.children).toHaveLength(1);
  });

  it('特征对象使用显示几何提供器给出的网格', () => {
    const root = new THREE.Group();
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const provider = vi.fn(() => geometry);
    const layer = new ModelLayer(root, VIEWPORT_PALETTES.dark, provider);
    const feature: FeatureModelObject = {
      id: 'feature-1',
      name: '拉伸体',
      kind: 'feature',
      feature: { type: 'extrude', sketchId: 'sketch-1' },
      parameters: { distance: 10 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    };

    layer.reconcile([feature]);

    expect(provider).toHaveBeenCalledTimes(1);
    expect(layer.getMesh('feature-1')?.geometry).toBe(geometry);
    expect(layer.count).toBe(1);
  });

  it('提供器暂时拿不到数据时保留上一帧网格', () => {
    const root = new THREE.Group();
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    let available = true;
    const provider = vi.fn(() => (available ? geometry : null));
    const layer = new ModelLayer(root, VIEWPORT_PALETTES.dark, provider);
    const feature: FeatureModelObject = {
      id: 'feature-1',
      name: '拉伸体',
      kind: 'feature',
      feature: { type: 'extrude', sketchId: 'sketch-1' },
      parameters: { distance: 10 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    };

    layer.reconcile([feature]);
    available = false;
    layer.reconcile([feature]);

    expect(layer.getMesh('feature-1')?.geometry).toBe(geometry);
    expect(layer.count).toBe(1);
  });

  it('阶段 9 网格对象显示为半透明表面与去重线框', () => {
    const { layer, root } = createLayer();
    const meshObject = createSampleMeshObject();

    layer.reconcile([meshObject]);

    expect(layer.count).toBe(1);
    expect(root.children).toHaveLength(2);
    const surface = layer.getMesh('mesh-1')!;
    expect(surface.userData.objectId).toBe('mesh-1');
    expect((surface.material as THREE.MeshStandardMaterial).transparent).toBe(true);
    expect(layer.getPickableMeshes()).toHaveLength(1);
  });

  it('网格显隐与删除时线框同步，卸载后不残留', () => {
    const { layer, root } = createLayer();
    const meshObject = createSampleMeshObject();
    layer.reconcile([meshObject]);
    const wireframe = root.children.find((child) => child.name === 'mesh-1-wireframe');
    expect(wireframe).toBeTruthy();

    const hidden = { ...meshObject, visible: false };
    layer.reconcile([hidden]);
    expect(layer.getMesh('mesh-1')!.visible).toBe(false);
    expect(wireframe!.visible).toBe(false);

    layer.reconcile([]);
    expect(root.children).toHaveLength(0);
    expect(layer.count).toBe(0);
  });
});
