import type { CameraEasing, CameraKeyframe, HistoricalTimestamp } from '@/types';

export interface CameraState {
  center: [number, number];
  zoom: number;
  bearing: number;
  pitch: number;
}

function applyEasing(t: number, easing: CameraEasing): number {
  const c = Math.min(1, Math.max(0, t));
  switch (easing) {
    case 'easeIn':
      return c * c;
    case 'easeOut':
      return 1 - (1 - c) * (1 - c);
    case 'easeInOut':
      return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
    case 'linear':
    default:
      return c;
  }
}

/**
 * Section 3.3: 카메라 워킹(Camera Scripting) 보간
 */
export function interpolateCamera(
  keyframes: CameraKeyframe[],
  currentTime: HistoricalTimestamp
): CameraState | null {
  if (keyframes.length === 0) return null;

  const sorted = [...keyframes].sort((a, b) => a.time - b.time);

  if (currentTime <= sorted[0].time) {
    const k = sorted[0];
    return { center: k.center, zoom: k.zoom, bearing: k.bearing, pitch: k.pitch };
  }

  const last = sorted[sorted.length - 1];
  if (currentTime >= last.time) {
    return {
      center: last.center,
      zoom: last.zoom,
      bearing: last.bearing,
      pitch: last.pitch,
    };
  }

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (currentTime >= a.time && currentTime <= b.time) {
      const span = Math.max(0.0001, b.time - a.time);
      const rawT = (currentTime - a.time) / span;
      const t = applyEasing(rawT, b.easing);

      return {
        center: [
          a.center[0] + (b.center[0] - a.center[0]) * t,
          a.center[1] + (b.center[1] - a.center[1]) * t,
        ],
        zoom: a.zoom + (b.zoom - a.zoom) * t,
        bearing: a.bearing + (b.bearing - a.bearing) * t,
        pitch: a.pitch + (b.pitch - a.pitch) * t,
      };
    }
  }

  return null;
}
