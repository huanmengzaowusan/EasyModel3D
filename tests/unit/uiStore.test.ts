import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PROPERTIES_WIDTH,
  DEFAULT_TREE_WIDTH,
  PANEL_MAX_WIDTH,
  PANEL_MIN_WIDTH,
  useUiStore,
} from '../../src/stores/uiStore';

describe('界面状态存储', () => {
  beforeEach(() => {
    useUiStore.getState().resetLayout();
  });

  it('可以切换左右面板的显示状态', () => {
    const initial = useUiStore.getState().treeVisible;
    useUiStore.getState().toggleTree();
    expect(useUiStore.getState().treeVisible).toBe(!initial);

    useUiStore.getState().toggleProperties();
    expect(useUiStore.getState().propertiesVisible).toBe(false);
  });

  it('面板宽度被限制在允许范围内', () => {
    useUiStore.getState().setTreeWidth(10);
    expect(useUiStore.getState().treeWidth).toBe(PANEL_MIN_WIDTH);

    useUiStore.getState().setTreeWidth(9999);
    expect(useUiStore.getState().treeWidth).toBe(PANEL_MAX_WIDTH);

    useUiStore.getState().setPropertiesWidth(Number.NaN);
    expect(useUiStore.getState().propertiesWidth).toBe(PANEL_MIN_WIDTH);
  });

  it('重置布局恢复默认宽度与显示状态', () => {
    useUiStore.getState().setTreeWidth(400);
    useUiStore.getState().toggleProperties();
    useUiStore.getState().resetLayout();

    const state = useUiStore.getState();
    expect(state.treeWidth).toBe(DEFAULT_TREE_WIDTH);
    expect(state.propertiesWidth).toBe(DEFAULT_PROPERTIES_WIDTH);
    expect(state.treeVisible).toBe(true);
    expect(state.propertiesVisible).toBe(true);
  });

  it('可以在深色与浅色主题之间切换', () => {
    useUiStore.getState().toggleTheme();
    expect(useUiStore.getState().theme).toBe('light');
    useUiStore.getState().toggleTheme();
    expect(useUiStore.getState().theme).toBe('dark');
  });
});
