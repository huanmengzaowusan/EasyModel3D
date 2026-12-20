import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { FeatureType } from '../core/cad/types';
import type { TransformMode } from '../core/types/viewport';

export type ThemeMode = 'dark' | 'light';

export type ActiveTool = 'select' | 'sketch' | 'extrude' | 'cut';

export type StatusTone = 'idle' | 'warning' | 'success';

export type DialogKind =
  | 'about'
  | 'shortcuts'
  | 'recovery'
  | 'materials'
  | 'feature'
  | 'analysis'
  | 'results';

/** 特征参数对话框的创建请求：由哪张草图生成哪种特征。 */
export interface FeatureDialogRequest {
  sketchId: string;
  type: FeatureType;
}

export const PANEL_MIN_WIDTH = 200;
export const PANEL_MAX_WIDTH = 520;
export const DEFAULT_TREE_WIDTH = 260;
export const DEFAULT_PROPERTIES_WIDTH = 288;
export const STATUS_MESSAGE_TIMEOUT = 4000;

/** localStorage 在部分加载方式下可能不可用，失败时降级为不持久化。 */
const safeStorage = {
  getItem: (name: string): string | null => {
    try {
      return window.localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name: string, value: string): void => {
    try {
      window.localStorage.setItem(name, value);
    } catch {
      /* 忽略：存储不可用时仅影响布局持久化 */
    }
  },
  removeItem: (name: string): void => {
    try {
      window.localStorage.removeItem(name);
    } catch {
      /* 忽略 */
    }
  },
};

function clampWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return PANEL_MIN_WIDTH;
  }
  return Math.min(PANEL_MAX_WIDTH, Math.max(PANEL_MIN_WIDTH, Math.round(width)));
}

let statusResetTimer: ReturnType<typeof setTimeout> | undefined;

export interface UiState {
  /** 当前视口相机坐标，由三维视口实时回填。 */
  cameraPosition: [number, number, number] | null;
  treeVisible: boolean;
  propertiesVisible: boolean;
  treeWidth: number;
  propertiesWidth: number;
  activeTool: ActiveTool;
  /** 视口变换工具模式：移动 / 旋转 / 缩放，off 表示不显示手柄。 */
  transformMode: TransformMode;
  theme: ThemeMode;
  statusMessage: string;
  statusTone: StatusTone;
  activeDialog: DialogKind | null;
  /** 特征参数对话框的创建请求；null 表示没有待创建的特征。 */
  featureRequest: FeatureDialogRequest | null;
  /** 当前正在编辑的草图对象 ID；null 表示草图编辑器未打开。 */
  sketchEditorObjectId: string | null;
  toggleTree: () => void;
  toggleProperties: () => void;
  resetLayout: () => void;
  setTreeWidth: (width: number) => void;
  setPropertiesWidth: (width: number) => void;
  setActiveTool: (tool: ActiveTool) => void;
  setTransformMode: (mode: TransformMode) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setStatusMessage: (message: string, tone?: StatusTone) => void;
  setCameraPosition: (position: [number, number, number] | null) => void;
  openDialog: (kind: DialogKind) => void;
  closeDialog: () => void;
  /** 打开特征参数对话框并记录创建请求。 */
  openFeatureDialog: (request: FeatureDialogRequest) => void;
  /** 打开草图编辑器。 */
  openSketchEditor: (objectId: string) => void;
  /** 关闭草图编辑器。 */
  closeSketchEditor: () => void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      cameraPosition: null,
      treeVisible: true,
      propertiesVisible: true,
      treeWidth: DEFAULT_TREE_WIDTH,
      propertiesWidth: DEFAULT_PROPERTIES_WIDTH,
      activeTool: 'select',
      transformMode: 'translate',
      theme: 'dark',
      statusMessage: '就绪',
      statusTone: 'idle',
      activeDialog: null,
      featureRequest: null,
      sketchEditorObjectId: null,
      toggleTree: () => set((state) => ({ treeVisible: !state.treeVisible })),
      toggleProperties: () => set((state) => ({ propertiesVisible: !state.propertiesVisible })),
      resetLayout: () =>
        set({
          treeVisible: true,
          propertiesVisible: true,
          treeWidth: DEFAULT_TREE_WIDTH,
          propertiesWidth: DEFAULT_PROPERTIES_WIDTH,
          activeTool: 'select',
          transformMode: 'translate',
        }),
      setTreeWidth: (width) => set({ treeWidth: clampWidth(width) }),
      setPropertiesWidth: (width) => set({ propertiesWidth: clampWidth(width) }),
      setActiveTool: (tool) => set({ activeTool: tool }),
      setTransformMode: (mode) => set({ transformMode: mode }),
      setTheme: (theme) => set({ theme }),
      toggleTheme: () => set((state) => ({ theme: state.theme === 'dark' ? 'light' : 'dark' })),
      setCameraPosition: (position) => set({ cameraPosition: position }),
      setStatusMessage: (message, tone = 'idle') => {
        if (statusResetTimer) {
          clearTimeout(statusResetTimer);
          statusResetTimer = undefined;
        }
        set({ statusMessage: message, statusTone: tone });
        if (tone !== 'idle') {
          statusResetTimer = setTimeout(() => {
            set({ statusMessage: '就绪', statusTone: 'idle' });
            statusResetTimer = undefined;
          }, STATUS_MESSAGE_TIMEOUT);
        }
      },
      openDialog: (kind) => set({ activeDialog: kind }),
      closeDialog: () => set({ activeDialog: null, featureRequest: null }),
      openFeatureDialog: (request) => set({ activeDialog: 'feature', featureRequest: request }),
      openSketchEditor: (objectId) => set({ sketchEditorObjectId: objectId }),
      closeSketchEditor: () => set({ sketchEditorObjectId: null }),
    }),
    {
      name: 'em3d.ui-layout',
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({
        treeVisible: state.treeVisible,
        propertiesVisible: state.propertiesVisible,
        treeWidth: state.treeWidth,
        propertiesWidth: state.propertiesWidth,
        theme: state.theme,
      }),
    },
  ),
);
