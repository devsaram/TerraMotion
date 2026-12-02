import { Pause, Play, Plus, Video } from 'lucide-react';
import { useAppStore, useEditorStore, useTimelineStore } from '@/store';
import type { MapController } from '@/engine/map/MapController';
import type { TerritoryStatus } from '@/types';
import { formatHistoricalTime } from '@/utils/timeFormat';

interface MultiTrackTimelineProps {
  mapController: MapController | null;
}

const STATUS_SHORT: Record<TerritoryStatus, string> = {
  CORE: '본국',
  OCCUPIED: '점령',
  DISPUTED: '분쟁',
  UNCERTAIN: '불명확',
};

/**
 * 시간 구간(startTime ~ endTime)이 겹치는 클립들을 서로 겹치지 않는 서브 레인(행)으로 자동 배치
 */
export function packIntervalsIntoLanes<
  T extends { startTime: number; endTime: number },
>(items: T[]): T[][] {
  const sorted = [...items].sort(
    (a, b) => a.startTime - b.startTime || a.endTime - b.endTime
  );
  const lanes: T[][] = [];

  for (const item of sorted) {
    let placed = false;
    for (const lane of lanes) {
      const last = lane[lane.length - 1];
      if (last.endTime <= item.startTime) {
        lane.push(item);
        placed = true;
        break;
      }
    }
    if (!placed) {
      lanes.push([item]);
    }
  }

  return lanes;
}

/**
 * Section 4.2: 하단 멀티트랙 타임라인
 * - 세력별 독립 영토 트랙 + 동일 세력 내 겹치는 키프레임 자동 서브 레인 분리 (겹침 방지)
 * - 전투/작전 화살표 트랙 + 카메라 워킹 트랙
 */
export function MultiTrackTimeline({ mapController }: MultiTrackTimelineProps) {
  const project = useAppStore((s) => s.project);
  const selection = useAppStore((s) => s.selection);
  const selectTarget = useAppStore((s) => s.selectTarget);
  const upsertCameraKeyframe = useAppStore((s) => s.upsertCameraKeyframe);

  const activeEntityId = useEditorStore((s) => s.activeEntityId);
  const setActiveEntityId = useEditorStore((s) => s.setActiveEntityId);
  const pushUndoSnapshot = useEditorStore((s) => s.pushUndoSnapshot);
  const setStatusMessage = useEditorStore((s) => s.setStatusMessage);

  const currentTime = useTimelineStore((s) => s.currentTime);
  const timeRange = useTimelineStore((s) => s.timeRange);
  const isPlaying = useTimelineStore((s) => s.isPlaying);
  const togglePlay = useTimelineStore((s) => s.togglePlay);
  const setCurrentTime = useTimelineStore((s) => s.setCurrentTime);
  const setScrubbing = useTimelineStore((s) => s.setScrubbing);

  const span = Math.max(1, timeRange.end - timeRange.start);
  const toPercent = (t: number) =>
    Math.min(100, Math.max(0, ((t - timeRange.start) / span) * 100));

  const rulerTicks = Array.from({ length: 6 }, (_, i) => {
    const t = timeRange.start + (span * i) / 5;
    return { pct: (i / 5) * 100, label: formatHistoricalTime(t) };
  });

  const tacticalPathLanes = packIntervalsIntoLanes(project.tacticalPaths);

  const handleAddCameraKeyframe = () => {
    const cam = mapController?.getCameraState();
    if (!cam) return;
    const now = Math.round(currentTime);
    const id = `cam-${Date.now()}`;
    pushUndoSnapshot(project);
    upsertCameraKeyframe({
      id,
      time: now,
      center: cam.center,
      zoom: cam.zoom,
      bearing: cam.bearing,
      pitch: cam.pitch,
      easing: 'easeInOut',
    });
    selectTarget({ kind: 'camera', id }, false);
    setStatusMessage(
      `${formatHistoricalTime(now)} 카메라 키프레임이 추가되었습니다.`
    );
    window.setTimeout(() => setStatusMessage(null), 2400);
  };

  return (
    <section className="flex h-60 shrink-0 flex-col border-t border-slate-800 bg-slate-950">
      {/* 타임라인 컨트롤 바 */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-slate-800 px-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePlay}
            className="flex h-6 w-6 items-center justify-center rounded bg-amber-400 text-slate-950 hover:bg-amber-300"
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
            )}
          </button>
          <span className="font-mono text-xs font-semibold text-amber-300">
            {formatHistoricalTime(currentTime)}
          </span>
        </div>

        <input
          type="range"
          min={timeRange.start}
          max={timeRange.end}
          step={0.5}
          value={currentTime}
          onPointerDown={() => setScrubbing(true)}
          onPointerUp={() => setScrubbing(false)}
          onChange={(e) => setCurrentTime(Number(e.target.value))}
          className="w-1/2 accent-amber-400"
        />

        <span className="text-[11px] text-slate-400">
          {formatHistoricalTime(timeRange.start)} ~{' '}
          {formatHistoricalTime(timeRange.end)}
        </span>
      </div>

      {/* 시간 눈금자 (Ruler) */}
      <div className="flex h-5 shrink-0 border-b border-slate-800/80 bg-slate-900/70 text-[10px] text-slate-400">
        <div className="w-40 shrink-0 border-r border-slate-800 px-3 leading-5 font-medium text-slate-500">
          트랙 ({project.entities.length} 세력)
        </div>
        <div className="relative flex-1">
          {rulerTicks.map((tick) => (
            <span
              key={tick.pct}
              style={{ left: `${tick.pct}%` }}
              className="absolute top-0.5 -translate-x-1/2 whitespace-nowrap first:translate-x-0 last:-translate-x-full"
            >
              {tick.label}
            </span>
          ))}
        </div>
      </div>

      {/* 멀티트랙 스크롤 영역 */}
      <div className="relative flex-1 overflow-y-auto divide-y divide-slate-800/80 text-xs">
        {/* 1. 세력별 독립 영토 키프레임 트랙 (겹침 없는 서브 레인 자동 배치) */}
        {project.entities.map((entity) => {
          const entityKeyframes = project.territoryKeyframes.filter(
            (kf) => kf.entityId === entity.id
          );
          const lanes = packIntervalsIntoLanes(entityKeyframes);
          const laneCount = Math.max(1, lanes.length);
          const rowHeightPx = laneCount * 26 + 8;
          const isActiveEntity = activeEntityId === entity.id;

          return (
            <div
              key={entity.id}
              style={{ minHeight: `${rowHeightPx}px` }}
              className="flex items-stretch"
            >
              <button
                type="button"
                onClick={() => {
                  setActiveEntityId(entity.id);
                  selectTarget({ kind: 'entity', id: entity.id }, false);
                }}
                className={`flex w-40 shrink-0 items-center gap-2 border-r border-slate-800 px-3 text-left transition ${
                  isActiveEntity
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-300 hover:bg-slate-900/60'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: entity.color }}
                />
                <span className="truncate font-medium">{entity.name}</span>
                <span className="ml-auto text-[10px] text-slate-500">
                  {entityKeyframes.length}
                </span>
              </button>

              <div className="relative flex-1 bg-slate-900/35 py-1">
                {lanes.length === 0 ? (
                  <div className="flex h-full items-center px-3 text-[10px] text-slate-600">
                    키프레임 없음 (펜툴/자유곡선으로 영토를 그리면 추가됩니다)
                  </div>
                ) : (
                  lanes.map((lane, laneIdx) => (
                    <div
                      key={`${entity.id}-lane-${laneIdx}`}
                      className="relative h-6"
                    >
                      {lane.map((kf) => {
                        const left = toPercent(kf.startTime);
                        const width = Math.max(
                          2.2,
                          toPercent(kf.endTime) - left
                        );
                        const isSelected =
                          selection?.kind === 'territory' &&
                          selection.id === kf.id;

                        return (
                          <button
                            key={kf.id}
                            type="button"
                            onClick={() => {
                              setCurrentTime(kf.startTime);
                              setActiveEntityId(entity.id);
                              selectTarget(
                                { kind: 'territory', id: kf.id },
                                false
                              );
                            }}
                            style={{
                              left: `${left}%`,
                              width: `${width}%`,
                              backgroundColor: `${entity.color}55`,
                              borderColor: isSelected
                                ? '#facc15'
                                : entity.color,
                            }}
                            className={`absolute top-0.5 bottom-0.5 truncate rounded border px-1.5 text-left text-[10px] text-white transition hover:brightness-125 ${
                              isSelected ? 'ring-1 ring-amber-300 z-10' : ''
                            }`}
                            title={`${entity.name} · ${STATUS_SHORT[kf.status]} (${formatHistoricalTime(kf.startTime)} ~ ${formatHistoricalTime(kf.endTime)})`}
                          >
                            <span className="font-semibold">
                              {STATUS_SHORT[kf.status]}
                            </span>{' '}
                            <span className="opacity-80">
                              {Math.round(kf.startTime)}–{Math.round(kf.endTime)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}

        {/* 2. 전투/작전 화살표 트랙 */}
        <div
          style={{
            minHeight: `${Math.max(1, tacticalPathLanes.length) * 24 + 22}px`,
          }}
          className="flex items-stretch"
        >
          <div className="flex w-40 shrink-0 items-center border-r border-slate-800 px-3 font-medium text-slate-300">
            전투 · 작전 화살표
          </div>
          <div className="relative flex-1 bg-slate-900/40 py-1">
            {tacticalPathLanes.map((lane, laneIdx) => (
              <div key={`path-lane-${laneIdx}`} className="relative h-5">
                {lane.map((path) => {
                  const entity = project.entities.find(
                    (e) => e.id === path.entityId
                  );
                  const left = toPercent(path.startTime);
                  const width = Math.max(2.5, toPercent(path.endTime) - left);
                  const isSelected =
                    selection?.kind === 'tacticalPath' &&
                    selection.id === path.id;
                  return (
                    <button
                      key={path.id}
                      type="button"
                      onClick={() => {
                        setCurrentTime((path.startTime + path.endTime) / 2);
                        selectTarget(
                          { kind: 'tacticalPath', id: path.id },
                          false
                        );
                      }}
                      style={{
                        left: `${left}%`,
                        width: `${width}%`,
                        borderColor: isSelected
                          ? '#facc15'
                          : (entity?.color ?? '#f59e0b'),
                      }}
                      className="absolute top-0.5 bottom-0.5 truncate rounded border bg-slate-800/90 px-1 text-left text-[9px] text-amber-200 hover:brightness-125"
                      title={`${path.arrowStyle} · ${path.unitType} (${path.startTime}~${path.endTime})`}
                    >
                      ➔ {path.unitType}
                    </button>
                  );
                })}
              </div>
            ))}

            {/* 교전 마커 행 */}
            <div className="relative h-5">
              {project.battleNodes.map((battle) => (
                <button
                  key={battle.id}
                  type="button"
                  onClick={() => {
                    setCurrentTime(battle.startTime);
                    mapController?.flyTo(battle.coordinate, 6.5);
                    selectTarget({ kind: 'battle', id: battle.id }, false);
                  }}
                  style={{ left: `${toPercent(battle.startTime)}%` }}
                  className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rotate-45 h-3 w-3 border border-yellow-200 bg-red-500 hover:scale-125"
                  title={battle.name}
                />
              ))}
            </div>
          </div>
        </div>

        {/* 3. 카메라 워킹 트랙 */}
        <div className="flex h-10 items-center">
          <div className="flex w-40 shrink-0 items-center justify-between border-r border-slate-800 px-3 font-medium text-slate-300">
            <span className="flex items-center gap-1">
              <Video className="h-3.5 w-3.5 text-sky-400" />
              카메라
            </span>
            <button
              type="button"
              onClick={handleAddCameraKeyframe}
              className="inline-flex items-center gap-0.5 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-300 hover:bg-sky-500/30"
              title="현재 지도 뷰를 카메라 키프레임으로 추가"
            >
              <Plus className="h-3 w-3" />
              추가
            </button>
          </div>
          <div className="relative flex-1 h-full bg-slate-900/40">
            {project.cameraKeyframes.map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => {
                  setCurrentTime(cam.time);
                  mapController?.applyCameraState({
                    center: cam.center,
                    zoom: cam.zoom,
                    bearing: cam.bearing,
                    pitch: cam.pitch,
                  });
                  selectTarget({ kind: 'camera', id: cam.id }, false);
                }}
                style={{ left: `${toPercent(cam.time)}%` }}
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rotate-45 h-3.5 w-3.5 border border-white bg-sky-400 hover:scale-125"
                title={`카메라 (${formatHistoricalTime(cam.time)}, zoom ${cam.zoom})`}
              />
            ))}
          </div>
        </div>

        {/* 현재 시점 플레이헤드 선 */}
        <div
          style={{
            left: `calc(10rem + (100% - 10rem) * ${toPercent(currentTime) / 100})`,
          }}
          className="pointer-events-none absolute top-0 bottom-0 z-20 w-0.5 bg-amber-400"
        />
      </div>
    </section>
  );
}
