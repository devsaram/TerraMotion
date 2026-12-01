import type { HistoricalTimestamp } from '@/types';

/**
 * Section 5.3: 기존 역사 연표 서비스 연동 (SSOT 브릿지 & 양방향 딥링크)
 * - 쿼리 파라미터 규격: ?scenario={id}&time={timestamp}&focus={eventId}
 */
export interface DeepLinkParams {
  scenario?: string;
  time?: HistoricalTimestamp;
  focus?: string;
}

export interface ExternalTimelineEvent {
  id: string;
  title: string;
  dateLabel: string;
  summary: string;
  sources: string[];
  timelineUrl: string;
}

const TIMELINE_SERVICE_BASE_URL =
  import.meta.env.VITE_TIMELINE_SERVICE_URL ?? 'https://timeline.example.com';

export function parseDeepLink(search: string = window.location.search): DeepLinkParams {
  const params = new URLSearchParams(search);
  const scenario = params.get('scenario') ?? undefined;
  const timeRaw = params.get('time');
  const time = timeRaw !== null && !Number.isNaN(Number(timeRaw)) ? Number(timeRaw) : undefined;
  const focus = params.get('focus') ?? undefined;
  return { scenario, time, focus };
}

export function buildMapDeepLink(params: DeepLinkParams): string {
  const url = new URL(window.location.href);
  url.search = '';
  if (params.scenario) url.searchParams.set('scenario', params.scenario);
  if (params.time !== undefined) url.searchParams.set('time', String(Math.round(params.time)));
  if (params.focus) url.searchParams.set('focus', params.focus);
  return url.toString();
}

export function buildExternalTimelineUrl(eventId?: string, time?: HistoricalTimestamp): string {
  const url = new URL(TIMELINE_SERVICE_BASE_URL);
  if (eventId) url.searchParams.set('event', eventId);
  if (time !== undefined) url.searchParams.set('year', String(Math.round(time)));
  return url.toString();
}

/**
 * 기존 역사 연표 서비스 API 조회 스텁 (Phase 4에서 실제 REST/GraphQL 연동)
 */
export async function fetchExternalTimelineEvent(
  eventId: string
): Promise<ExternalTimelineEvent> {
  return {
    id: eventId,
    title: `연표 사건 (${eventId})`,
    dateLabel: '연표 SSOT 연동 대기',
    summary:
      '기존 역사 연표 서비스의 사건 상세 해설과 사료가 이 영역에 표시됩니다.',
    sources: ['삼국사기', '광개토대왕릉비'],
    timelineUrl: buildExternalTimelineUrl(eventId),
  };
}
