import type { Project, TimeRange } from '@/types';
import {
  exportProjectTerritoriesAsTopoJSON,
  type TopoJSONCompressionStats,
} from '@/engine/gis/topojsonAdapter';
import {
  deleteCachedChunk,
  getCachedChunk,
  setCachedChunk,
} from '@/services/cache/indexedDbCache';

const STORAGE_KEY_PREFIX = 'terramotion:project:';
const INDEX_STORAGE_KEY = 'terramotion:project-index';
const IDB_SCENARIO_PREFIX = 'scenario:';
const IDB_TOPO_PREFIX = 'topojson:';

export interface SavedProjectMeta {
  id: string;
  title: string;
  timeRange: TimeRange;
  entityCount: number;
  keyframeCount: number;
  regionId?: string;
  updatedAt: number;
}

function readProjectIndex(): SavedProjectMeta[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(INDEX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedProjectMeta[]) : [];
  } catch {
    return [];
  }
}

function writeProjectIndex(items: SavedProjectMeta[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(INDEX_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

function upsertProjectIndex(project: Project): void {
  const existing = readProjectIndex().filter((item) => item.id !== project.id);
  const meta: SavedProjectMeta = {
    id: project.id,
    title: project.title,
    timeRange: project.timeRange,
    entityCount: project.entities.length,
    keyframeCount: project.territoryKeyframes.length,
    regionId: project.initialView?.regionId,
    updatedAt: Date.now(),
  };
  writeProjectIndex([meta, ...existing]);
}

/**
 * 저장된 사용자 프로젝트 목록 반환 (최신 수정순)
 * - 인덱스에 없는 레거시 localStorage 키도 자동 복구하여 표시
 */
export function listSavedProjects(): SavedProjectMeta[] {
  if (typeof window === 'undefined') return [];
  const byId = new Map<string, SavedProjectMeta>();

  for (const meta of readProjectIndex()) {
    byId.set(meta.id, meta);
  }

  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith(STORAGE_KEY_PREFIX)) continue;
    const id = key.slice(STORAGE_KEY_PREFIX.length);
    if (byId.has(id)) continue;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const proj = JSON.parse(raw) as Project;
      if (!proj?.id || !proj?.title) continue;
      byId.set(proj.id, {
        id: proj.id,
        title: proj.title,
        timeRange: proj.timeRange,
        entityCount: proj.entities?.length ?? 0,
        keyframeCount: proj.territoryKeyframes?.length ?? 0,
        regionId: proj.initialView?.regionId,
        updatedAt: Date.now(),
      });
    } catch {
      // ignore corrupted entry
    }
  }

  return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * 프로젝트 JSON 내보내기 (편집용 GeoJSON 포함 파일 다운로드)
 */
export function exportProjectToJson(project: Project): void {
  const blob = new Blob([JSON.stringify(project, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${project.id}.terramotion.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Section 2 & 6.1: 배포용 TopoJSON 번들 내보내기
 */
export function exportProjectToTopoJsonFile(
  project: Project
): TopoJSONCompressionStats {
  const { topology, stats } = exportProjectTerritoriesAsTopoJSON(project);
  const bundle = {
    meta: {
      id: project.id,
      title: project.title,
      timeRange: project.timeRange,
      exportedAt: new Date().toISOString(),
      compression: stats,
    },
    topology,
  };

  const blob = new Blob([JSON.stringify(bundle)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${project.id}.topo.json`;
  a.click();
  URL.revokeObjectURL(url);
  return stats;
}

/**
 * 프로젝트 JSON 파일 불러오기
 */
export async function importProjectFromFile(file: File): Promise<Project> {
  const text = await file.text();
  const parsed = JSON.parse(text) as Project;
  if (!parsed.id || !parsed.title || !Array.isArray(parsed.entities)) {
    throw new Error('유효한 TerraMotion 프로젝트 JSON 형식이 아닙니다.');
  }
  return parsed;
}

export function saveProjectToLocalStorage(project: Project): void {
  try {
    localStorage.setItem(
      `${STORAGE_KEY_PREFIX}${project.id}`,
      JSON.stringify(project)
    );
  } catch {
    // localStorage quota exceeded — IndexedDB handles large scenarios
  }
  upsertProjectIndex(project);
  // L2 IndexedDB 영구 캐시에도 시나리오 및 TopoJSON 청크 동시 저장
  void saveProjectToIndexedDBCache(project);
}

export function loadProjectFromLocalStorage(projectId: string): Project | null {
  const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${projectId}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Project;
  } catch {
    return null;
  }
}

export async function loadSavedProject(
  projectId: string
): Promise<Project | null> {
  const local = loadProjectFromLocalStorage(projectId);
  if (local) return local;
  return loadProjectFromIndexedDBCache(projectId);
}

export async function deleteSavedProject(projectId: string): Promise<void> {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}${projectId}`);
    const filtered = readProjectIndex().filter((item) => item.id !== projectId);
    writeProjectIndex(filtered);
  }
  if (typeof indexedDB !== 'undefined') {
    await deleteCachedChunk(`${IDB_SCENARIO_PREFIX}${projectId}`).catch(() => {});
    await deleteCachedChunk(`${IDB_TOPO_PREFIX}${projectId}`).catch(() => {});
  }
}

/**
 * Section 6.4: L2 IndexedDB에 시나리오 및 압축 TopoJSON 청크 저장
 */
export async function saveProjectToIndexedDBCache(
  project: Project
): Promise<TopoJSONCompressionStats | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const { topology, stats } = exportProjectTerritoriesAsTopoJSON(project);
    await setCachedChunk(`${IDB_SCENARIO_PREFIX}${project.id}`, project);
    await setCachedChunk(`${IDB_TOPO_PREFIX}${project.id}`, topology);
    return stats;
  } catch {
    return null;
  }
}

export async function loadProjectFromIndexedDBCache(
  projectId: string
): Promise<Project | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    return await getCachedChunk<Project>(`${IDB_SCENARIO_PREFIX}${projectId}`);
  } catch {
    return null;
  }
}
