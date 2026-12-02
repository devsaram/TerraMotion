import type { HistoricalTimestamp, TimeRange } from './time';
import type { Entity, TerritoryKeyframe } from './entity';
import type { BattleNode, Campaign, TacticalPath } from './campaign';
import type { QuizItem } from './quiz';

export type BaseMapStyleId = 'historical-terrain' | 'historical-minimal' | 'dark-atlas';

export type CameraEasing = 'linear' | 'easeInOut' | 'easeOut' | 'easeIn';

/**
 * 4. 카메라 트랙 (CameraKeyframe)
 */
export interface CameraKeyframe {
  id: string;
  time: HistoricalTimestamp;
  center: [number, number]; // [lng, lat]
  zoom: number;
  bearing: number;
  pitch: number;
  easing: CameraEasing;
}

/**
 * 6. 지도 사건 핀 (EventPin)
 */
export interface EventPin {
  id: string;
  title: string;
  time: HistoricalTimestamp;
  coordinate: [number, number]; // [lng, lat]
  externalTimelineEventId?: string;
  focusTargetId?: string; // Entity, TerritoryKeyframe, or BattleNode ID
  summary?: string;
}

/**
 * 역사 도시/수도 마커 (시대별 존재 기간 포함)
 */
export interface HistoricalCity {
  id: string;
  name: string;
  entityId?: string;
  coordinate: [number, number]; // [lng, lat]
  startTime: HistoricalTimestamp;
  endTime: HistoricalTimestamp;
  isCapital?: boolean;
}

export interface ProjectInitialView {
  regionId?: string;
  center: [number, number]; // [lng, lat]
  zoom: number;
}

/**
 * 3. 시나리오 (Project)
 */
export interface Project {
  id: string;
  title: string;
  description?: string;
  timeRange: TimeRange;
  baseMapStyle: BaseMapStyleId;
  initialView?: ProjectInitialView;
  defaultSpeed: number; // 연/초 (years per second)
  entities: Entity[];
  territoryKeyframes: TerritoryKeyframe[];
  cameraKeyframes: CameraKeyframe[];
  campaigns: Campaign[];
  tacticalPaths: TacticalPath[];
  battleNodes: BattleNode[];
  eventPins: EventPin[];
  cities: HistoricalCity[];
  quizItems: QuizItem[];
}
