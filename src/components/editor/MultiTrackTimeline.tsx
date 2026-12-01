import { Pause, Play, Plus, Video } from 'lucide-react';
import { useAppStore, useEditorStore, useTimelineStore } from '@/store';
import type { MapController } from '@/engine/map/MapController';
import { formatHistoricalTime } from '@/utils/timeFormat';

interface MultiTrackTimelineProps {
  mapController: MapController | null;
}

/**
 * Section 4.2: 하단 멀티트랙 타임라인
 * - 가로축(시간), 세로축(영토 / 전투·유닛 / 카메라 트랙)
 * - 다이아몬드 키프레임 배치 및 현재 지도 뷰 카메라 키프레임 캡처 지원
 */
export function MultiTrackTimeline({ mapController }: MultiTrackTimelineProps) {
  const project = useAppStore((s) => s.project);
  const selectTarget = useAppStore((s) => s.selectTarget);
  const upsertCameraKeyframe = useAppStore((s) => s.upsertCameraKeyframe);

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
    setStatusMessage(`${formatHistoricalTime(now)} 카메라 키프레임이 추가되었습니다.`);
    window.setTimeout(() => setStatusMessage(null), 2400);
  };

  return (
    <section className="flex h-52 shrink-0 flex-col border-t border-slate-800 bg-slate-950">
      {/* 타임라인 컨트롤 바 */}
      <div className="flex h-9 items-center justify-between border-b border-slate-800 px-3">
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

      {/* 멀티트랙 영역 */}
      <div className="relative flex-1 overflow-y-auto divide-y divide-slate-800/80 text-xs">
        {/* 1. 영토 키프레임 트랙 */}
        <div className="flex h-12 items-center">
          <div className="w-40 shrink-0 border-r border-slate-800 px-3 font-medium text-slate-300">
            영토 키프레임
          </div>
          <div className="relative flex-1 h-full bg-slate-900/40">
            {project.territoryKeyframes.map((kf) => {
              const entity = project.entities.find((e) => e.id === kf.entityId);
              const left = toPercent(kf.startTime);
              const width = Math.max(2, toPercent(kf.endTime) - left);
              return (
                <button
                  key={kf.id}
                  type="button"
                  onClick={() => {
                    setCurrentTime(kf.startTime);
                    selectTarget({ kind: 'territory', id: kf.id }, false);
                  }}
                  style={{
                    left: `${left}%`,
                    width: `${width}%`,
                    backgroundColor: `${entity?.color ?? '#64748b'}55`,
                    borderColor: entity?.color ?? '#94a3b8',
                  }}
                  className="absolute top-2 bottom-2 truncate rounded border px-1.5 text-left text-[10px] text-white hover:brightness-125"
                  title={`${entity?.name ?? kf.entityId} (${kf.startTime}~${kf.endTime})`}
                >
                  {entity?.shortName}
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. 전투/유닛/화살표 트랙 */}
        <div className="flex h-12 items-center">
          <div className="w-40 shrink-0 border-r border-slate-800 px-3 font-medium text-slate-300">
            전투 · 작전 화살표
          </div>
          <div className="relative flex-1 h-full bg-slate-900/40">
            {project.tacticalPaths.map((path) => {
              const entity = project.entities.find((e) => e.id === path.entityId);
              const left = toPercent(path.startTime);
              const width = Math.max(2.5, toPercent(path.endTime) - left);
              return (
                <button
                  key={path.id}
                  type="button"
                  onClick={() => {
                    setCurrentTime((path.startTime + path.endTime) / 2);
                    selectTarget({ kind: 'tacticalPath', id: path.id }, false);
                  }}
                  style={{
                    left: `${left}%`,
                    width: `${width}%`,
                    borderColor: entity?.color ?? '#f59e0b',
                  }}
                  className="absolute top-1.5 h-4 truncate rounded border bg-slate-800/90 px-1 text-left text-[9px] text-amber-200 hover:brightness-125"
                  title={`${path.arrowStyle} · ${path.unitType}`}
                >
                  ➔ {path.unitType}
                </button>
              );
            })}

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
                className="absolute bottom-1.5 -translate-x-1/2 rotate-45 h-3.5 w-3.5 border border-yellow-200 bg-red-500 hover:scale-125"
                title={battle.name}
              />
            ))}
          </div>
        </div>

        {/* 3. 카메라 워킹 트랙 */}
        <div className="flex h-12 items-center">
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
          className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-amber-400"
        />
      </div>
    </section>
  );
}
