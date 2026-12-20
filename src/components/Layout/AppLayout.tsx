import { ModelTree } from '../ModelTree/ModelTree';
import { PanelResizer } from '../common/PanelResizer';
import { PropertiesPanel } from '../PropertiesPanel/PropertiesPanel';
import { StatusBar } from '../StatusBar/StatusBar';
import { Viewport } from '../Viewport/Viewport';
import { useUiStore } from '../../stores/uiStore';
import './AppLayout.css';

/**
 * 应用主布局：左侧模型树 / 中央三维视口 / 右侧属性面板 / 底部状态栏。
 * 面板可显示或隐藏，并支持拖拽调整宽度。
 */
export function AppLayout() {
  const treeVisible = useUiStore((state) => state.treeVisible);
  const propertiesVisible = useUiStore((state) => state.propertiesVisible);
  const treeWidth = useUiStore((state) => state.treeWidth);
  const propertiesWidth = useUiStore((state) => state.propertiesWidth);

  return (
    <div className="em-app__body">
      <div className="em-workspace" data-testid="workspace">
        {treeVisible ? (
          <>
            <aside
              className="em-panel em-panel--left"
              style={{ width: treeWidth }}
              data-testid="model-tree-panel"
            >
              <ModelTree />
            </aside>
            <PanelResizer side="left" />
          </>
        ) : null}
        <main className="em-workspace__center" data-testid="viewport-region">
          <Viewport />
        </main>
        {propertiesVisible ? (
          <>
            <PanelResizer side="right" />
            <aside
              className="em-panel em-panel--right"
              style={{ width: propertiesWidth }}
              data-testid="properties-panel-region"
            >
              <PropertiesPanel />
            </aside>
          </>
        ) : null}
      </div>
      <StatusBar />
    </div>
  );
}
