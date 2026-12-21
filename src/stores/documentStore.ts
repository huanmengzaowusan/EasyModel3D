import { create } from 'zustand';
import {
  createEmptyProject,
  isPrimitiveObject,
  type ModelObject,
  type PrimitiveParameters,
  type ProjectDocument,
  type Transform3D,
} from '../core/types/document';

export interface DocumentState {
  document: ProjectDocument;
  selectedObjectId: string | null;
  /**
   * 第二个选中对象 ID。
   *
   * 布尔运算需要两个运算对象：主选对象之外再按住 Ctrl 选择一个即可。
   */
  secondarySelectedObjectId: string | null;
  dirty: boolean;
  /** 当前工程对应的磁盘文件路径；从未保存过时为 null。 */
  currentFilePath: string | null;
  /**
   * 设置当前选中对象 ID。
   *
   * 传入 null 表示清除选择；传入不存在的 ID 时同样按清除处理，
   * 确保「对象已删除但属性面板仍引用旧对象」不会发生。
   */
  selectObject: (id: string | null) => void;
  /**
   * 设置第二个选中对象。
   *
   * 传入 null 清除；传入与主选对象相同的 ID 时按清除处理。
   */
  selectSecondaryObject: (id: string | null) => void;
  setProjectName: (name: string) => void;
  /** 追加模型对象；ID 与已有对象重复时抛出错误，不写入文档。 */
  addObject: (object: ModelObject) => void;
  /** 设置对象显隐；对象不存在时不做任何修改。 */
  setObjectVisibility: (id: string, visible: boolean) => void;
  /** 切换对象显隐。 */
  toggleObjectVisibility: (id: string) => void;
  /** 更新基础几何体的尺寸参数；对象不存在或类型不支持时返回 false。 */
  updateObjectParameters: (id: string, parameters: PrimitiveParameters) => boolean;
  /** 更新对象变换；对象不存在时返回 false。 */
  updateObjectTransform: (id: string, transform: Transform3D) => boolean;
  /** 修改对象名称；对象不存在或名称为空时返回 false。 */
  setObjectName: (id: string, name: string) => boolean;
  /** 删除对象；若删除的是当前选中对象，同时清理选择状态。 */
  removeObject: (id: string) => boolean;
  /**
   * 整体替换模型对象列表。
   *
   * 命令系统按对象 ID 精确回写文档时使用；
   * 替换后若当前选中对象已不存在，会同步清理选中状态。
   */
  replaceObjects: (objects: ModelObject[]) => void;
  /**
   * 写入分析工况；传入 null 表示清除。
   *
   * 工况属于工程级数据，不在建模对象列表内，单独提供入口。
   */
  setSimulation: (simulation: ProjectDocument['simulation']) => void;
  /** 标记工程存在未保存修改。 */
  markDirty: () => void;
  /** 标记工程已保存到指定文件，并清除修改标记。 */
  markSaved: (filePath: string) => void;
  /**
   * 用磁盘上的工程整体替换当前文档。
   *
   * 打开工程与恢复自动保存共用该入口：替换后必须清空选中状态，
   * 避免属性面板引用上一个工程的对象。
   */
  loadDocument: (document: ProjectDocument, filePath: string | null) => void;
  resetDocument: (name?: string) => void;
}

export const useDocumentStore = create<DocumentState>()((set, get) => ({
  document: createEmptyProject(),
  selectedObjectId: null,
  secondarySelectedObjectId: null,
  dirty: false,
  currentFilePath: null,
  selectObject: (id) =>
    set((state) => {
      if (id === null) {
        return { selectedObjectId: null, secondarySelectedObjectId: null };
      }
      const exists = state.document.objects.some((item) => item.id === id);
      return {
        selectedObjectId: exists ? id : null,
        // 主选对象变化时，第二选择对象不再有意义。
        secondarySelectedObjectId: exists ? null : state.secondarySelectedObjectId,
      };
    }),
  selectSecondaryObject: (id) =>
    set((state) => {
      if (id === null) {
        return { secondarySelectedObjectId: null };
      }
      const exists = state.document.objects.some((item) => item.id === id);
      if (!exists || id === state.selectedObjectId) {
        return { secondarySelectedObjectId: null };
      }
      return { secondarySelectedObjectId: id };
    }),
  setProjectName: (name) =>
    set((state) => ({ document: { ...state.document, name }, dirty: true })),
  addObject: (object) => {
    const state = get();
    if (state.document.objects.some((item) => item.id === object.id)) {
      throw new Error(`对象 ID 重复：${object.id}`);
    }
    set((current) => ({
      document: {
        ...current.document,
        objects: [...current.document.objects, object],
      },
      dirty: true,
    }));
  },
  setObjectVisibility: (id, visible) => {
    const state = get();
    if (!state.document.objects.some((item) => item.id === id)) {
      return;
    }
    set((current) => ({
      document: {
        ...current.document,
        objects: current.document.objects.map((item) =>
          item.id === id ? { ...item, visible } : item,
        ),
      },
      dirty: true,
    }));
  },
  toggleObjectVisibility: (id) => {
    const state = get();
    const target = state.document.objects.find((item) => item.id === id);
    if (!target) {
      return;
    }
    state.setObjectVisibility(id, !target.visible);
  },
  updateObjectParameters: (id, parameters) => {
    const state = get();
    const target = state.document.objects.find((item) => item.id === id);
    if (!target || !isPrimitiveObject(target)) {
      return false;
    }
    set((current) => ({
      document: {
        ...current.document,
        objects: current.document.objects.map((item) =>
          item.id === id && isPrimitiveObject(item) ? { ...item, parameters } : item,
        ),
      },
      dirty: true,
    }));
    return true;
  },
  updateObjectTransform: (id, transform) => {
    const state = get();
    if (!state.document.objects.some((item) => item.id === id)) {
      return false;
    }
    set((current) => {
      const objects: ModelObject[] = current.document.objects.map((item) =>
        item.id === id ? { ...item, transform } : item,
      );
      return {
        document: { ...current.document, objects },
        dirty: true,
      };
    });
    return true;
  },
  setObjectName: (id, name) => {
    const state = get();
    const trimmed = name.trim();
    if (!trimmed || !state.document.objects.some((item) => item.id === id)) {
      return false;
    }
    set((current) => ({
      document: {
        ...current.document,
        objects: current.document.objects.map((item) =>
          item.id === id ? { ...item, name: trimmed } : item,
        ),
      },
      dirty: true,
    }));
    return true;
  },
  removeObject: (id) => {
    const state = get();
    if (!state.document.objects.some((item) => item.id === id)) {
      return false;
    }
    set((current) => {
      const objects = current.document.objects.filter((item) => item.id !== id);
      // 1.1.0 多工况：删除网格对象或其源对象时，引用它们的工况连同结果一并移除，
      // 避免悬空引用（与 1.0.x 单工况清除策略保持一致）。
      let simulation = current.document.simulation;
      if (simulation) {
        const invalidatedCaseIds = new Set(
          simulation.cases
            .filter((item) => {
              if (item.meshObjectId === id) {
                return true;
              }
              const mesh = objects.find(
                (object) => object.id === item.meshObjectId && object.kind === 'mesh',
              );
              return mesh?.kind === 'mesh' && mesh.mesh.sourceObjectId === id;
            })
            .map((item) => item.id),
        );
        if (invalidatedCaseIds.size > 0) {
          const cases = simulation.cases.filter((item) => !invalidatedCaseIds.has(item.id));
          // 全部工况被移除时整个仿真状态一并清除，工程回到「尚未创建分析」。
          simulation =
            cases.length === 0
              ? undefined
              : {
                  activeCaseId:
                    simulation.activeCaseId && invalidatedCaseIds.has(simulation.activeCaseId)
                      ? cases[0].id
                      : simulation.activeCaseId,
                  cases,
                  results: simulation.results.filter(
                    (item) => !invalidatedCaseIds.has(item.caseId),
                  ),
                };
        }
      }
      return {
        document: {
          ...current.document,
          objects,
          simulation,
        },
        // 删除的正是当前选中对象时必须清理选择，避免属性面板残留旧引用。
        selectedObjectId: current.selectedObjectId === id ? null : current.selectedObjectId,
        secondarySelectedObjectId:
          current.secondarySelectedObjectId === id ? null : current.secondarySelectedObjectId,
        dirty: true,
      };
    });
    return true;
  },
  replaceObjects: (objects) =>
    set((current) => {
      const stillExists =
        current.selectedObjectId !== null &&
        objects.some((item) => item.id === current.selectedObjectId);
      const secondaryStillExists =
        current.secondarySelectedObjectId !== null &&
        objects.some((item) => item.id === current.secondarySelectedObjectId);
      return {
        document: {
          ...current.document,
          objects,
        },
        // 选中对象已被移除时同步清理，避免属性面板引用失效对象。
        selectedObjectId: stillExists ? current.selectedObjectId : null,
        secondarySelectedObjectId: secondaryStillExists ? current.secondarySelectedObjectId : null,
        dirty: true,
      };
    }),
  setSimulation: (simulation) =>
    set((current) => ({
      document: { ...current.document, simulation },
      dirty: true,
    })),
  markDirty: () => set({ dirty: true }),
  markSaved: (filePath) => set({ currentFilePath: filePath, dirty: false }),
  loadDocument: (document, filePath) =>
    set({
      document,
      selectedObjectId: null,
      secondarySelectedObjectId: null,
      currentFilePath: filePath,
      dirty: false,
    }),
  resetDocument: (name) =>
    set({
      document: createEmptyProject(name),
      selectedObjectId: null,
      secondarySelectedObjectId: null,
      currentFilePath: null,
      dirty: false,
    }),
}));

export function selectSelectedObject(
  state: DocumentState,
): ProjectDocument['objects'][number] | null {
  if (!state.selectedObjectId) {
    return null;
  }
  return state.document.objects.find((object) => object.id === state.selectedObjectId) ?? null;
}

/**
 * 取第二个选中对象（布尔运算的另一个运算对象）。
 *
 * 未设置或引用失效时返回 null。
 */
export function selectSecondarySelectedObject(
  state: DocumentState,
): ProjectDocument['objects'][number] | null {
  if (!state.secondarySelectedObjectId) {
    return null;
  }
  return (
    state.document.objects.find((object) => object.id === state.secondarySelectedObjectId) ?? null
  );
}
