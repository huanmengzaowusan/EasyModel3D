import { create } from 'zustand';
import type { RecentProjectEntry } from '../core/project/schema';

/** 可恢复的自动保存内容。 */
export interface RecoveryCandidate {
  /** 自动保存的工程文件文本。 */
  content: string;
  /** 自动保存元信息。 */
  meta: {
    projectId: string;
    projectName: string;
    filePath: string | null;
  };
  /** 自动保存时间（ISO 8601）。 */
  savedAt: string;
}

export interface ProjectState {
  /** 最近打开的工程列表，由主进程持久化。 */
  recentProjects: RecentProjectEntry[];
  /** 当前工程的创建时间（ISO 8601），写入文件 manifest。 */
  createdAt: string;
  /** 待用户确认的自动保存恢复内容。 */
  recovery: RecoveryCandidate | null;
  setRecentProjects: (entries: RecentProjectEntry[]) => void;
  setCreatedAt: (value: string) => void;
  setRecovery: (candidate: RecoveryCandidate | null) => void;
}

export const useProjectStore = create<ProjectState>()((set) => ({
  recentProjects: [],
  createdAt: new Date().toISOString(),
  recovery: null,
  setRecentProjects: (entries) => set({ recentProjects: entries }),
  setCreatedAt: (value) => set({ createdAt: value }),
  setRecovery: (candidate) => set({ recovery: candidate }),
}));
