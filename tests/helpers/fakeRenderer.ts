import { vi, type Mock } from 'vitest';
import type { Camera, Scene } from 'three';
import type { RendererSurface } from '../../src/engines/renderer';

export interface FakeRenderer extends RendererSurface {
  setSize: Mock<(width: number, height: number, updateStyle?: boolean) => void>;
  setPixelRatio: Mock<(ratio: number) => void>;
  render: Mock<(scene: Scene, camera: Camera) => void>;
  getRenderInfo: Mock<() => { calls: number; triangles: number }>;
  dispose: Mock<() => void>;
}

/** 轻量渲染替身：单元测试不需要真实 WebGL 上下文。 */
export function createFakeRenderer(): FakeRenderer {
  return {
    domElement: document.createElement('canvas'),
    setSize: vi.fn<(width: number, height: number, updateStyle?: boolean) => void>(),
    setPixelRatio: vi.fn<(ratio: number) => void>(),
    render: vi.fn<(scene: Scene, camera: Camera) => void>(),
    getRenderInfo: vi.fn<() => { calls: number; triangles: number }>(() => ({
      calls: 1,
      triangles: 12,
    })),
    dispose: vi.fn<() => void>(),
  };
}

/** 创建带固定尺寸的容器，便于断言 resize 行为。 */
export function createSizedContainer(width: number, height: number): HTMLDivElement {
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', { value: width, configurable: true });
  Object.defineProperty(container, 'clientHeight', { value: height, configurable: true });
  document.body.appendChild(container);
  return container;
}
