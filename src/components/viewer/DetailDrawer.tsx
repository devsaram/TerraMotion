import { useEffect, useState } from 'react';
import {
  BookOpen,
  Calendar,
  ExternalLink,
  MapPin,
  Shield,
  Swords,
  X,
} from 'lucide-react';
import { useAppStore, useTimelineStore } from '@/store';
import type { MapController } from '@/engine/map/MapController';
import type { TerritoryStatus } from '@/types';
import { formatHistoricalTime } from '@/utils/timeFormat';
import {
  buildExternalTimelineUrl,
  fetchExternalTimelineEvent,
  type ExternalTimelineEvent,
} from '@/services/timelineBridge';

const STATUS_LABELS: Record<TerritoryStatus, { text: string; badgeClass: string }> = {
  CORE: {
    text: '본국 (단색)',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  OCCUPIED: {
    text: '점령지 (빗금)',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  DISPUTED: {
    text: '분쟁지 (교차 빗금)',
    badgeClass: 'bg-red-500/15 text-red-300 border-red-500/30',
  },
  UNCERTAIN: {
    text: '불명확 국경 (점선)',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  },
};

interface DetailDrawerProps {
  mapController: MapController | null;
}

export function DetailDrawer({ mapController }: DetailDrawerProps) {
  const drawerOpen = useAppStore((s) => s.drawerOpen);
  const setDrawerOpen = useAppStore((s) => s.setDrawerOpen);
  const selection = useAppStore((s) => s.selection);
  const selectTarget = useAppStore((s) => s.selectTarget);
  const project = useAppStore((s) => s.project);
  const jumpToTime = useTimelineStore((s) => s.jumpToTime);

  const [ssotEvent, setSsotEvent] = useState<ExternalTimelineEvent | null>(null);

  const activeExternalEventId = (() => {
    if (!selection) return undefined;
    if (selection.kind === 'battle') {
      return project.battleNodes.find((b) => b.id === selection.id)
        ?.externalTimelineEventId;
    }
    if (selection.kind === 'eventPin') {
      return project.eventPins.find((p) => p.id === selection.id)
        ?.externalTimelineEventId;
    }
    return undefined;
  })();

  useEffect(() => {
    let cancelled = false;
    if (!activeExternalEventId) {
      setSsotEvent(null);
      return;
    }
    fetchExternalTimelineEvent(activeExternalEventId).then((data) => {
      if (!cancelled) setSsotEvent(data);
    });
    return () => {
      cancelled = true;
    };
  }, [activeExternalEventId]);

  if (!drawerOpen || !selection) return null;

  const renderSsotCard = () => {
    if (!ssotEvent) return null;
    return (
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
          <BookOpen className="h-3.5 w-3.5" />
          역사 연표 서비스(SSOT) 사건 카드
        </div>
        <p className="text-xs leading-relaxed text-slate-300">
          {ssotEvent.summary}
        </p>
        <div className="flex flex-wrap gap-1">
          {ssotEvent.sources.map((src) => (
            <span
              key={src}
              className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300"
            >
              사료: {src}
            </span>
          ))}
        </div>
      </div>
    );
  };

  const renderContent = () => {
    if (selection.kind === 'territory') {
      const kf = project.territoryKeyframes.find((k) => k.id === selection.id);
      const entity = kf
        ? project.entities.find((e) => e.id === kf.entityId)
        : undefined;
      if (!kf || !entity) return null;

      const statusMeta = STATUS_LABELS[kf.status];
      const relatedPins = project.eventPins.filter(
        (p) =>
          p.focusTargetId === kf.id ||
          (p.time >= kf.startTime && p.time <= kf.endTime)
      );
      const entityCities = (project.cities ?? []).filter(
        (c) =>
          c.entityId === entity.id &&
          c.startTime <= kf.endTime &&
          c.endTime >= kf.startTime
      );

      return (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <span
              className="h-4 w-4 shrink-0 rounded-full ring-2 ring-white/40"
              style={{ backgroundColor: entity.color }}
            />
            <div>
              <h3 className="text-lg font-bold text-white">{entity.name}</h3>
              <p className="text-xs text-slate-400">
                존속 기간: {formatHistoricalTime(entity.lifespan.start)} ~{' '}
                {formatHistoricalTime(entity.lifespan.end)}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-300 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">영토 상태</span>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
              >
                {statusMeta.text}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">키프레임 구간</span>
              <span>
                {formatHistoricalTime(kf.startTime)} ~{' '}
                {formatHistoricalTime(kf.endTime)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">전환 방식</span>
              <span>{kf.transitionType}</span>
            </div>
          </div>

          {entity.description && (
            <p className="text-sm leading-relaxed text-slate-300">
              {entity.description}
            </p>
          )}

          {entityCities.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                주요 도시 / 수도
              </div>
              <div className="flex flex-wrap gap-1.5">
                {entityCities.map((city) => (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => mapController?.flyTo(city.coordinate, 7)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1 text-xs text-slate-200 hover:border-amber-400/60 hover:text-amber-200"
                  >
                    <MapPin className="h-3 w-3 text-amber-300" />
                    {city.isCapital ? `★ ${city.name}` : city.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {relatedPins.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                이 시기의 주요 사건
              </div>
              <div className="space-y-1.5">
                {relatedPins.map((pin) => (
                  <button
                    key={pin.id}
                    type="button"
                    onClick={() => {
                      jumpToTime(pin.time);
                      mapController?.flyTo(pin.coordinate, 6.4);
                      selectTarget({ kind: 'eventPin', id: pin.id }, true);
                    }}
                    className="w-full rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-left transition hover:border-amber-400/50 hover:bg-slate-800/70"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-amber-300">
                      <span>{pin.title}</span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {formatHistoricalTime(pin.time)}
                      </span>
                    </div>
                    {pin.summary && (
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">
                        {pin.summary}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    if (selection.kind === 'battle') {
      const battle = project.battleNodes.find((b) => b.id === selection.id);
      if (!battle) return null;
      const winner = project.entities.find(
        (e) => e.id === battle.winnerEntityId
      );

      return (
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 text-red-400">
            <Swords className="h-5 w-5" />
            <h3 className="text-lg font-bold text-white">{battle.name}</h3>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-300 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-400">지휘관</span>
              <span>
                {battle.commanderA ?? '-'} vs {battle.commanderB ?? '-'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">승리 세력</span>
              <span className="font-semibold text-emerald-400">
                {winner?.name ?? '미상'}
              </span>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-slate-300">
            {battle.summary}
          </p>

          {renderSsotCard()}

          {battle.externalTimelineEventId && (
            <a
              href={buildExternalTimelineUrl(
                battle.externalTimelineEventId,
                battle.startTime
              )}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-medium text-amber-300 hover:bg-slate-700"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              연표 서비스에서 상세 사료 보기
            </a>
          )}
        </div>
      );
    }

    if (selection.kind === 'eventPin') {
      const pin = project.eventPins.find((p) => p.id === selection.id);
      if (!pin) return null;

      return (
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 text-amber-400">
            <Calendar className="h-5 w-5" />
            <div>
              <h3 className="text-lg font-bold text-white">{pin.title}</h3>
              <p className="text-xs text-slate-400">
                {formatHistoricalTime(pin.time)}
              </p>
            </div>
          </div>

          {pin.summary && (
            <p className="text-sm leading-relaxed text-slate-300">
              {pin.summary}
            </p>
          )}

          {renderSsotCard()}

          {pin.externalTimelineEventId && (
            <a
              href={buildExternalTimelineUrl(
                pin.externalTimelineEventId,
                pin.time
              )}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-medium text-amber-300 hover:bg-slate-700"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              연표 사건 카드 열기 ({pin.externalTimelineEventId})
            </a>
          )}
        </div>
      );
    }

    return null;
  };

  return (
    <aside className="fixed top-20 right-4 bottom-32 z-20 w-84 overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900/95 p-5 shadow-2xl backdrop-blur-md">
      <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <Shield className="h-3.5 w-3.5" />
          상세 정보 (자동 일시정지됨)
        </span>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {renderContent()}
    </aside>
  );
}
