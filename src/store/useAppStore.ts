import { create } from 'zustand';
import type {
  AppMode,
  Entity,
  Project,
  SelectionTarget,
  TerritoryKeyframe,
} from '@/types';
import { SAMPLE_PROJECT } from '@/data/sampleScenario';

interface AppState {
  mode: AppMode;
  project: Project;
  selection: SelectionTarget | null;
  drawerOpen: boolean;
  searchQuery: string;

  setMode: (mode: AppMode) => void;
  setProject: (project: Project) => void;
  selectTarget: (target: SelectionTarget | null, openDrawer?: boolean) => void;
  setDrawerOpen: (open: boolean) => void;
  setSearchQuery: (query: string) => void;

  // Editor project mutations
  updateProjectTitle: (title: string) => void;
  addEntity: (entity: Entity) => void;
  updateEntity: (entityId: string, patch: Partial<Entity>) => void;
  upsertTerritoryKeyframe: (keyframe: TerritoryKeyframe) => void;
  replaceTerritoryKeyframes: (
    removeIds: string[],
    addKeyframes: TerritoryKeyframe[]
  ) => void;
  deleteTerritoryKeyframe: (keyframeId: string) => void;
  forkProjectToEditor: () => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  mode: 'viewer',
  project: SAMPLE_PROJECT,
  selection: null,
  drawerOpen: false,
  searchQuery: '',

  setMode: (mode) =>
    set({
      mode,
      drawerOpen: mode === 'viewer' ? get().drawerOpen : false,
    }),

  setProject: (project) => set({ project, selection: null, drawerOpen: false }),

  selectTarget: (target, openDrawer = true) =>
    set({
      selection: target,
      drawerOpen: target ? openDrawer : false,
    }),

  setDrawerOpen: (open) => set({ drawerOpen: open }),

  setSearchQuery: (query) => set({ searchQuery: query }),

  updateProjectTitle: (title) =>
    set((state) => ({
      project: { ...state.project, title },
    })),

  addEntity: (entity) =>
    set((state) => ({
      project: {
        ...state.project,
        entities: [...state.project.entities, entity],
      },
    })),

  updateEntity: (entityId, patch) =>
    set((state) => ({
      project: {
        ...state.project,
        entities: state.project.entities.map((e) =>
          e.id === entityId ? { ...e, ...patch } : e
        ),
      },
    })),

  upsertTerritoryKeyframe: (keyframe) =>
    set((state) => {
      const exists = state.project.territoryKeyframes.some(
        (kf) => kf.id === keyframe.id
      );
      const territoryKeyframes = exists
        ? state.project.territoryKeyframes.map((kf) =>
            kf.id === keyframe.id ? keyframe : kf
          )
        : [...state.project.territoryKeyframes, keyframe];
      return { project: { ...state.project, territoryKeyframes } };
    }),

  replaceTerritoryKeyframes: (removeIds, addKeyframes) =>
    set((state) => {
      const removeSet = new Set(removeIds);
      return {
        project: {
          ...state.project,
          territoryKeyframes: [
            ...state.project.territoryKeyframes.filter(
              (kf) => !removeSet.has(kf.id)
            ),
            ...addKeyframes,
          ],
        },
        selection: addKeyframes[0]
          ? { kind: 'territory', id: addKeyframes[0].id }
          : null,
      };
    }),

  deleteTerritoryKeyframe: (keyframeId) =>
    set((state) => ({
      project: {
        ...state.project,
        territoryKeyframes: state.project.territoryKeyframes.filter(
          (kf) => kf.id !== keyframeId
        ),
      },
      selection:
        state.selection?.kind === 'territory' &&
        state.selection.id === keyframeId
          ? null
          : state.selection,
    })),

  forkProjectToEditor: () =>
    set((state) => ({
      mode: 'editor',
      drawerOpen: false,
      project: {
        ...structuredClone(state.project),
        id: `${state.project.id}-fork-${Date.now()}`,
        title: `${state.project.title} (사본)`,
      },
    })),
}));
