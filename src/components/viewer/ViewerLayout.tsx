import type { MapController } from '@/engine/map/MapController';
import { FloatingSearchAndLayers } from './FloatingSearchAndLayers';
import { ViewerTopActions } from './ViewerTopActions';
import { DetailDrawer } from './DetailDrawer';
import { TimelineDock } from './TimelineDock';

interface ViewerLayoutProps {
  mapController: MapController | null;
}

/**
 * Section 4.1: 뷰어 모드 (Viewer Mode) — 풀스크린 몰입형 오버레이 레이아웃
 */
export function ViewerLayout({ mapController }: ViewerLayoutProps) {
  return (
    <>
      <FloatingSearchAndLayers mapController={mapController} />
      <ViewerTopActions />
      <DetailDrawer mapController={mapController} />
      <TimelineDock mapController={mapController} />
    </>
  );
}
