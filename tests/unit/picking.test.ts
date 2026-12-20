import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { pickObjectId, toNormalizedPointer } from '../../src/engines/renderer/picking';

function createCamera(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
  camera.position.set(0, 0, 200);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  return camera;
}

function createMesh(objectId: string): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(100, 100, 100), new THREE.MeshBasicMaterial());
  mesh.userData.objectId = objectId;
  mesh.updateMatrixWorld(true);
  return mesh;
}

describe('视口拾取', () => {
  it('屏幕中心命中正对相机的模型对象', () => {
    const camera = createCamera();
    const mesh = createMesh('body-1');

    expect(pickObjectId(camera, { x: 0, y: 0 }, [mesh])).toBe('body-1');
  });

  it('未命中时返回 null', () => {
    const camera = createCamera();
    const mesh = createMesh('body-1');

    expect(pickObjectId(camera, { x: 0.95, y: 0.95 }, [mesh])).toBeNull();
  });

  it('候选为空时返回 null', () => {
    const camera = createCamera();

    expect(pickObjectId(camera, { x: 0, y: 0 }, [])).toBeNull();
  });

  it('客户端坐标换算为归一化设备坐标', () => {
    const rect = { left: 100, top: 50, width: 800, height: 600 };

    expect(toNormalizedPointer(500, 350, rect)).toEqual({ x: 0, y: 0 });
    expect(toNormalizedPointer(100, 50, rect)).toEqual({ x: -1, y: 1 });
    expect(toNormalizedPointer(900, 650, rect)).toEqual({ x: 1, y: -1 });
  });

  it('画布尺寸无效时不产生坐标', () => {
    expect(toNormalizedPointer(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toBeNull();
  });
});
