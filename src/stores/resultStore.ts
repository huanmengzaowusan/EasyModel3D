import { create } from 'zustand';
import type { PersistedSimulationResult, ResultFieldKey } from '../core/simulation/resultModel';

/** 默认云图场量：位移量值。 */
export const DEFAULT_RESULT_FIELD: ResultFieldKey = 'displacement-magnitude';

/** 变形比例上限（真实位移太小时可放大观察）。 */
export const MAX_DEFORMATION_SCALE = 20;

/** 结果查看的界面状态（1.1.0 起显示的是工程持久化结果，面板随工程恢复）。 */
export interface ResultState {
  /** 当前显示的结果（工程中某条持久化结果）；null 表示当前没有可用结果。 */
  result: PersistedSimulationResult | null;
  /** 最近一次求解的日志（失败时也保留，便于排查）。 */
  log: string | null;
  /** 云图场量。 */
  field: ResultFieldKey;
  /** 变形比例：1 = 真实比例，0 = 不变形。 */
  deformationScale: number;
  /** 是否在三维视口中显示云图。 */
  overlayVisible: boolean;
  setResult: (result: PersistedSimulationResult, log: string | null) => void;
  /** 只记录日志（求解失败时使用）。 */
  setLog: (log: string | null) => void;
  /** 清空结果与日志（新建 / 打开工程时调用）。 */
  clearResult: () => void;
  setField: (field: ResultFieldKey) => void;
  setDeformationScale: (scale: number) => void;
  setOverlayVisible: (visible: boolean) => void;
}

function clampScale(scale: number): number {
  if (!Number.isFinite(scale) || scale < 0) {
    return 0;
  }
  return Math.min(MAX_DEFORMATION_SCALE, scale);
}

export const useResultStore = create<ResultState>()((set) => ({
  result: null,
  log: null,
  field: DEFAULT_RESULT_FIELD,
  deformationScale: 1,
  overlayVisible: true,
  setResult: (result, log) =>
    set({ result, log, overlayVisible: true, field: DEFAULT_RESULT_FIELD }),
  setLog: (log) => set({ log }),
  clearResult: () => set({ result: null, log: null, overlayVisible: false }),
  setField: (field) => set({ field }),
  setDeformationScale: (scale) => set({ deformationScale: clampScale(scale) }),
  setOverlayVisible: (overlayVisible) => set({ overlayVisible }),
}));
