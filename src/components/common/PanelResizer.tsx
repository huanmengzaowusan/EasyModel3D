import { useUiStore } from '../../stores/uiStore';
import './PanelResizer.css';

export interface PanelResizerProps {
  side: 'left' | 'right';
}

/** 面板之间的拖拽分隔条，支持鼠标拖拽与方向键调整。 */
export function PanelResizer({ side }: PanelResizerProps) {
  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const state = useUiStore.getState();
    const startX = event.clientX;
    const startWidth = side === 'left' ? state.treeWidth : state.propertiesWidth;
    const setWidth = side === 'left' ? state.setTreeWidth : state.setPropertiesWidth;

    const onPointerMove = (moveEvent: PointerEvent) => {
      const delta = side === 'left' ? moveEvent.clientX - startX : startX - moveEvent.clientX;
      setWidth(startWidth + delta);
    };
    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const state = useUiStore.getState();
    const current = side === 'left' ? state.treeWidth : state.propertiesWidth;
    const setWidth = side === 'left' ? state.setTreeWidth : state.setPropertiesWidth;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setWidth(current + (side === 'left' ? -16 : 16));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setWidth(current + (side === 'left' ? 16 : -16));
    }
  };

  return (
    <div
      className="em-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label={side === 'left' ? '调整模型树宽度' : '调整属性面板宽度'}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onKeyDown={handleKeyDown}
      onDoubleClick={() => useUiStore.getState().resetLayout()}
    />
  );
}
