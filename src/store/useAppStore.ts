import { create } from 'zustand';
import type {
  AppMode,
  BattleNode,
  CameraKeyframe,
  Entity,
  Project,
  SelectionTarget,
  TacticalPath,
  TerritoryKeyframe,
} from '@/types';
import { createBlankProject, SAMPLE_PROJECT } from '@/data/sampleScenario';
import { saveProjectToLocalStorage } from '@/services/projectStorage';
import type { TimeRange } from '@/types';

export type AppTheme = 'dark' | 'light';

const THEME_STORAGE_KEY = 'terramotion:theme';

function loadInitialTheme(): AppTheme {
  if (typeof window === 'undefined') return 'dark';
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  const theme: AppTheme = saved === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  return theme;
}

interface AppState {
  mode: AppMode;
  theme: AppTheme;
  project: Project;
  selection: SelectionTarget | null;
  drawerOpen: boolean;
  searchQuery: string;

  setMode: (mode: AppMode) => void;
  setTheme: (theme: AppTheme) => void;
  toggleTheme: () => void;
  setProject: (project: Project) => void;
  selectTarget: (target: SelectionTarget | null, openDrawer?: boolean) => void;
  setDrawerOpen: (open: boolean) => void;
  setSearchQuery: (query: string) => void;

  // Editor project mutations
  updateProjectTitle: (title: string) => void;
  updateProjectTimeRange: (timeRange: TimeRange) => void;
  startBlankProject: (options?: {
    title?: string;
    timeRange?: TimeRange;
    regionId?: string;
  }) => Project;
  loadSampleProject: () => Project;
  addEntity: (entity: Entity) => void;
  updateEntity: (entityId: string, patch: Partial<Entity>) => void;
  upsertTerritoryKeyframe: (keyframe: TerritoryKeyframe) => void;
  replaceTerritoryKeyframes: (
    removeIds: string[],
    addKeyframes: TerritoryKeyframe[]
  ) => void;
  deleteTerritoryKeyframe: (keyframeId: string) => void;
  upsertCameraKeyframe: (keyframe: CameraKeyframe) => void;
  deleteCameraKeyframe: (keyframeId: string) => void;
  upsertTacticalPath: (path: TacticalPath) => void;
  deleteTacticalPath: (pathId: string) => void;
  upsertBattleNode: (battle: BattleNode) => void;
  deleteBattleNode: (battleId: string) => void;
  forkProjectToEditor: () => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  mode: 'home',
  theme: loadInitialTheme(),
  project: SAMPLE_PROJECT,
  selection: null,
  drawerOpen: false,
  searchQuery: '',

  setMode: (mode) =>
    set({
      mode,
      drawerOpen: mode === 'viewer' ? get().drawerOpen : false,
    }),

  setTheme: (theme) => {
    if (typeof window !== 'undefined') {
      document.documentElement.dataset.theme = theme;
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
    set({ theme });
  },

  toggleTheme: () => {
    const next: AppTheme = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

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

  updateProjectTimeRange: (timeRange) =>
    set((state) => ({
      project: { ...state.project, timeRange },
    })),

  startBlankProject: (options) => {
    const blank = createBlankProject(options);
    set({
      mode: 'editor',
      project: blank,
      selection: null,
      drawerOpen: false,
    });
    return blank;
  },

  loadSampleProject: () => {
    const sample = structuredClone(SAMPLE_PROJECT);
    set({
      project: sample,
      selection: null,
      drawerOpen: false,
    });
    return sample;
  },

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

  upsertCameraKeyframe: (keyframe) =>
    set((state) => {
      const exists = state.project.cameraKeyframes.some(
        (c) => c.id === keyframe.id
      );
      const cameraKeyframes = exists
        ? state.project.cameraKeyframes.map((c) =>
            c.id === keyframe.id ? keyframe : c
          )
        : [...state.project.cameraKeyframes, keyframe];
      return { project: { ...state.project, cameraKeyframes } };
    }),

  deleteCameraKeyframe: (keyframeId) =>
    set((state) => ({
      project: {
        ...state.project,
        cameraKeyframes: state.project.cameraKeyframes.filter(
          (c) => c.id !== keyframeId
        ),
      },
      selection:
        state.selection?.kind === 'camera' && state.selection.id === keyframeId
          ? null
          : state.selection,
    })),

  upsertTacticalPath: (path) =>
    set((state) => {
      const exists = state.project.tacticalPaths.some((p) => p.id === path.id);
      const tacticalPaths = exists
        ? state.project.tacticalPaths.map((p) => (p.id === path.id ? path : p))
        : [...state.project.tacticalPaths, path];
      return { project: { ...state.project, tacticalPaths } };
    }),

  deleteTacticalPath: (pathId) =>
    set((state) => ({
      project: {
        ...state.project,
        tacticalPaths: state.project.tacticalPaths.filter(
          (p) => p.id !== pathId
        ),
      },
      selection:
        state.selection?.kind === 'tacticalPath' &&
        state.selection.id === pathId
          ? null
          : state.selection,
    })),

  upsertBattleNode: (battle) =>
    set((state) => {
      const exists = state.project.battleNodes.some((b) => b.id === battle.id);
      const battleNodes = exists
        ? state.project.battleNodes.map((b) =>
            b.id === battle.id ? battle : b
          )
        : [...state.project.battleNodes, battle];
      return { project: { ...state.project, battleNodes } };
    }),

  deleteBattleNode: (battleId) =>
    set((state) => ({
      project: {
        ...state.project,
        battleNodes: state.project.battleNodes.filter((b) => b.id !== battleId),
      },
      selection:
        state.selection?.kind === 'battle' && state.selection.id === battleId
          ? null
          : state.selection,
    })),

  forkProjectToEditor: () =>
    set((state) => {
      const forked: Project = {
        ...structuredClone(state.project),
        id: `${state.project.id}-fork-${Date.now()}`,
        title: `${state.project.title} (사본)`,
      };
      saveProjectToLocalStorage(forked);
      return {
        mode: 'editor',
        drawerOpen: false,
        project: forked,
      };
    }),
}));
