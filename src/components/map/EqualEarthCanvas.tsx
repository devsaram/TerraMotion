import { useEffect, useMemo, useRef, useState } from 'react';
import * as turf from '@turf/turf';
import {
  buildEqualEarthGraticule,
  buildEqualEarthOutline,
  EQUAL_EARTH_MAX_X,
  projectEqualEarth,
  unprojectEqualEarth,
} from '@/engine/map/equalEarthProjection';
import {
  clipTerritoryToCoastline,
  ensureLandMaskLoaded,
  getLoadedLandPolygons,
  isLandMaskReady,
} from '@/engine/gis/coastlineClipper';
import {
  MorphPrecomputeManager,
  resolveKeyframesAtTime,
} from '@/engine/animation/morphing';
import { interpolatePathProgress } from '@/engine/map/layers/BattleLayer';
import {
  useAppStore,
  useLayerStore,
  useQuizStore,
  useTimelineStore,
} from '@/store';
import type { BaseMapStyleId, TerritoryGeometry } from '@/types';

interface EqualEarthCanvasProps {
  onQuizTerritoryPick?: (keyframeId: string) => void;
}

interface ViewportTransform {
  /** Equal Earth 투영 평면에서의 중심 [x, y] */
  centerX: number;
  centerY: number;
  /** 투영 평면 1단위당 CSS 픽셀 수 */
  scale: number;
}

function getThemeColors(styleId: BaseMapStyleId) {
  if (styleId === 'dark-atlas') {
    return {
      backdrop: '#060c16',
      ocean: '#0e1f36',
      oceanStroke: '#1e3a5f',
      graticule: 'rgba(148, 163, 184, 0.14)',
      landFill: '#1e293b',
      landStroke: '#475569',
      labelFill: '#f8fafc',
      labelHalo: 'rgba(15, 23, 42, 0.9)',
    };
  }
  if (styleId === 'historical-minimal') {
    return {
      backdrop: '#dbe4ea',
      ocean: '#cfe0eb',
      oceanStroke: '#94a3b8',
      graticule: 'rgba(71, 85, 105, 0.14)',
      landFill: '#ecebe4',
      landStroke: '#b8b5a6',
      labelFill: '#0f172a',
      labelHalo: 'rgba(255, 255, 255, 0.9)',
    };
  }
  // historical-terrain
  return {
    backdrop: '#b8cedc',
    ocean: '#c7dfed',
    oceanStroke: '#7da1b8',
    graticule: 'rgba(51, 65, 85, 0.14)',
    landFill: '#e6dec8',
    landStroke: '#a89a7e',
    labelFill: '#0f172a',
    labelHalo: 'rgba(255, 255, 255, 0.92)',
  };
}

function createCanvasHatchPattern(
  ctx: CanvasRenderingContext2D,
  cross: boolean
): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 10;
  tile.height = 10;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;

  tctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
  tctx.lineWidth = 1.4;
  tctx.beginPath();
  tctx.moveTo(-2, 12);
  tctx.lineTo(12, -2);
  tctx.stroke();

  if (cross) {
    tctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    tctx.beginPath();
    tctx.moveTo(-2, -2);
    tctx.lineTo(12, 12);
    tctx.stroke();
  }
  return ctx.createPattern(tile, 'repeat');
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return `rgba(239,68,68,${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

export function EqualEarthCanvas({
  onQuizTerritoryPick,
}: EqualEarthCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const morphRef = useRef<MorphPrecomputeManager | null>(null);
  const [landVersion, setLandVersion] = useState(0);
  const [canvasSize, setCanvasSize] = useState({ width: 1200, height: 800 });

  const mode = useAppStore((s) => s.mode);
  const project = useAppStore((s) => s.project);
  const selection = useAppStore((s) => s.selection);

  const currentTime = useTimelineStore((s) => s.currentTime);
  const isScrubbing = useTimelineStore((s) => s.isScrubbing);

  const baseMapStyle = useLayerStore((s) => s.baseMapStyle);
  const showEntityLabels = useLayerStore((s) => s.showEntityLabels);
  const showCityLabels = useLayerStore((s) => s.showCityLabels);
  const showBattleMarkers = useLayerStore((s) => s.showBattleMarkers);
  const showEventPins = useLayerStore((s) => s.showEventPins);
  const clipToCoastline = useLayerStore((s) => s.clipToCoastline);
  const hiddenEntityIds = useLayerStore((s) => s.hiddenEntityIds);

  const quizIndex = useQuizStore((s) => s.currentIndex);
  const quizResults = useQuizStore((s) => s.results);

  const outline = useMemo(() => buildEqualEarthOutline(96), []);
  const graticule = useMemo(() => buildEqualEarthGraticule(), []);

  // 초기 시점: 프로젝트 initialView 중심 기준 (전 세계는 전체가 한눈에 들어오도록)
  const [view, setView] = useState<ViewportTransform>(() => {
    const init = project.initialView;
    const [cx, cy] = init
      ? projectEqualEarth(init.center[0], init.center[1])
      : [0, 0];
    const scale = init ? Math.min(2600, Math.max(180, Math.pow(2, init.zoom) * 32)) : 240;
    return { centerX: cx, centerY: cy, scale };
  });

  // 프로젝트 변경 시 중심/배율 동기화
  const lastProjectIdRef = useRef(project.id);
  useEffect(() => {
    if (lastProjectIdRef.current !== project.id) {
      lastProjectIdRef.current = project.id;
      const init = project.initialView;
      if (init) {
        const [cx, cy] = projectEqualEarth(init.center[0], init.center[1]);
        setView({
          centerX: cx,
          centerY: cy,
          scale: Math.min(2600, Math.max(180, Math.pow(2, init.zoom) * 32)),
        });
      }
    }
  }, [project.id, project.initialView]);

  // 50m 육지 마스크 & 모핑 워커 로드
  useEffect(() => {
    const morph = new MorphPrecomputeManager(() => setLandVersion((v) => v + 1));
    morphRef.current = morph;

    void ensureLandMaskLoaded().then((ok) => {
      if (ok) setLandVersion((v) => v + 1);
    });

    return () => {
      morph.destroy();
      morphRef.current = null;
    };
  }, []);

  // ResizeObserver로 HiDPI 캔버스 크기 추적
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const updateSize = () => {
      setCanvasSize({
        width: Math.max(1, parent.clientWidth),
        height: Math.max(1, parent.clientHeight),
      });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  // 투영 평면 좌표 <-> 화면 CSS 픽셀 변환
  const toScreen = (px: number, py: number): [number, number] => [
    canvasSize.width / 2 + (px - view.centerX) * view.scale,
    canvasSize.height / 2 - (py - view.centerY) * view.scale,
  ];

  const fromScreen = (sx: number, sy: number): [number, number] => [
    view.centerX + (sx - canvasSize.width / 2) / view.scale,
    view.centerY - (sy - canvasSize.height / 2) / view.scale,
  ];

  // 현재 시점의 영토 키프레임 해결 (모핑 + 50m 해안선 클리핑)
  const resolvedKeyframes = useMemo(() => {
    morphRef.current?.precomputeForKeyframes(project.territoryKeyframes);
    const hiddenEntitySet = new Set(hiddenEntityIds);
    const activeQuiz = mode === 'quiz' ? project.quizItems[quizIndex] : undefined;
    const hasAnswered = activeQuiz
      ? quizResults.some((r) => r.quizItemId === activeQuiz.id)
      : false;
    const hiddenKfId =
      activeQuiz?.type === 'DRAW_BORDER' && !hasAnswered
        ? activeQuiz.targetKeyframeOrNodeId
        : null;

    return resolveKeyframesAtTime(project.territoryKeyframes, currentTime, {
      isScrubbing,
      precompute: morphRef.current,
    })
      .filter((kf) => !hiddenEntitySet.has(kf.entityId) && kf.id !== hiddenKfId)
      .map((kf) => {
        if (!clipToCoastline || !isLandMaskReady()) return kf;
        return {
          ...kf,
          geometry: clipTerritoryToCoastline(kf.geometry, kf.renderCacheKey),
        };
      });
  }, [
    project.territoryKeyframes,
    project.quizItems,
    currentTime,
    isScrubbing,
    hiddenEntityIds,
    clipToCoastline,
    mode,
    quizIndex,
    quizResults,
    landVersion,
  ]);

  // 메인 캔버스 렌더링
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvasSize.width * dpr);
    canvas.height = Math.round(canvasSize.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const colors = getThemeColors(baseMapStyle);
    const entityMap = new Map(project.entities.map((e) => [e.id, e]));

    // 1. 배경
    ctx.fillStyle = colors.backdrop;
    ctx.fillRect(0, 0, canvasSize.width, canvasSize.height);

    // 2. Equal Earth 지구 타원(Ocean)
    ctx.save();
    ctx.beginPath();
    outline.forEach(([px, py], i) => {
      const [sx, sy] = toScreen(px, py);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.fillStyle = colors.ocean;
    ctx.fill();
    ctx.strokeStyle = colors.oceanStroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.clip();

    // 3. 경위선(Graticule)
    ctx.strokeStyle = colors.graticule;
    ctx.lineWidth = 1;
    for (const line of graticule) {
      ctx.beginPath();
      line.forEach(([px, py], i) => {
        const [sx, sy] = toScreen(px, py);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    }

    // 4. Natural Earth 1:50m 전 세계 육지
    const drawGeoRing = (ring: number[][]) => {
      for (let i = 0; i < ring.length; i += 1) {
        const [px, py] = projectEqualEarth(ring[i][0], ring[i][1]);
        const [sx, sy] = toScreen(px, py);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
    };

    const lands = getLoadedLandPolygons();
    if (lands.length > 0) {
      ctx.fillStyle = colors.landFill;
      ctx.strokeStyle = colors.landStroke;
      ctx.lineWidth = 0.7;
      for (const poly of lands) {
        ctx.beginPath();
        for (const ring of poly.geometry.coordinates) {
          drawGeoRing(ring);
        }
        ctx.fill();
        ctx.stroke();
      }
    }

    // 5. 영토 폴리곤 (CORE / OCCUPIED / DISPUTED / UNCERTAIN)
    const occupiedHatch = createCanvasHatchPattern(ctx, false);
    const disputedHatch = createCanvasHatchPattern(ctx, true);

    const traceTerritory = (geom: TerritoryGeometry) => {
      ctx.beginPath();
      if (geom.type === 'Polygon') {
        for (const ring of geom.coordinates) drawGeoRing(ring);
      } else {
        for (const poly of geom.coordinates) {
          for (const ring of poly) drawGeoRing(ring);
        }
      }
    };

    for (const kf of resolvedKeyframes) {
      const entity = entityMap.get(kf.entityId);
      if (!entity) continue;
      const isSelected =
        selection?.kind === 'territory' && selection.id === kf.id;

      const alpha = isSelected
        ? 0.78
        : kf.opacity !== undefined
          ? kf.opacity
          : kf.status === 'OCCUPIED'
            ? 0.42
            : kf.status === 'DISPUTED'
              ? 0.38
              : kf.status === 'UNCERTAIN'
                ? 0.28
                : 0.56;

      traceTerritory(kf.geometry);
      ctx.fillStyle = hexToRgba(entity.color, alpha);
      ctx.fill('evenodd');

      if (kf.status === 'OCCUPIED' && occupiedHatch) {
        ctx.fillStyle = occupiedHatch;
        ctx.fill('evenodd');
      } else if (kf.status === 'DISPUTED' && disputedHatch) {
        ctx.fillStyle = disputedHatch;
        ctx.fill('evenodd');
      }

      ctx.save();
      if (kf.status === 'UNCERTAIN') {
        ctx.setLineDash([6, 4]);
      }
      ctx.strokeStyle = isSelected ? '#facc15' : entity.color;
      ctx.lineWidth = isSelected ? 2.8 : 1.5;
      ctx.stroke();
      ctx.restore();
    }

    // 6. 역사 도시/수도
    const activeQuiz = mode === 'quiz' ? project.quizItems[quizIndex] : undefined;
    const hideLabels = activeQuiz?.hiddenLayers.includes('entityLabels') ?? false;
    const hidePins = activeQuiz?.hiddenLayers.includes('eventPins') ?? false;
    const hideBattleLabels =
      activeQuiz?.hiddenLayers.includes('battleLabels') ?? false;

    if (showCityLabels && !hideLabels) {
      ctx.font = '600 11px sans-serif';
      ctx.textAlign = 'center';
      for (const city of project.cities ?? []) {
        if (currentTime < city.startTime || currentTime > city.endTime) continue;
        const [px, py] = projectEqualEarth(city.coordinate[0], city.coordinate[1]);
        const [sx, sy] = toScreen(px, py);

        ctx.beginPath();
        ctx.arc(sx, sy, city.isCapital ? 4 : 2.8, 0, Math.PI * 2);
        ctx.fillStyle = city.isCapital ? '#fef08a' : '#f8fafc';
        ctx.fill();
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        const label = city.isCapital ? `★ ${city.name}` : city.name;
        ctx.lineWidth = 3;
        ctx.strokeStyle = colors.labelHalo;
        ctx.strokeText(label, sx, sy + 14);
        ctx.fillStyle = colors.labelFill;
        ctx.fillText(label, sx, sy + 14);
      }
    }

    // 7. 국가 라벨
    if (showEntityLabels && !hideLabels) {
      ctx.font = '700 13px sans-serif';
      ctx.textAlign = 'center';
      for (const kf of resolvedKeyframes) {
        if (kf.status !== 'CORE' && kf.status !== 'UNCERTAIN') continue;
        const entity = entityMap.get(kf.entityId);
        if (!entity) continue;
        const [px, py] = projectEqualEarth(kf.labelAnchor[0], kf.labelAnchor[1]);
        const [sx, sy] = toScreen(px, py);
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = colors.labelHalo;
        ctx.strokeText(entity.name, sx, sy);
        ctx.fillStyle = colors.labelFill;
        ctx.fillText(entity.name, sx, sy);
      }
    }

    // 8. 작전 화살표 & 교전 마커
    if (showBattleMarkers) {
      for (const path of project.tacticalPaths) {
        if (currentTime < path.startTime || currentTime > path.endTime) continue;
        const progress =
          (currentTime - path.startTime) /
          Math.max(0.001, path.endTime - path.startTime);
        const { sliced, head } = interpolatePathProgress(
          path.coordinates,
          progress
        );
        const color =
          path.arrowStyle === 'NAVAL'
            ? '#2563eb'
            : (entityMap.get(path.entityId)?.color ?? '#ef4444');

        ctx.save();
        if (path.arrowStyle === 'RETREAT' || path.arrowStyle === 'NAVAL') {
          ctx.setLineDash([6, 4]);
        }
        ctx.beginPath();
        sliced.forEach((pt, idx) => {
          const [px, py] = projectEqualEarth(pt[0], pt[1]);
          const [sx, sy] = toScreen(px, py);
          if (idx === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();

        // 선단 화살촉 마커
        const [hpx, hpy] = projectEqualEarth(head[0], head[1]);
        const [hsx, hsy] = toScreen(hpx, hpy);
        ctx.beginPath();
        ctx.arc(hsx, hsy, 5, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      for (const battle of project.battleNodes) {
        if (currentTime < battle.startTime || currentTime > battle.endTime) {
          continue;
        }
        const [px, py] = projectEqualEarth(
          battle.coordinate[0],
          battle.coordinate[1]
        );
        const [sx, sy] = toScreen(px, py);
        const phase = ((currentTime - battle.startTime) * 1.5) % 1;

        ctx.beginPath();
        ctx.arc(sx, sy, 10 + phase * 16, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(254, 240, 138, ${Math.max(0.1, 1 - phase)})`;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(sx, sy, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#dc2626';
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.stroke();

        if (!hideBattleLabels) {
          ctx.font = '700 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#ffffff';
          ctx.strokeText(`⚔ ${battle.name}`, sx, sy + 20);
          ctx.fillStyle = '#991b1b';
          ctx.fillText(`⚔ ${battle.name}`, sx, sy + 20);
        }
      }
    }

    // 9. 연표 사건 핀
    if (showEventPins && !hidePins) {
      for (const pin of project.eventPins) {
        if (Math.abs(pin.time - currentTime) > 25) continue;
        const [px, py] = projectEqualEarth(pin.coordinate[0], pin.coordinate[1]);
        const [sx, sy] = toScreen(px, py);
        ctx.beginPath();
        ctx.arc(sx, sy, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#f59e0b';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    ctx.restore();
  }, [
    canvasSize,
    view,
    baseMapStyle,
    outline,
    graticule,
    resolvedKeyframes,
    project,
    currentTime,
    selection,
    showEntityLabels,
    showCityLabels,
    showBattleMarkers,
    showEventPins,
    mode,
    quizIndex,
    landVersion,
  ]);

  // 드래그 패닝 & 클릭 히트 테스트
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origCenterX: number;
    origCenterY: number;
    moved: boolean;
  } | null>(null);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origCenterX: view.centerX,
      origCenterY: view.centerY,
      moved: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;

    setView((prev) => ({
      ...prev,
      centerX: Math.max(
        -EQUAL_EARTH_MAX_X,
        Math.min(EQUAL_EARTH_MAX_X, drag.origCenterX - dx / prev.scale)
      ),
      centerY: Math.max(-1.4, Math.min(1.4, drag.origCenterY + dy / prev.scale)),
    }));
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.moved) return;

    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // 1) 전투/사건 핀 클릭 판정
    for (const battle of project.battleNodes) {
      if (currentTime < battle.startTime || currentTime > battle.endTime) continue;
      const [px, py] = projectEqualEarth(battle.coordinate[0], battle.coordinate[1]);
      const [bx, by] = toScreen(px, py);
      if (Math.hypot(bx - sx, by - sy) <= 14) {
        if (mode === 'viewer') {
          useTimelineStore.getState().pause();
          useAppStore.getState().selectTarget({ kind: 'battle', id: battle.id }, true);
        } else if (mode === 'editor') {
          useAppStore.getState().selectTarget({ kind: 'battle', id: battle.id }, false);
        }
        return;
      }
    }

    // 2) 역투영으로 영토 폴리곤 클릭 판정
    const [projX, projY] = fromScreen(sx, sy);
    const lngLat = unprojectEqualEarth(projX, projY);
    if (!lngLat) return;

    const pt = turf.point(lngLat);
    for (let i = resolvedKeyframes.length - 1; i >= 0; i -= 1) {
      const kf = resolvedKeyframes[i];
      try {
        if (turf.booleanPointInPolygon(pt, turf.feature(kf.geometry))) {
          if (mode === 'quiz') {
            onQuizTerritoryPick?.(kf.id);
          } else if (mode === 'viewer') {
            useTimelineStore.getState().pause();
            useAppStore
              .getState()
              .selectTarget({ kind: 'territory', id: kf.id }, true);
          } else {
            useAppStore
              .getState()
              .selectTarget({ kind: 'territory', id: kf.id }, false);
          }
          return;
        }
      } catch {
        // ignore invalid ring
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    const zoomFactor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    setView((prev) => {
      const nextScale = Math.min(5000, Math.max(120, prev.scale * zoomFactor));
      const worldX = prev.centerX + (sx - canvasSize.width / 2) / prev.scale;
      const worldY = prev.centerY - (sy - canvasSize.height / 2) / prev.scale;
      return {
        scale: nextScale,
        centerX: worldX - (sx - canvasSize.width / 2) / nextScale,
        centerY: worldY + (sy - canvasSize.height / 2) / nextScale,
      };
    });
  };

  return (
    <div className="relative h-full w-full select-none overflow-hidden">
      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          dragRef.current = null;
        }}
        onWheel={handleWheel}
        className="h-full w-full cursor-grab active:cursor-grabbing"
      />

      {/* 좌측 하단 도법 배지 */}
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-slate-700/70 bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-sky-300 backdrop-blur-md">
        Equal Earth 정적 도법 (면적 왜곡 없음)
      </div>
    </div>
  );
}
