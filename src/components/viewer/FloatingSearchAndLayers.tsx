import { useState } from 'react';
import { Calendar, Globe2, Layers, Map as MapIcon, Search, X } from 'lucide-react';
import { useAppStore, useLayerStore, useTimelineStore } from '@/store';
import type { MapController } from '@/engine/map/MapController';
import type { BaseMapStyleId } from '@/types';
import { formatHistoricalTime } from '@/utils/timeFormat';

interface FloatingSearchAndLayersProps {
  mapController: MapController | null;
}

function parseSearchYear(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  const bcMatch = trimmed.match(/^(?:bc|기원전)\s*(\d+)$/);
  if (bcMatch) return -Number(bcMatch[1]);
  const adMatch = trimmed.match(/^(?:ad|서기)?\s*(-?\d+)(?:년)?$/);
  if (adMatch) return Number(adMatch[1]);
  return null;
}

const BASEMAP_OPTIONS: { id: BaseMapStyleId; label: string }[] = [
  { id: 'historical-terrain', label: '지형 백지도' },
  { id: 'historical-minimal', label: '미니멀 음영' },
  { id: 'dark-atlas', label: '다크 아틀라스' },
];

export function FloatingSearchAndLayers({
  mapController,
}: FloatingSearchAndLayersProps) {
  const [layersOpen, setLayersOpen] = useState(false);

  const project = useAppStore((s) => s.project);
  const searchQuery = useAppStore((s) => s.searchQuery);
  const setSearchQuery = useAppStore((s) => s.setSearchQuery);
  const selectTarget = useAppStore((s) => s.selectTarget);
  const jumpToTime = useTimelineStore((s) => s.jumpToTime);
  const timeRange = useTimelineStore((s) => s.timeRange);

  const baseMapStyle = useLayerStore((s) => s.baseMapStyle);
  const setBaseMapStyle = useLayerStore((s) => s.setBaseMapStyle);
  const projection = useLayerStore((s) => s.projection);
  const setProjection = useLayerStore((s) => s.setProjection);
  const toggleProjection = useLayerStore((s) => s.toggleProjection);
  const showModernOverlay = useLayerStore((s) => s.showModernOverlay);
  const showTerrain = useLayerStore((s) => s.showTerrain);
  const showEntityLabels = useLayerStore((s) => s.showEntityLabels);
  const showCityLabels = useLayerStore((s) => s.showCityLabels);
  const showBattleMarkers = useLayerStore((s) => s.showBattleMarkers);
  const showEventPins = useLayerStore((s) => s.showEventPins);
  const clipToCoastline = useLayerStore((s) => s.clipToCoastline);
  const toggleLayer = useLayerStore((s) => s.toggleLayer);

  const normalized = searchQuery.trim().toLowerCase();
  const parsedYear = parseSearchYear(searchQuery);
  const isYearInRange =
    parsedYear !== null &&
    parsedYear >= timeRange.start &&
    parsedYear <= timeRange.end;

  const matchedEntities = normalized
    ? project.entities.filter((e) => e.name.toLowerCase().includes(normalized))
    : [];
  const matchedBattles = normalized
    ? project.battleNodes.filter((b) =>
        b.name.toLowerCase().includes(normalized)
      )
    : [];
  const matchedPins = normalized
    ? project.eventPins.filter((p) =>
        p.title.toLowerCase().includes(normalized)
      )
    : [];

  const hasResults =
    isYearInRange ||
    matchedEntities.length > 0 ||
    matchedBattles.length > 0 ||
    matchedPins.length > 0;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && isYearInRange && parsedYear !== null) {
      jumpToTime(parsedYear);
      setSearchQuery('');
    }
  };

  return (
    <div className="pointer-events-none fixed top-4 left-4 z-20 flex flex-col gap-2">
      <div className="pointer-events-auto flex items-center gap-2">
        <div className="relative flex items-center rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 py-2 shadow-xl backdrop-blur-md">
          <Search className="mr-2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="국가, 전투, 사건, 연도(예: 475) 검색..."
            className="w-60 bg-transparent text-sm text-slate-100 placeholder-slate-400 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-slate-400 hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={toggleProjection}
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium shadow-xl backdrop-blur-md transition ${
            projection === 'equal-earth'
              ? 'border-sky-400/70 bg-sky-500/20 text-sky-300'
              : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:bg-slate-800'
          }`}
          title="메르카토르 ↔ 이퀄 어스 도법 전환"
        >
          <Globe2 className="h-4 w-4" />
          {projection === 'equal-earth' ? '이퀄 어스' : '메르카토르'}
        </button>

        <button
          type="button"
          onClick={() => setLayersOpen((v) => !v)}
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium shadow-xl backdrop-blur-md transition ${
            layersOpen
              ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
              : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:bg-slate-800'
          }`}
        >
          <Layers className="h-4 w-4" />
          레이어
        </button>
      </div>

      {/* 검색 결과 드롭다운 */}
      {hasResults && (
        <div className="pointer-events-auto w-80 rounded-xl border border-slate-700/80 bg-slate-900/95 p-2 shadow-2xl backdrop-blur-md">
          {isYearInRange && parsedYear !== null && (
            <button
              type="button"
              onClick={() => {
                jumpToTime(parsedYear);
                setSearchQuery('');
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-amber-300 hover:bg-slate-800"
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>{formatHistoricalTime(parsedYear)}으로 즉시 이동</span>
              <span className="ml-auto text-xs text-slate-400">연도</span>
            </button>
          )}

          {matchedEntities.map((entity) => (
            <button
              key={entity.id}
              type="button"
              onClick={() => {
                const kf = project.territoryKeyframes.find(
                  (k) => k.entityId === entity.id
                );
                if (kf) {
                  jumpToTime(kf.startTime);
                  mapController?.flyTo(kf.labelAnchor, 6);
                  selectTarget({ kind: 'territory', id: kf.id }, true);
                }
                setSearchQuery('');
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-slate-200 hover:bg-slate-800"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: entity.color }}
              />
              <span>{entity.name}</span>
              <span className="ml-auto text-xs text-slate-400">국가</span>
            </button>
          ))}

          {matchedBattles.map((battle) => (
            <button
              key={battle.id}
              type="button"
              onClick={() => {
                jumpToTime(battle.startTime);
                mapController?.flyTo(battle.coordinate, 7);
                selectTarget({ kind: 'battle', id: battle.id }, true);
                setSearchQuery('');
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-slate-200 hover:bg-slate-800"
            >
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
              <span>{battle.name}</span>
              <span className="ml-auto text-xs text-slate-400">전투</span>
            </button>
          ))}

          {matchedPins.map((pin) => (
            <button
              key={pin.id}
              type="button"
              onClick={() => {
                jumpToTime(pin.time);
                mapController?.flyTo(pin.coordinate, 6.5);
                selectTarget({ kind: 'eventPin', id: pin.id }, true);
                setSearchQuery('');
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-slate-200 hover:bg-slate-800"
            >
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              <span>{pin.title}</span>
              <span className="ml-auto text-xs text-slate-400">사건</span>
            </button>
          ))}
        </div>
      )}

      {/* 레이어 & 백지도 스타일 토글 패널 */}
      {layersOpen && (
        <div className="pointer-events-auto w-72 rounded-xl border border-slate-700/80 bg-slate-900/95 p-3.5 shadow-2xl backdrop-blur-md space-y-3">
          <div>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Globe2 className="h-3.5 w-3.5" />
              지도 도법 (Projection)
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setProjection('mercator')}
                className={`rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  projection === 'mercator'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                메르카토르
              </button>
              <button
                type="button"
                onClick={() => setProjection('equal-earth')}
                className={`rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  projection === 'equal-earth'
                    ? 'bg-sky-400 text-slate-950 font-semibold'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                이퀄 어스 (정적)
              </button>
            </div>
          </div>

          <div className="border-t border-slate-800 pt-2.5">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <MapIcon className="h-3.5 w-3.5" />
              백지도 스타일
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {BASEMAP_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBaseMapStyle(opt.id)}
                  className={`rounded-lg px-2 py-1.5 text-[11px] font-medium transition ${
                    baseMapStyle === opt.id
                      ? 'bg-amber-400 text-slate-950 font-semibold'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-800 pt-2.5">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              지도 레이어 표시
            </div>
            <div className="space-y-1.5 text-sm text-slate-200">
              {[
                {
                  key: 'clipToCoastline' as const,
                  label: '실제 해안선 자동 클리핑 (50m)',
                  checked: clipToCoastline,
                },
                {
                  key: 'showModernOverlay' as const,
                  label: '현대 지도 반투명 오버레이',
                  checked: showModernOverlay,
                },
                {
                  key: 'showTerrain' as const,
                  label: '지형/산맥/해안선 백지도',
                  checked: showTerrain,
                },
                {
                  key: 'showEntityLabels' as const,
                  label: '국가/세력 라벨',
                  checked: showEntityLabels,
                },
                {
                  key: 'showCityLabels' as const,
                  label: '역사 도시/수도명',
                  checked: showCityLabels,
                },
                {
                  key: 'showBattleMarkers' as const,
                  label: '전투 마커 및 작전 화살표',
                  checked: showBattleMarkers,
                },
                {
                  key: 'showEventPins' as const,
                  label: '연표 사건 핀',
                  checked: showEventPins,
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-center justify-between rounded-md px-1.5 py-1 hover:bg-slate-800/70"
                >
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={() => toggleLayer(item.key)}
                    className="h-4 w-4 accent-amber-400"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
