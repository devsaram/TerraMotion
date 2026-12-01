import type { Project } from '@/types';
import {
  exportProjectTerritoriesAsTopoJSON,
  type TopoJSONCompressionStats,
} from '@/engine/gis/topojsonAdapter';
import {
  getCachedChunk,
  setCachedChunk,
} from '@/services/cache/indexedDbCache';

const STORAGE_KEY_PREFIX = 'terramotion:project:';
const IDB_SCENARIO_PREFIX = 'scenario:';
const IDB_TOPO_PREFIX = 'topojson:';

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
  // L2 IndexedDB 영구 캐시에도 시나리오 및 TopoJSON 청크 동시 저장
  void saveProjectToIndexedDBCache(project);
}

export function loadProjectFromLocalStorage(projectId: string): Project | null {
  const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${projectId}`);
  if (!raw) return null;
  return JSON.parse(raw) as Project;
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
