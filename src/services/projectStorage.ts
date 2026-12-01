import type { Project } from '@/types';

const STORAGE_KEY_PREFIX = 'terramotion:project:';

/**
 * 프로젝트 JSON 내보내기 (파일 다운로드)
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
  localStorage.setItem(
    `${STORAGE_KEY_PREFIX}${project.id}`,
    JSON.stringify(project)
  );
}

export function loadProjectFromLocalStorage(projectId: string): Project | null {
  const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${projectId}`);
  if (!raw) return null;
  return JSON.parse(raw) as Project;
}
