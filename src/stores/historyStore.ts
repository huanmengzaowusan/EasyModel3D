import { create } from 'zustand';
import type { HistorySnapshot } from '../core/history/history';

/** 历史状态的初始快照：没有任何可撤销 / 可重做的操作。 */
const EMPTY_SNAPSHOT: HistorySnapshot = {
  canUndo: false,
  canRedo: false,
  undoLabel: null,
  redoLabel: null,
  undoDepth: 0,
  redoDepth: 0,
};

/**
 * 撤销 / 重做状态存储。
 *
 * 只保存历史栈的只读快照，供工具栏、菜单栏决定按钮可用状态；
 * 历史栈本体由 `src/modules/history/historyService.ts` 持有。
 */
export interface HistoryState extends HistorySnapshot {
  /** 用历史服务的最新快照覆盖当前状态。 */
  sync: (snapshot: HistorySnapshot) => void;
  /** 清空历史状态。 */
  reset: () => void;
}

export const useHistoryStore = create<HistoryState>()((set) => ({
  ...EMPTY_SNAPSHOT,
  sync: (snapshot) => set({ ...snapshot }),
  reset: () => set({ ...EMPTY_SNAPSHOT }),
}));
