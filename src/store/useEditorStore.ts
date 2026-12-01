import { create } from 'zustand';
import type { Project } from '@/types';

export type EditorTool =
  | 'select'
  | 'pen'
  | 'freehand'
  | 'split'
  | 'merge'
  | 'arrow'
  | 'unit'
  | 'battle';

export type SaveStatus = 'saved' | 'saving' | 'unsaved';

interface EditorState {
  activeTool: EditorTool;
  snappingEnabled: boolean;
  saveStatus: SaveStatus;
  undoStack: Project[];
  redoStack: Project[];

  setActiveTool: (tool: EditorTool) => void;
  toggleSnapping: () => void;
  setSaveStatus: (status: SaveStatus) => void;
  pushUndoSnapshot: (snapshot: Project) => void;
  popUndo: (current: Project) => Project | null;
  popRedo: (current: Project) => Project | null;
  clearHistory: () => void;
}

const MAX_HISTORY = 30;

export const useEditorStore = create<EditorState>((set, get) => ({
  activeTool: 'select',
  snappingEnabled: true,
  saveStatus: 'saved',
  undoStack: [],
  redoStack: [],

  setActiveTool: (activeTool) => set({ activeTool }),
  toggleSnapping: () =>
    set((state) => ({ snappingEnabled: !state.snappingEnabled })),
  setSaveStatus: (saveStatus) => set({ saveStatus }),

  pushUndoSnapshot: (snapshot) =>
    set((state) => ({
      undoStack: [...state.undoStack.slice(-(MAX_HISTORY - 1)), structuredClone(snapshot)],
      redoStack: [],
      saveStatus: 'unsaved',
    })),

  popUndo: (current) => {
    const { undoStack, redoStack } = get();
    if (undoStack.length === 0) return null;
    const previous = undoStack[undoStack.length - 1];
    set({
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack, structuredClone(current)],
      saveStatus: 'unsaved',
    });
    return previous;
  },

  popRedo: (current) => {
    const { undoStack, redoStack } = get();
    if (redoStack.length === 0) return null;
    const next = redoStack[redoStack.length - 1];
    set({
      redoStack: redoStack.slice(0, -1),
      undoStack: [...undoStack, structuredClone(current)],
      saveStatus: 'unsaved',
    });
    return next;
  },

  clearHistory: () => set({ undoStack: [], redoStack: [] }),
}));
