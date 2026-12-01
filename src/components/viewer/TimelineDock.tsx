import { useEffect } from 'react';
import { Pause, Play, Video } from 'lucide-react';
import {
  useAppStore,
  useTimelineStore,
  type PlaybackSpeed,
} from '@/store';
import { formatHistoricalTime } from '@/utils/timeFormat';
import type { MapController } from '@/engine/map/MapController';

const SPEEDS: PlaybackSpeed[] = [0.5, 1, 2, 4];

const ERA_PRESETS = [
  { label: '370 백제 전성기', time: 370 },
  { label: '472 한강 쟁탈', time: 472 },
  { label: '475 고구려 남진', time: 475 },
  { label: '553 신라 한강', time: 553 },
  { label: '612 살수 대첩', time: 612 },
  { label: '662 백제 점령', time: 662 },
];

interface TimelineDockProps {
  mapController: MapController | null;
}

export function TimelineDock({ mapController }: TimelineDockProps) {
  const project = useAppStore((s) => s.project);
  const selectTarget = useAppStore((s) => s.selectTarget);

  const currentTime = useTimelineStore((s) => s.currentTime);
  const timeRange = useTimelineStore((s) => s.timeRange);
  const isPlaying = useTimelineStore((s) => s.isPlaying);
  const playbackSpeed = useTimelineStore((s) => s.playbackSpeed);
  const cameraScriptingEnabled = useTimelineStore(
    (s) => s.cameraScriptingEnabled
  );

  const togglePlay = useTimelineStore((s) => s.togglePlay);
  const setCurrentTime = useTimelineStore((s) => s.setCurrentTime);
  const setPlaybackSpeed = useTimelineStore((s) => s.setPlaybackSpeed);
  const setScrubbing = useTimelineStore((s) => s.setScrubbing);
  const setCameraScriptingEnabled = useTimelineStore(
    (s) => s.setCameraScriptingEnabled
  );
  const jumpToTime = useTimelineStore((s) => s.jumpToTime);

  // 키보드 단축키: Space(재생/일시정지), 좌우 화살표(연도 이동)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        useTimelineStore.getState().togglePlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        const step = e.shiftKey ? 1 : 5;
        const st = useTimelineStore.getState();
        st.setCurrentTime(st.currentTime + step);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        const step = e.shiftKey ? 1 : 5;
        const st = useTimelineStore.getState();
        st.setCurrentTime(st.currentTime - step);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const span = Math.max(1, timeRange.end - timeRange.start);

  // 현재 시점에 활성화된 세력 목록 (범례 표시)
  const activeEntityIds = new Set(
    project.territoryKeyframes
      .filter((kf) => kf.startTime <= currentTime && currentTime <= kf.endTime)
      .map((kf) => kf.entityId)
  );
  const activeEntities = project.entities.filter((e) =>
    activeEntityIds.has(e.id)
  );

  return (
    <div className="fixed right-6 bottom-5 left-6 z-20 mx-auto max-w-4xl space-y-2">
      {/* 활성 세력 범례 & 시대 스냅샷 퀵 점프 */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-900/85 px-2.5 py-1 text-[11px] backdrop-blur-md">
          {activeEntities.map((ent) => (
            <span
              key={ent.id}
              className="inline-flex items-center gap-1.5 text-slate-200"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: ent.color }}
              />
              {ent.shortName}
            </span>
          ))}
          <span className="mx-1 text-slate-600">|</span>
          <span className="text-slate-400">빗금: 점령/분쟁 · 점선: 불명확</span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {ERA_PRESETS.map((preset) => (
            <button
              key={preset.time}
              type="button"
              onClick={() => jumpToTime(preset.time)}
              className={`rounded-lg border px-2 py-0.5 text-[11px] backdrop-blur-md transition ${
                Math.abs(currentTime - preset.time) < 2
                  ? 'border-amber-400 bg-amber-400/20 font-semibold text-amber-200'
                  : 'border-slate-700/70 bg-slate-900/80 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* 메인 타임라인 스크러버 독 */}
      <div className="rounded-2xl border border-slate-700/80 bg-slate-900/92 px-5 py-3.5 shadow-2xl backdrop-blur-md">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={togglePlay}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-lg transition hover:bg-amber-300"
            title={isPlaying ? '일시정지 (Space)' : '재생 (Space)'}
          >
            {isPlaying ? (
              <Pause className="h-5 w-5 fill-current" />
            ) : (
              <Play className="ml-0.5 h-5 w-5 fill-current" />
            )}
          </button>

          <div className="w-28 shrink-0">
            <div className="text-lg font-bold tracking-tight text-white">
              {formatHistoricalTime(currentTime)}
            </div>
            <div className="truncate text-[11px] text-slate-400">
              {project.title}
            </div>
          </div>

          {/* 타임라인 스크러버 + 사건 핀 */}
          <div className="relative flex-1 pt-2 pb-1">
            <div className="relative h-6">
              {project.eventPins.map((pin) => {
                const pct = ((pin.time - timeRange.start) / span) * 100;
                return (
                  <button
                    key={pin.id}
                    type="button"
                    title={`${pin.title} (${formatHistoricalTime(pin.time)})`}
                    onClick={() => {
                      jumpToTime(pin.time);
                      mapController?.flyTo(pin.coordinate, 6.2);
                      selectTarget({ kind: 'eventPin', id: pin.id }, true);
                    }}
                    style={{ left: `${Math.min(100, Math.max(0, pct))}%` }}
                    className="absolute top-0 -translate-x-1/2 rounded-full border border-amber-300 bg-amber-500/30 px-1.5 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-400 hover:text-slate-950"
                  >
                    ●
                  </button>
                );
              })}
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
              className="w-full cursor-pointer accent-amber-400"
            />

            <div className="flex justify-between text-[10px] text-slate-400">
              <span>{formatHistoricalTime(timeRange.start)}</span>
              <span className="text-slate-500">Space: 재생 · ←/→: 연도 이동</span>
              <span>{formatHistoricalTime(timeRange.end)}</span>
            </div>
          </div>

          {/* 배속 & 카메라 워킹 토글 */}
          <div className="flex shrink-0 items-center gap-1.5">
            {SPEEDS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => setPlaybackSpeed(spd)}
                className={`rounded-md px-2 py-1 text-xs font-semibold transition ${
                  playbackSpeed === spd
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {spd}x
              </button>
            ))}

            <button
              type="button"
              onClick={() => setCameraScriptingEnabled(!cameraScriptingEnabled)}
              title="카메라 워킹 자동 이동"
              className={`ml-1 rounded-md p-1.5 transition ${
                cameraScriptingEnabled
                  ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/50'
                  : 'bg-slate-800 text-slate-500'
              }`}
            >
              <Video className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
