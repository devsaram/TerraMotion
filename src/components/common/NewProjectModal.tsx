import { useState } from 'react';
import { createPortal } from 'react-dom';
import { FilePlus2, Globe2, Map as MapIcon, X } from 'lucide-react';
import { useAppStore, useEditorStore, useTimelineStore } from '@/store';
import { MAP_REGION_PRESETS } from '@/data/regionPresets';
import { saveProjectToLocalStorage } from '@/services/projectStorage';
import { YearInput } from '@/components/common/YearInput';

interface NewProjectModalProps {
  open: boolean;
  onClose: () => void;
}

const ERA_PRESETS = [
  { label: '고대 (-500 ~ 500)', start: -500, end: 500 },
  { label: '중세 (500 ~ 1500)', start: 500, end: 1500 },
  { label: '근현대 (1800 ~ 2025)', start: 1800, end: 2025 },
];

export function NewProjectModal({ open, onClose }: NewProjectModalProps) {
  const [title, setTitle] = useState('새 역사 지도 프로젝트');
  const [regionId, setRegionId] = useState('korea');
  const [startYear, setStartYear] = useState(1);
  const [endYear, setEndYear] = useState(1000);

  const startBlankProject = useAppStore((s) => s.startBlankProject);
  const loadSampleProject = useAppStore((s) => s.loadSampleProject);
  const setTimeRange = useTimelineStore((s) => s.setTimeRange);
  const jumpToTime = useTimelineStore((s) => s.jumpToTime);
  const setActiveEntityId = useEditorStore((s) => s.setActiveEntityId);
  const clearHistory = useEditorStore((s) => s.clearHistory);
  const setSaveStatus = useEditorStore((s) => s.setSaveStatus);
  const setStatusMessage = useEditorStore((s) => s.setStatusMessage);

  if (!open) return null;

  const handleCreateBlank = (e: React.FormEvent) => {
    e.preventDefault();
    const safeStart = Math.min(startYear, endYear - 1);
    const safeEnd = Math.max(endYear, safeStart + 1);
    const blank = startBlankProject({
      title,
      timeRange: { start: safeStart, end: safeEnd },
      regionId,
    });
    saveProjectToLocalStorage(blank);
    setTimeRange(blank.timeRange);
    jumpToTime(blank.timeRange.start);
    if (blank.entities[0]) {
      setActiveEntityId(blank.entities[0].id);
    }
    clearHistory();
    setSaveStatus('saved');
    setStatusMessage('새 백지 프로젝트가 생성되었습니다. 펜툴(P)로 영토를 그려보세요!');
    window.setTimeout(() => setStatusMessage(null), 3200);
    onClose();
  };

  const handleLoadSample = () => {
    const sample = loadSampleProject();
    if (useAppStore.getState().mode === 'home') {
      useAppStore.getState().setMode('viewer');
    }
    setTimeRange(sample.timeRange);
    jumpToTime(sample.timeRange.start);
    if (sample.entities[0]) {
      setActiveEntityId(sample.entities[0].id);
    }
    clearHistory();
    setSaveStatus('saved');
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <FilePlus2 className="h-4 w-4 text-amber-400" />
            새 백지 프로젝트 만들기
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleCreateBlank} className="space-y-4">
          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">프로젝트 제목</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="예: 로마 제국 영토 변천사"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
              required
            />
          </label>

          {/* 배경 대륙 및 주요 지역 선택 */}
          <div className="space-y-1.5">
            <span className="flex items-center gap-1.5 text-xs text-slate-400">
              <Globe2 className="h-3.5 w-3.5 text-sky-400" />
              배경 지역 (초기 지도 중심)
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {MAP_REGION_PRESETS.map((preset) => {
                const selected = regionId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setRegionId(preset.id)}
                    className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                      selected
                        ? 'border-amber-400 bg-amber-400/20 font-semibold text-amber-200'
                        : 'border-slate-700/80 bg-slate-950/70 text-slate-300 hover:border-slate-600 hover:bg-slate-800'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs text-slate-400">
              시대 범위 (기원전은 음수 입력, 예: -500)
            </span>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1 text-[11px] text-slate-400">
                <span>시작 연도</span>
                <YearInput
                  value={startYear}
                  onChange={setStartYear}
                  placeholder="-500"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white"
                />
              </label>
              <label className="block space-y-1 text-[11px] text-slate-400">
                <span>종료 연도</span>
                <YearInput
                  value={endYear}
                  onChange={setEndYear}
                  placeholder="1000"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {ERA_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setStartYear(p.start);
                    setEndYear(p.end);
                  }}
                  className="rounded-md bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700 hover:text-white"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-800 pt-4">
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <MapIcon className="h-3.5 w-3.5 text-sky-400" />
              삼국시대 예시 불러오기
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-3 py-2 text-xs text-slate-400 hover:text-white"
              >
                취소
              </button>
              <button
                type="submit"
                className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300"
              >
                백지 프로젝트 시작
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
