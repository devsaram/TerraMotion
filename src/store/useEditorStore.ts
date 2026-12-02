import { create } from 'zustand';
import type { Project } from '@/types';
import { SAMPLE_PROJECT } from '@/data/sampleScenario';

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
  activeEntityId: string;
  snappingEnabled: boolean;
  coastlineClipEnabled: boolean;
  freehandSimplifyTolerance: number;
  saveStatus: SaveStatus;
  /** merge 모드에서 합칠 영토 키프레임 ID 2개를 순차 선택 */
  mergeCandidateIds: string[];
  /** 현재 정점(Vertex) 편집 중인 TerritoryKeyframe ID */
  editingVerticesKeyframeId: string | null;
  statusMessage: string | null;
  undoStack: Project[];
  redoStack: Project[];

  setActiveTool: (tool: EditorTool) => void;
  setActiveEntityId: (entityId: string) => void;
  toggleSnapping: () => void;
  toggleCoastlineClip: () => void;
  setFreehandSimplifyTolerance: (tolerance: number) => void;
  setSaveStatus: (status: SaveStatus) => void;
  toggleMergeCandidate: (keyframeId: string) => string[];
  clearMergeCandidates: () => void;
  setEditingVerticesKeyframeId: (keyframeId: string | null) => void;
  setStatusMessage: (message: string | null) => void;
  pushUndoSnapshot: (snapshot: Project) => void;
  popUndo: (current: Project) => Project | null;
  popRedo: (current: Project) => Project | null;
  clearHistory: () => void;
}

const MAX_HISTORY = 30;

export const useEditorStore = create<EditorState>((set, get) => ({
  activeTool: 'select',
  activeEntityId: SAMPLE_PROJECT.entities[0]?.id ?? '',
  snappingEnabled: true,
  coastlineClipEnabled: true,
  freehandSimplifyTolerance: 0.025,
  saveStatus: 'saved',
  mergeCandidateIds: [],
  editingVerticesKeyframeId: null,
  statusMessage: null,
  undoStack: [],
  redoStack: [],

  setActiveTool: (activeTool) =>
    set({
      activeTool,
      mergeCandidateIds: activeTool === 'merge' ? get().mergeCandidateIds : [],
      editingVerticesKeyframeId:
        activeTool === 'select' ? get().editingVerticesKeyframeId : null,
    }),

  setActiveEntityId: (activeEntityId) => set({ activeEntityId }),

  toggleSnapping: () =>
    set((state) => ({ snappingEnabled: !state.snappingEnabled })),

  toggleCoastlineClip: () =>
    set((state) => ({ coastlineClipEnabled: !state.coastlineClipEnabled })),

  setFreehandSimplifyTolerance: (freehandSimplifyTolerance) =>
    set({ freehandSimplifyTolerance }),

  setSaveStatus: (saveStatus) => set({ saveStatus }),

  toggleMergeCandidate: (keyframeId) => {
    const current = get().mergeCandidateIds;
    const next = current.includes(keyframeId)
      ? current.filter((id) => id !== keyframeId)
      : [...current, keyframeId].slice(-2);
    set({ mergeCandidateIds: next });
    return next;
  },

  clearMergeCandidates: () => set({ mergeCandidateIds: [] }),

  setEditingVerticesKeyframeId: (editingVerticesKeyframeId) =>
    set({ editingVerticesKeyframeId }),

  setStatusMessage: (statusMessage) => set({ statusMessage }),

  pushUndoSnapshot: (snapshot) =>
    set((state) => ({
      undoStack: [
        ...state.undoStack.slice(-(MAX_HISTORY - 1)),
        structuredClone(snapshot),
      ],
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
