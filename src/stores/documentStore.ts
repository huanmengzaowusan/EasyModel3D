import { create } from 'zustand';
import { createEmptyProject, type ModelObject, type ProjectDocument } from '../core/types/document';

export interface DocumentState {
  document: ProjectDocument;
  selectedObjectId: string | null;
  dirty: boolean;
  selectObject: (id: string | null) => void;
  setProjectName: (name: string) => void;
  /** 追加模型对象；ID 与已有对象重复时抛出错误，不写入文档。 */
  addObject: (object: ModelObject) => void;
  /** 设置对象显隐；对象不存在时不做任何修改。 */
  setObjectVisibility: (id: string, visible: boolean) => void;
  /** 切换对象显隐。 */
  toggleObjectVisibility: (id: string) => void;
  resetDocument: (name?: string) => void;
}

export const useDocumentStore = create<DocumentState>()((set, get) => ({
  document: createEmptyProject(),
  selectedObjectId: null,
  dirty: false,
  selectObject: (id) => set({ selectedObjectId: id }),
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
  resetDocument: (name) =>
    set({ document: createEmptyProject(name), selectedObjectId: null, dirty: false }),
}));

export function selectSelectedObject(
  state: DocumentState,
): ProjectDocument['objects'][number] | null {
  if (!state.selectedObjectId) {
    return null;
  }
  return state.document.objects.find((object) => object.id === state.selectedObjectId) ?? null;
}
