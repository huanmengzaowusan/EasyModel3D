import { describe, expect, it, vi } from 'vitest';
import { ViewportEngine } from '../../src/engines/renderer/ViewportEngine';
import { VIEWPORT_PALETTES } from '../../src/engines/renderer/theme';
import type { PrimitiveModelObject } from '../../src/core/types/document';
import { createFakeRenderer, createSizedContainer } from '../helpers/fakeRenderer';

describe('视口引擎', () => {
  it('创建场景、灯光、网格与坐标轴，不预置测试模型', () => {
    const container = createSizedContainer(800, 600);
    const engine = new ViewportEngine({ container, createRenderer: () => createFakeRenderer() });

    expect(engine.ready).toBe(true);
    expect(engine.scene.getObjectByName('em3d-grid')).toBeTruthy();
    expect(engine.scene.getObjectByName('em3d-axes')).toBeTruthy();
    expect(engine.scene.getObjectByName('em3d-lights')).toBeTruthy();
    // 阶段 3 起场景内容完全来自工程文档，不再内置测试立方体。
    expect(engine.contentRoot.children).toHaveLength(0);

    engine.dispose();
  });

  it('同步文档对象后场景中出现对应网格', () => {
    const container = createSizedContainer(800, 600);
    const engine = new ViewportEngine({ container, createRenderer: () => createFakeRenderer() });

    const object: PrimitiveModelObject = {
      id: 'body-sync',
      name: '长方体 1',
      kind: 'primitive',
      primitiveType: 'box',
      parameters: { width: 100, height: 50, depth: 30 },
      transform: { position: [0, 25, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    };

    engine.syncModel([object]);
    expect(engine.modelCount).toBe(1);
    expect(engine.contentRoot.getObjectByName('body-sync')).toBeTruthy();

    engine.syncModel([]);
    expect(engine.modelCount).toBe(0);
    expect(engine.contentRoot.children).toHaveLength(0);

    engine.dispose();
  });

  it('把画布挂载到容器，卸载时移除画布并释放渲染器', () => {
    const container = createSizedContainer(800, 600);
    const renderer = createFakeRenderer();
    const engine = new ViewportEngine({ container, createRenderer: () => renderer });

    expect(container.contains(renderer.domElement)).toBe(true);

    engine.dispose();

    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(container.contains(renderer.domElement)).toBe(false);
  });

  it('重复释放是安全的，不会重复销毁渲染器', () => {
    const container = createSizedContainer(800, 600);
    const renderer = createFakeRenderer();
    const engine = new ViewportEngine({ container, createRenderer: () => renderer });

    engine.dispose();
    engine.dispose();

    expect(renderer.dispose).toHaveBeenCalledTimes(1);
  });

  it('按容器尺寸同步相机宽高比与渲染尺寸', () => {
    const container = createSizedContainer(800, 400);
    const renderer = createFakeRenderer();
    const engine = new ViewportEngine({ container, createRenderer: () => renderer });

    expect(engine.camera.aspect).toBe(2);
    expect(renderer.setSize).toHaveBeenLastCalledWith(800, 400, false);

    Object.defineProperty(container, 'clientWidth', { value: 400, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 400, configurable: true });
    window.dispatchEvent(new Event('resize'));

    expect(engine.camera.aspect).toBe(1);
    expect(renderer.setSize).toHaveBeenLastCalledWith(400, 400, false);

    engine.dispose();
  });

  it('渲染循环在释放后停止', async () => {
    const container = createSizedContainer(800, 600);
    const renderer = createFakeRenderer();
    const engine = new ViewportEngine({ container, createRenderer: () => renderer });

    await new Promise((resolve) => setTimeout(resolve, 60));
    const framesBeforeDispose = renderer.render.mock.calls.length;
    expect(framesBeforeDispose).toBeGreaterThan(0);

    engine.dispose();
    await new Promise((resolve) => setTimeout(resolve, 60));

    expect(renderer.render.mock.calls.length).toBe(framesBeforeDispose);
  });

  it('渲染器创建失败时给出明确错误且不启动渲染循环', () => {
    const container = createSizedContainer(800, 600);
    const onError = vi.fn();
    const engine = new ViewportEngine({
      container,
      onError,
      createRenderer: () => {
        throw new Error('WebGL 不可用');
      },
    });

    expect(engine.ready).toBe(false);
    expect(engine.error?.message).toBe('WebGL 不可用');
    expect(onError).toHaveBeenCalledTimes(1);

    engine.dispose();
  });

  it('切换主题时更新场景背景色', () => {
    const container = createSizedContainer(800, 600);
    const engine = new ViewportEngine({ container, createRenderer: () => createFakeRenderer() });

    engine.setTheme('light');

    expect((engine.scene.background as { getHex(): number }).getHex()).toBe(
      VIEWPORT_PALETTES.light.background,
    );

    engine.dispose();
  });

  it('网格与坐标轴可以独立切换显隐', () => {
    const container = createSizedContainer(800, 600);
    const engine = new ViewportEngine({ container, createRenderer: () => createFakeRenderer() });

    expect(engine.toggleGrid()).toBe(false);
    expect(engine.isGridVisible()).toBe(false);
    expect(engine.toggleAxes()).toBe(false);
    expect(engine.isAxesVisible()).toBe(false);

    engine.dispose();
  });

  it('有模型内容时重置视角会框住模型内容', () => {
    const container = createSizedContainer(800, 600);
    const engine = new ViewportEngine({ container, createRenderer: () => createFakeRenderer() });

    const object: PrimitiveModelObject = {
      id: 'body-reset',
      name: '长方体 1',
      kind: 'primitive',
      primitiveType: 'box',
      parameters: { width: 100, height: 50, depth: 30 },
      transform: { position: [300, 25, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    };
    engine.syncModel([object]);

    engine.resetView();

    const info = engine.getCameraInfo();
    expect(info.target[0]).toBeCloseTo(300);
    expect(info.target[1]).toBeCloseTo(25);
    expect(info.distance).toBeGreaterThan(0);

    engine.dispose();
  });

  it('重置视角与适配模型会改变相机位姿', () => {
    const container = createSizedContainer(800, 600);
    const engine = new ViewportEngine({ container, createRenderer: () => createFakeRenderer() });

    engine.camera.position.set(10, 10, 10);
    engine.resetView();
    const [x, y, z] = engine.getCameraInfo().position;
    expect(x).toBeCloseTo(180);
    expect(y).toBeCloseTo(140);
    expect(z).toBeCloseTo(220);

    engine.fitToContent();
    expect(engine.getCameraInfo().distance).toBeGreaterThan(0);
    expect(Number.isFinite(engine.getCameraInfo().distance)).toBe(true);

    engine.dispose();
  });
});
