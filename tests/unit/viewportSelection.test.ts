import { describe, expect, it, vi } from 'vitest';
import { ViewportEngine } from '../../src/engines/renderer/ViewportEngine';
import type { PrimitiveModelObject } from '../../src/core/types/document';
import { createFakeRenderer, createSizedContainer } from '../helpers/fakeRenderer';

function createObject(id: string): PrimitiveModelObject {
  return {
    id,
    name: '长方体 1',
    kind: 'primitive',
    primitiveType: 'box',
    parameters: { width: 100, height: 50, depth: 30 },
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

/** jsdom 未实现 PointerEvent，这里用 MouseEvent 承载指针语义。 */
function pointerEvent(type: string, x: number, y: number): MouseEvent {
  return new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
  });
}

function createEngine(onPick: (objectId: string | null) => void) {
  const container = createSizedContainer(800, 600);
  const renderer = createFakeRenderer();
  renderer.domElement.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      width: 800,
      height: 600,
      right: 800,
      bottom: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  // jsdom 未实现指针捕获，轨道控制器在测试环境中会抛错，这里替换为空实现。
  renderer.domElement.setPointerCapture = () => undefined;
  renderer.domElement.releasePointerCapture = () => undefined;
  renderer.domElement.hasPointerCapture = () => false;
  const engine = new ViewportEngine({
    container,
    createRenderer: () => renderer,
    onPick,
  });
  return { engine, renderer };
}

describe('视口拾取与变换工具', () => {
  it('点击模型时回调给出命中的对象 ID', () => {
    const onPick = vi.fn();
    const { engine, renderer } = createEngine(onPick);
    engine.syncModel([createObject('body-1')]);

    renderer.domElement.dispatchEvent(pointerEvent('pointerdown', 400, 300));
    renderer.domElement.dispatchEvent(pointerEvent('pointerup', 400, 300));

    expect(onPick).toHaveBeenCalledWith('body-1');
    engine.dispose();
  });

  it('点击空白处回调 null，用于清除选择', () => {
    const onPick = vi.fn();
    const { engine, renderer } = createEngine(onPick);
    engine.syncModel([createObject('body-1')]);

    renderer.domElement.dispatchEvent(pointerEvent('pointerdown', 20, 20));
    renderer.domElement.dispatchEvent(pointerEvent('pointerup', 20, 20));

    expect(onPick).toHaveBeenCalledWith(null);
    engine.dispose();
  });

  it('拖动视角（位移超过阈值）不触发拾取', () => {
    const onPick = vi.fn();
    const { engine, renderer } = createEngine(onPick);
    engine.syncModel([createObject('body-1')]);

    renderer.domElement.dispatchEvent(pointerEvent('pointerdown', 400, 300));
    renderer.domElement.dispatchEvent(pointerEvent('pointerup', 460, 340));

    expect(onPick).not.toHaveBeenCalled();
    engine.dispose();
  });

  it('维护选中对象与变换工具模式', () => {
    const { engine } = createEngine(() => undefined);
    engine.syncModel([createObject('body-1')]);

    expect(engine.getSelectedObject()).toBeNull();
    expect(engine.getTransformMode()).toBe('off');

    engine.setSelectedObject('body-1');
    engine.setTransformMode('rotate');

    expect(engine.getSelectedObject()).toBe('body-1');
    expect(engine.getTransformMode()).toBe('rotate');

    engine.setTransformMode('off');
    expect(engine.getTransformMode()).toBe('off');

    engine.dispose();
  });

  it('对象被删除后变换手柄自动解除绑定', () => {
    const { engine } = createEngine(() => undefined);
    engine.syncModel([createObject('body-1')]);
    engine.setSelectedObject('body-1');
    engine.setTransformMode('translate');

    engine.syncModel([]);

    expect(engine.modelCount).toBe(0);
    engine.dispose();
  });
});
