import { useEffect, useState } from 'react';
import { MapCanvas } from '@/components/map/MapCanvas';
import { StartScreen } from '@/components/home/StartScreen';
import { ViewerLayout } from '@/components/viewer/ViewerLayout';
import { EditorLayout } from '@/components/editor/EditorLayout';
import type { MapController } from '@/engine/map/MapController';
import { useAppStore, useTimelineStore } from '@/store';
import { parseDeepLink } from '@/services/timelineBridge';
import {
  loadProjectFromIndexedDBCache,
  saveProjectToIndexedDBCache,
} from '@/services/projectStorage';

export function App() {
  const [mapController, setMapController] = useState<MapController | null>(null);

  const mode = useAppStore((s) => s.mode);
  const setMode = useAppStore((s) => s.setMode);
  const project = useAppStore((s) => s.project);
  const setProject = useAppStore((s) => s.setProject);
  const selectTarget = useAppStore((s) => s.selectTarget);
  const jumpToTime = useTimelineStore((s) => s.jumpToTime);
  const setTimeRange = useTimelineStore((s) => s.setTimeRange);

  // Section 5.3 & 6.4: 초기 마운트 시 딥링크 반영 + L2 IndexedDB 캐시 로드/워밍업
  useEffect(() => {
    const { scenario, time, focus } = parseDeepLink();

    if (scenario || time !== undefined || focus) {
      setMode('viewer');
    }

    if (scenario) {
      loadProjectFromIndexedDBCache(scenario).then((cached) => {
        if (cached) {
          setProject(cached);
          setTimeRange(cached.timeRange);
        }
      });
    } else {
      // 기본 샘플 시나리오를 L2 IndexedDB(TopoJSON 청크 포함)에 비동기 프리캐싱
      void saveProjectToIndexedDBCache(useAppStore.getState().project);
    }

    if (time !== undefined) {
      jumpToTime(time);
    }
    if (focus) {
      const matchedPin = project.eventPins.find(
        (p) => p.id === focus || p.externalTimelineEventId === focus
      );
      if (matchedPin) {
        selectTarget({ kind: 'eventPin', id: matchedPin.id }, true);
        return;
      }
      const matchedBattle = project.battleNodes.find((b) => b.id === focus);
      if (matchedBattle) {
        selectTarget({ kind: 'battle', id: matchedBattle.id }, true);
        return;
      }
      const matchedKf = project.territoryKeyframes.find((k) => k.id === focus);
      if (matchedKf) {
        selectTarget({ kind: 'territory', id: matchedKf.id }, true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (mode === 'home') {
    return <StartScreen />;
  }

  if (mode === 'editor') {
    return (
      <EditorLayout mapController={mapController}>
        <MapCanvas onControllerReady={setMapController} />
      </EditorLayout>
    );
  }

  return (
    <div className="relative h-full w-full">
      <MapCanvas onControllerReady={setMapController} />
      {mode === 'viewer' && <ViewerLayout mapController={mapController} />}
    </div>
  );
}

export default App;
