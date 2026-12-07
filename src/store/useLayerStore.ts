import { create } from 'zustand';
import type { BaseMapStyleId } from '@/types';

export type MapProjectionId = 'mercator' | 'equal-earth';

interface LayerState {
  baseMapStyle: BaseMapStyleId;
  projection: MapProjectionId;
  showModernOverlay: boolean;
  showTerrain: boolean;
  showEntityLabels: boolean;
  showCityLabels: boolean;
  showBattleMarkers: boolean;
  showEventPins: boolean;
  clipToCoastline: boolean;
  hiddenEntityIds: string[];
  lockedEntityIds: string[];

  setBaseMapStyle: (style: BaseMapStyleId) => void;
  setProjection: (projection: MapProjectionId) => void;
  toggleProjection: () => void;
  toggleLayer: (
    key:
      | 'showModernOverlay'
      | 'showTerrain'
      | 'showEntityLabels'
      | 'showCityLabels'
      | 'showBattleMarkers'
      | 'showEventPins'
      | 'clipToCoastline'
  ) => void;
  toggleEntityVisibility: (entityId: string) => void;
  toggleEntityLock: (entityId: string) => void;
}

export const useLayerStore = create<LayerState>((set) => ({
  baseMapStyle: 'historical-terrain',
  projection: 'mercator',
  showModernOverlay: false,
  showTerrain: true,
  showEntityLabels: true,
  showCityLabels: true,
  showBattleMarkers: true,
  showEventPins: true,
  clipToCoastline: true,
  hiddenEntityIds: [],
  lockedEntityIds: [],

  setBaseMapStyle: (baseMapStyle) => set({ baseMapStyle }),

  setProjection: (projection) => set({ projection }),

  toggleProjection: () =>
    set((state) => ({
      projection: state.projection === 'mercator' ? 'equal-earth' : 'mercator',
    })),

  toggleLayer: (key) => set((state) => ({ [key]: !state[key] })),

  toggleEntityVisibility: (entityId) =>
    set((state) => ({
      hiddenEntityIds: state.hiddenEntityIds.includes(entityId)
        ? state.hiddenEntityIds.filter((id) => id !== entityId)
        : [...state.hiddenEntityIds, entityId],
    })),

  toggleEntityLock: (entityId) =>
    set((state) => ({
      lockedEntityIds: state.lockedEntityIds.includes(entityId)
        ? state.lockedEntityIds.filter((id) => id !== entityId)
        : [...state.lockedEntityIds, entityId],
    })),
}));
