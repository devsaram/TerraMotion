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

/**
 * 펜툴 세부 모드:
 * - auto: 클릭 = 직선 리니어, 클릭+드래그 = 베지어 핸들 곡선
 * - linear: 강제 직선(리니어) 모드 (드래그해도 핸들 없이 직선 정점만 생성)
 */
export type PenSubMode = 'auto' | 'linear';

export interface ReferenceImageOverlay {
  url: string;
  fileName: string;
  visible: boolean;
  /** true일 때 지도 위 이미지에 이동/크기/회전 자유변형 핸들을 표시 */
  transforming: boolean;
  opacity: number;
  center: [number, number]; // [lng, lat]
  halfWidthDeg: number;
  halfHeightDeg: number;
  rotationDeg: number;
}

interface EditorState {
  activeTool: EditorTool;
  penSubMode: PenSubMode;
  activeEntityId: string;
  snappingEnabled: boolean;
  coastlineClipEnabled: boolean;
  sharedBorderSyncEnabled: boolean;
  freehandSimplifyTolerance: number;
  saveStatus: SaveStatus;
  referenceImage: ReferenceImageOverlay | null;
  /** merge 모드에서 합칠 영토 키프레임 ID 2개를 순차 선택 */
  mergeCandidateIds: string[];
  /** 현재 정점(Vertex) 편집 중인 TerritoryKeyframe ID */
  editingVerticesKeyframeId: string | null;
  statusMessage: string | null;
  undoStack: Project[];
  redoStack: Project[];

  setActiveTool: (tool: EditorTool) => void;
  setPenSubMode: (mode: PenSubMode) => void;
  setActiveEntityId: (entityId: string) => void;
  toggleSnapping: () => void;
  toggleCoastlineClip: () => void;
  toggleSharedBorderSync: () => void;
  setFreehandSimplifyTolerance: (tolerance: number) => void;
  setSaveStatus: (status: SaveStatus) => void;
  setReferenceImage: (overlay: ReferenceImageOverlay | null) => void;
  updateReferenceImage: (patch: Partial<ReferenceImageOverlay>) => void;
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
  penSubMode: 'auto',
  activeEntityId: SAMPLE_PROJECT.entities[0]?.id ?? '',
  snappingEnabled: true,
  coastlineClipEnabled: true,
  sharedBorderSyncEnabled: true,
  freehandSimplifyTolerance: 0.025,
  saveStatus: 'saved',
  referenceImage: null,
  mergeCandidateIds: [],
  editingVerticesKeyframeId: null,
  statusMessage: null,
  undoStack: [],
  redoStack: [],

  setActiveTool: (activeTool) =>
    set((state) => ({
      activeTool,
      mergeCandidateIds: activeTool === 'merge' ? state.mergeCandidateIds : [],
      editingVerticesKeyframeId:
        activeTool === 'select' ? state.editingVerticesKeyframeId : null,
      // 펜툴/자유곡선 등 그리기 도구 선택 시 이미지 변형 핸들을 자동 잠금해 따라 그리기에 방해되지 않도록 함
      referenceImage:
        activeTool !== 'select' && state.referenceImage?.transforming
          ? { ...state.referenceImage, transforming: false }
          : state.referenceImage,
    })),

  setPenSubMode: (penSubMode) => set({ penSubMode }),

  setActiveEntityId: (activeEntityId) => set({ activeEntityId }),

  toggleSnapping: () =>
    set((state) => ({ snappingEnabled: !state.snappingEnabled })),

  toggleCoastlineClip: () =>
    set((state) => ({ coastlineClipEnabled: !state.coastlineClipEnabled })),

  toggleSharedBorderSync: () =>
    set((state) => ({
      sharedBorderSyncEnabled: !state.sharedBorderSyncEnabled,
    })),

  setFreehandSimplifyTolerance: (freehandSimplifyTolerance) =>
    set({ freehandSimplifyTolerance }),

  setSaveStatus: (saveStatus) => set({ saveStatus }),

  setReferenceImage: (referenceImage) => set({ referenceImage }),

  updateReferenceImage: (patch) =>
    set((state) => ({
      referenceImage: state.referenceImage
        ? { ...state.referenceImage, ...patch }
        : null,
    })),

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
