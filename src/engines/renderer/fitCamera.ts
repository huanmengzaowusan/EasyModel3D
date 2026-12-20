import * as THREE from 'three';

/** 相机位姿：位置、观察目标与相机到目标的距离。 */
export interface CameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
  distance: number;
}

/** 默认观察方向（从右前上方看向模型）。 */
export const DEFAULT_VIEW_DIRECTION = new THREE.Vector3(1, 0.75, 1.2);

/**
 * 计算让包围盒完整落入视锥所需的相机位置。
 * 纯函数实现，便于单元测试验证适配算法。
 */
export function computeFitPose(
  box: THREE.Box3,
  camera: THREE.PerspectiveCamera,
  direction: THREE.Vector3 = DEFAULT_VIEW_DIRECTION,
  margin = 1.25,
): CameraPose {
  const size = new THREE.Vector3();
  box.getSize(size);
  const center = new THREE.Vector3();
  box.getCenter(center);

  // 以包围球半径估算所需距离，保守但稳定。
  const radius = Math.max(size.length() / 2, 1e-3);
  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const aspect = Math.max(camera.aspect, 1e-3);

  const fitHeight = radius / Math.sin(verticalFov / 2);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
  const fitWidth = radius / Math.sin(horizontalFov / 2);
  const distance = Math.max(fitHeight, fitWidth) * margin;

  const viewDirection = direction.clone();
  if (viewDirection.lengthSq() < 1e-9) {
    viewDirection.copy(DEFAULT_VIEW_DIRECTION);
  }
  viewDirection.normalize();

  return {
    position: center.clone().add(viewDirection.multiplyScalar(distance)),
    target: center,
    distance,
  };
}
