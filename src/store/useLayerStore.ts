import { create } from 'zustand';
import type { BaseMapStyleId } from '@/types';

interface LayerState {
  baseMapStyle: BaseMapStyleId;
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
