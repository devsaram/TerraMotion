import { useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  Eye,
  FilePlus2,
  FolderOpen,
  GitFork,
  Globe2,
  HelpCircle,
  Keyboard,
  Layers,
  PenTool,
  Play,
  Swords,
  Trash2,
  Upload,
  Waves,
} from 'lucide-react';
import { useAppStore, useEditorStore, useTimelineStore } from '@/store';
import {
  deleteSavedProject,
  importProjectFromFile,
  listSavedProjects,
  loadSavedProject,
  saveProjectToLocalStorage,
  type SavedProjectMeta,
} from '@/services/projectStorage';
import { getRegionPresetById } from '@/data/regionPresets';
import { formatHistoricalTime } from '@/utils/timeFormat';
import { NewProjectModal } from '@/components/common/NewProjectModal';
import { ThemeToggleButton } from '@/components/common/ThemeToggleButton';
import { BrandLogo } from '@/components/common/BrandLogo';

const FEATURES = [
  {
    icon: Waves,
    accent: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
    title: '전 세계 1:50m 해안선 자동 클리핑',
    desc: '바다 쪽으로 넉넉하게 영토를 그려도 Natural Earth 전 세계 육지 마스크로 실제 해안선에 맞춰 자동 절단됩니다.',
  },
  {
    icon: PenTool,
    accent: 'text-amber-400 bg-amber-500/10 border-amber-500/25',
    title: '어도비 스타일 베지어 펜툴 & 이미지 오버레이',
    desc: '클릭(직선 리니어)·드래그(베지어 핸들 곡선) 혼합 펜툴과 고지도 참조 이미지 자유변형 핸들을 지원합니다.',
  },
  {
    icon: Swords,
    accent: 'text-red-400 bg-red-500/10 border-red-500/25',
    title: '국경 모핑 · 작전 화살표 · 카메라 워킹',
    desc: 'Web Worker 사전 정점 매칭으로 부드러운 국경 모핑, 곡선 화살표·유닛 이동, 교전 파동 이펙트를 구현합니다.',
  },
  {
    icon: HelpCircle,
    accent: 'text-sky-400 bg-sky-500/10 border-sky-500/25',
    title: '4종 인터랙티브 역사 지도 퀴즈',
    desc: '영토 맞히기, 시대 추론, 전투 애니메이션 맞히기, 그리고 Turf.js IoU 채점 기반 국경 그리기 챌린지를 제공합니다.',
  },
];

const USAGE_STEPS = [
  {
    step: '01',
    title: '새 프로젝트 & 배경 권역 선택',
    desc: '한반도·중국·중동·유럽·아프리카·아메리카 등 원하는 대륙/권역과 시대 범위(기원전 음수 지원)를 설정해 시작합니다.',
  },
  {
    step: '02',
    title: '참조 이미지 정렬 (선택)',
    desc: '좌측 패널에서 고지도/참고 지도 이미지를 올린 뒤, 지도 위 파란·흰색·주황 핸들을 드래그해 위치·크기·회전을 맞춥니다.',
  },
  {
    step: '03',
    title: '펜툴 · 자유곡선 · 분할/병합',
    desc: '베지어 펜툴(P)로 직선과 곡선 국경을 정교하게 그리고, 자르기(S)·합치기(M)·자석 스냅으로 인접 국경을 깔끔하게 다듬습니다.',
  },
  {
    step: '04',
    title: '멀티트랙 타임라인 & 내보내기',
    desc: '세력별 독립 트랙에서 시대별 키프레임과 카메라 워킹을 배치한 뒤, 뷰어 미리보기 또는 JSON / TopoJSON으로 저장합니다.',
  },
];

const SHORTCUTS = [
  { key: 'P', label: '베지어 펜툴' },
  { key: 'V', label: '선택 툴' },
  { key: 'F', label: '자유곡선' },
  { key: 'S', label: '영토 자르기' },
  { key: 'M', label: '영토 합치기' },
  { key: 'Enter', label: '펜툴 도형 완성' },
  { key: 'Backspace', label: '마지막 점 취소' },
  { key: 'Space', label: '타임라인 재생/일시정지' },
  { key: 'Cmd/Ctrl+Z', label: '실행 취소' },
];

export function StartScreen() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [savedProjects, setSavedProjects] = useState<SavedProjectMeta[]>(() =>
    listSavedProjects()
  );

  const setMode = useAppStore((s) => s.setMode);
  const setProject = useAppStore((s) => s.setProject);
  const loadSampleProject = useAppStore((s) => s.loadSampleProject);
  const setTimeRange = useTimelineStore((s) => s.setTimeRange);
  const jumpToTime = useTimelineStore((s) => s.jumpToTime);
  const setActiveEntityId = useEditorStore((s) => s.setActiveEntityId);
  const clearHistory = useEditorStore((s) => s.clearHistory);
  const setSaveStatus = useEditorStore((s) => s.setSaveStatus);

  const openSavedProject = async (
    projectId: string,
    targetMode: 'viewer' | 'editor'
  ) => {
    const loaded = await loadSavedProject(projectId);
    if (!loaded) {
      alert('저장된 프로젝트 데이터를 찾을 수 없습니다.');
      setSavedProjects(listSavedProjects());
      return;
    }
    setProject(loaded);
    setTimeRange(loaded.timeRange);
    jumpToTime(loaded.timeRange.start);
    if (loaded.entities[0]) {
      setActiveEntityId(loaded.entities[0].id);
    }
    clearHistory();
    setSaveStatus('saved');
    setMode(targetMode);
  };

  const handleDeleteSaved = async (meta: SavedProjectMeta) => {
    if (!window.confirm(`"${meta.title}" 프로젝트를 삭제할까요?`)) return;
    await deleteSavedProject(meta.id);
    setSavedProjects(listSavedProjects());
  };

  const openSampleIn = (targetMode: 'viewer' | 'editor') => {
    const sample = loadSampleProject();
    setTimeRange(sample.timeRange);
    jumpToTime(sample.timeRange.start);
    if (sample.entities[0]) {
      setActiveEntityId(sample.entities[0].id);
    }
    clearHistory();
    setSaveStatus('saved');
    setMode(targetMode);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const loaded = await importProjectFromFile(file);
      saveProjectToLocalStorage(loaded);
      setSavedProjects(listSavedProjects());
      setProject(loaded);
      setTimeRange(loaded.timeRange);
      jumpToTime(loaded.timeRange.start);
      if (loaded.entities[0]) {
        setActiveEntityId(loaded.entities[0].id);
      }
      clearHistory();
      setSaveStatus('saved');
      setMode('editor');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'JSON 불러오기에 실패했습니다.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-slate-950 text-slate-100">
      {/* 은은한 배경 그라디언트 */}
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(245,158,11,0.12),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(56,189,248,0.1),_transparent_50%)]" />

      <div className="relative mx-auto max-w-5xl px-6 py-10 space-y-10">
        {/* 히어로 헤더 */}
        <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between border-b border-slate-800/80 pb-8">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-300">
              <Globe2 className="h-3.5 w-3.5" />
              Historical Motion GIS Editor &amp; Viewer
            </div>
            <div className="flex items-center gap-3">
              <BrandLogo className="h-12 w-12 rounded-xl shadow-lg" />
              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                TerraMotion
              </h1>
            </div>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
              현대 국경이 제거된 역사 백지도 위에서 시대별 영토 변화, 국경 모핑,
              전투 화살표와 부대 이동을 다큐멘터리처럼 감상하고 직접 제작하는
              모션 GIS 스튜디오입니다.
            </p>
          </div>

          <div className="shrink-0">
            <ThemeToggleButton showLabel />
          </div>
        </header>

        {/* 시작 액션 카드 */}
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Layers className="h-3.5 w-3.5 text-amber-400" />
            바로 시작하기
          </h2>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setNewProjectOpen(true)}
              className="group flex flex-col justify-between rounded-2xl border border-amber-400/50 bg-gradient-to-br from-amber-400/15 to-slate-900 p-5 text-left transition hover:border-amber-300 hover:from-amber-400/25"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-slate-950">
                <FilePlus2 className="h-5 w-5" />
              </div>
              <div className="mt-4 space-y-1">
                <div className="text-base font-bold text-white">
                  새 프로젝트 만들기
                </div>
                <p className="text-xs leading-relaxed text-slate-300">
                  대륙·권역과 시대 범위를 선택해 백지 상태에서 새로 제작합니다.
                </p>
              </div>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={handleImportJson}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="group flex flex-col justify-between rounded-2xl border border-sky-400/40 bg-slate-900/90 p-5 text-left transition hover:border-sky-300 hover:bg-slate-800/90"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300">
                <Upload className="h-5 w-5" />
              </div>
              <div className="mt-4 space-y-1">
                <div className="text-base font-bold text-white">
                  JSON 불러오기
                </div>
                <p className="text-xs leading-relaxed text-slate-400">
                  저장해 둔 <code className="text-sky-300">.terramotion.json</code>{' '}
                  프로젝트를 열어 이어서 편집합니다.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openSampleIn('viewer')}
              className="group flex flex-col justify-between rounded-2xl border border-emerald-500/40 bg-slate-900/90 p-5 text-left transition hover:border-emerald-400 hover:bg-slate-800/90"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              </div>
              <div className="mt-4 space-y-1">
                <div className="text-base font-bold text-white">
                  예시 지도 감상 (뷰어)
                </div>
                <p className="text-xs leading-relaxed text-slate-400">
                  삼국시대(370–668) 영토 변화·전투 애니메이션·퀴즈를 체험합니다.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openSampleIn('editor')}
              className="group flex flex-col justify-between rounded-2xl border border-slate-700/80 bg-slate-900/90 p-5 text-left transition hover:border-slate-500 hover:bg-slate-800/90"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-800 text-slate-200">
                <GitFork className="h-5 w-5" />
              </div>
              <div className="mt-4 space-y-1">
                <div className="text-base font-bold text-white">
                  예시로 에디터 열기
                </div>
                <p className="text-xs leading-relaxed text-slate-400">
                  삼국시대 샘플을 에디터에서 열어 펜툴·타임라인 구성을 살펴봅니다.
                </p>
              </div>
            </button>
          </div>
        </section>

        {/* 생성/저장한 내 프로젝트 목록 (1개 이상 있을 때만 표시) */}
        {savedProjects.length > 0 && (
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
              내 프로젝트 ({savedProjects.length})
            </h2>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {savedProjects.map((item) => {
                const regionLabel = item.regionId
                  ? getRegionPresetById(item.regionId).label
                  : null;
                const updatedLabel = new Date(item.updatedAt).toLocaleString(
                  'ko-KR',
                  {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  }
                );

                return (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-4 transition hover:border-slate-700"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="line-clamp-1 text-sm font-bold text-white">
                          {item.title}
                        </h3>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSaved(item)}
                          className="shrink-0 rounded p-1 text-slate-500 hover:bg-red-500/10 hover:text-red-400"
                          title="프로젝트 삭제"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                        {regionLabel && (
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-sky-300">
                            {regionLabel}
                          </span>
                        )}
                        <span>
                          {formatHistoricalTime(item.timeRange.start)} ~{' '}
                          {formatHistoricalTime(item.timeRange.end)}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-slate-500">
                        <span>세력 {item.entityCount}</span>
                        <span>영토 키프레임 {item.keyframeCount}</span>
                        <span className="ml-auto inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {updatedLabel}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center gap-2 border-t border-slate-800/80 pt-3">
                      <button
                        type="button"
                        onClick={() => void openSavedProject(item.id, 'editor')}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
                      >
                        <PenTool className="h-3.5 w-3.5" />
                        이어서 편집
                      </button>
                      <button
                        type="button"
                        onClick={() => void openSavedProject(item.id, 'viewer')}
                        className="flex items-center justify-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        뷰어
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 주요 기능 안내 */}
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <BookOpen className="h-3.5 w-3.5 text-sky-400" />
            핵심 기능 안내
          </h2>

          <div className="grid gap-3 sm:grid-cols-2">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="flex gap-3.5 rounded-2xl border border-slate-800 bg-slate-900/60 p-4"
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${feat.accent}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-white">
                      {feat.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-400">
                      {feat.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 빠른 사용법 & 단축키 */}
        <section className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              빠른 사용법 가이드
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {USAGE_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5 space-y-1"
                >
                  <div className="font-mono text-[11px] font-bold text-amber-400">
                    STEP {item.step}
                  </div>
                  <div className="text-xs font-bold text-white">
                    {item.title}
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-400">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Keyboard className="h-3.5 w-3.5 text-amber-400" />
              주요 단축키
            </h2>
            <div className="space-y-1.5">
              {SHORTCUTS.map((sc) => (
                <div
                  key={sc.key}
                  className="flex items-center justify-between rounded-lg bg-slate-950/60 px-2.5 py-1.5 text-xs"
                >
                  <span className="text-slate-300">{sc.label}</span>
                  <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                    {sc.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      <NewProjectModal
        open={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
      />
    </div>
  );
}
