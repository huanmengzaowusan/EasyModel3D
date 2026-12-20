import { create } from 'zustand';
import { createEmptyProject, type ProjectDocument } from '../core/types/document';

export interface DocumentState {
  document: ProjectDocument;
  selectedObjectId: string | null;
  dirty: boolean;
  selectObject: (id: string | null) => void;
  setProjectName: (name: string) => void;
  resetDocument: (name?: string) => void;
}

export const useDocumentStore = create<DocumentState>()((set) => ({
  document: createEmptyProject(),
  selectedObjectId: null,
  dirty: false,
  selectObject: (id) => set({ selectedObjectId: id }),
  setProjectName: (name) =>
    set((state) => ({ document: { ...state.document, name }, dirty: true })),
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
