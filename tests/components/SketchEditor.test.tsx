import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SketchEditor } from '../../src/components/SketchEditor/SketchEditor';
import { useDocumentStore } from '../../src/stores/documentStore';
import { useUiStore } from '../../src/stores/uiStore';
import type { SketchModelObject } from '../../src/core/types/document';

const sketchObject: SketchModelObject = {
  id: 'sketch-1',
  name: '草图 1',
  kind: 'sketch',
  sketch: { plane: 'xy', entities: [], constraints: [] },
  parameters: {},
  transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  materialId: null,
  visible: true,
};

beforeEach(() => {
  // jsdom 的元素尺寸恒为 0，这里给出固定的画布矩形以便模拟落点。
  vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 400,
    height: 400,
    right: 400,
    bottom: 400,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });

  useDocumentStore.getState().resetDocument('Demo');
  useDocumentStore.getState().addObject(sketchObject);
  useUiStore.getState().openSketchEditor(sketchObject.id);
});

describe('草图编辑器', () => {
  it('显示草图名称与空状态提示', () => {
    render(<SketchEditor />);

    expect(screen.getByText('草图 1')).toBeInTheDocument();
    expect(screen.getByText('尚未绘制几何体')).toBeInTheDocument();
    expect(screen.getByText('尚未添加约束')).toBeInTheDocument();
  });

  it('用矩形工具绘制出一个矩形实体', () => {
    render(<SketchEditor />);

    fireEvent.click(screen.getByTestId('sketch-tool-rectangle'));
    const canvas = screen.getByTestId('sketch-canvas');
    fireEvent.mouseDown(canvas, { clientX: 100, clientY: 100 });
    fireEvent.mouseDown(canvas, { clientX: 300, clientY: 200 });

    expect(screen.getByTestId(/^sketch-entity-rectangle-/)).toBeInTheDocument();
  });

  it('直线工具需要两次落点才生成实体', () => {
    render(<SketchEditor />);

    fireEvent.click(screen.getByTestId('sketch-tool-line'));
    const canvas = screen.getByTestId('sketch-canvas');
    fireEvent.mouseDown(canvas, { clientX: 100, clientY: 100 });

    expect(screen.queryByTestId(/^sketch-entity-line-/)).not.toBeInTheDocument();

    fireEvent.mouseDown(canvas, { clientX: 200, clientY: 100 });
    expect(screen.getByTestId(/^sketch-entity-line-/)).toBeInTheDocument();
  });

  it('求解后给出收敛结论', () => {
    render(<SketchEditor />);

    fireEvent.click(screen.getByTestId('sketch-tool-rectangle'));
    const canvas = screen.getByTestId('sketch-canvas');
    fireEvent.mouseDown(canvas, { clientX: 100, clientY: 100 });
    fireEvent.mouseDown(canvas, { clientX: 300, clientY: 200 });

    fireEvent.click(screen.getByTestId('sketch-solve'));
    expect(screen.getByTestId('sketch-editor-summary')).toHaveTextContent('求解收敛');
  });

  it('保存后草图内容写入工程文档', () => {
    render(<SketchEditor />);

    fireEvent.click(screen.getByTestId('sketch-tool-rectangle'));
    const canvas = screen.getByTestId('sketch-canvas');
    fireEvent.mouseDown(canvas, { clientX: 100, clientY: 100 });
    fireEvent.mouseDown(canvas, { clientX: 300, clientY: 200 });

    fireEvent.click(screen.getByTestId('sketch-save'));

    const objects = useDocumentStore.getState().document.objects;
    expect(objects).toHaveLength(1);
    expect(objects[0].kind).toBe('sketch');
    if (objects[0].kind === 'sketch') {
      expect(objects[0].sketch.entities).toHaveLength(1);
      expect(objects[0].sketch.entities[0].kind).toBe('rectangle');
    }
  });

  it('关闭按钮退出编辑器', () => {
    render(<SketchEditor />);

    fireEvent.click(screen.getByTestId('sketch-editor-close'));
    expect(useUiStore.getState().sketchEditorObjectId).toBeNull();
  });
});
