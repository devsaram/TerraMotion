import type { Project, TimeRange } from '@/types';
import { getRegionPresetById } from './regionPresets';

/**
 * 백지 프로젝트 생성 팩토리
 * - 사용자가 샘플 없이 처음부터 새 역사 지도를 제작할 수 있도록 빈 시나리오 구성
 */
export function createBlankProject(options?: {
  title?: string;
  timeRange?: TimeRange;
  regionId?: string;
}): Project {
  const timeRange = options?.timeRange ?? { start: 1, end: 1000 };
  const region = getRegionPresetById(options?.regionId);
  const starterEntityId = `entity-${Date.now()}`;
  return {
    id: `blank-project-${Date.now()}`,
    title: options?.title?.trim() || `${region.label} 역사 지도`,
    description: '',
    timeRange,
    baseMapStyle: 'historical-terrain',
    initialView: {
      regionId: region.id,
      center: region.center,
      zoom: region.zoom,
    },
    defaultSpeed: Math.max(1, Math.round((timeRange.end - timeRange.start) / 30)),
    entities: [
      {
        id: starterEntityId,
        name: '세력 1',
        shortName: '세력1',
        color: '#ef4444',
        lifespan: { ...timeRange },
        description: '',
      },
    ],
    territoryKeyframes: [],
    cameraKeyframes: [],
    campaigns: [],
    tacticalPaths: [],
    battleNodes: [],
    eventPins: [],
    cities: [],
    quizItems: [],
  };
}

/**
 * Phase 1 검증용 샘플 시나리오: 한반도 삼국시대 영토 변화 (서기 370년 ~ 668년)
 * - 세력, 영토 키프레임(시대별 변화 + 상태), 카메라 워킹, 전투/작전 화살표, 사건 핀, 퀴즈 포함
 */
export const SAMPLE_PROJECT: Project = {
  id: 'three-kingdoms-korea',
  title: '삼국시대 영토 변화와 주요 전투 (370–668)',
  description:
    '백제의 전성기부터 고구려의 남진, 신라의 한강 유역 확보 및 삼국 통일 전쟁까지의 영토 변화를 담은 샘플 시나리오입니다.',
  timeRange: { start: 370, end: 668 },
  baseMapStyle: 'historical-terrain',
  initialView: {
    regionId: 'korea',
    center: [127.3, 37.8],
    zoom: 5.4,
  },
  defaultSpeed: 12,
  entities: [
    {
      id: 'goguryeo',
      name: '고구려',
      shortName: '고구려',
      color: '#dc2626',
      lifespan: { start: -37, end: 668 },
      description: '만주와 한반도 북부를 아우른 동북아시아의 강국.',
    },
    {
      id: 'baekje',
      name: '백제',
      shortName: '백제',
      color: '#2563eb',
      lifespan: { start: -18, end: 660 },
      description: '한강 유역에서 건국되어 해상 교역과 문화를 꽃피운 왕국.',
    },
    {
      id: 'silla',
      name: '신라',
      shortName: '신라',
      color: '#eab308',
      lifespan: { start: -57, end: 935 },
      description: '한반도 동남부에서 성장하여 6세기 한강 유역을 차지한 왕국.',
    },
    {
      id: 'gaya',
      name: '가야 연맹',
      shortName: '가야',
      color: '#10b981',
      lifespan: { start: 42, end: 562 },
      description: '낙동강 하류를 중심으로 철기 문화를 발전시킨 연맹체.',
    },
  ],
  territoryKeyframes: [
    // === 4세기 후반 (370~426): 백제 전성기 ===
    // 바다 쪽 외곽을 해상으로 넉넉히 감싸 두면 전 세계 50m 육지 마스크가 실제 해안선대로 정교하게 클리핑함
    {
      id: 'kf-goguryeo-370',
      entityId: 'goguryeo',
      startTime: 370,
      endTime: 426,
      status: 'CORE',
      transitionType: 'MORPH',
      labelAnchor: [125.9, 40.8],
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [122.4, 42.6],
            [130.5, 42.7],
            [130.2, 38.7],
            [127.7, 38.7],
            [124.2, 38.5],
            [121.6, 39.2],
            [122.4, 42.6],
          ],
        ],
      },
    },
    {
      id: 'kf-baekje-370',
      entityId: 'baekje',
      startTime: 370,
      endTime: 474,
      status: 'CORE',
      transitionType: 'MORPH',
      labelAnchor: [126.9, 36.8],
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [124.2, 38.5],
            [127.7, 38.7],
            [128.0, 37.6],
            [127.8, 36.2],
            [127.6, 34.0],
            [125.0, 34.0],
            [124.2, 38.5],
          ],
        ],
      },
    },
    {
      id: 'kf-silla-370',
      entityId: 'silla',
      startTime: 370,
      endTime: 550,
      status: 'CORE',
      transitionType: 'MORPH',
      labelAnchor: [128.9, 36.4],
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [127.7, 38.7],
            [130.2, 38.7],
            [130.2, 35.1],
            [128.6, 35.4],
            [128.2, 36.2],
            [127.8, 36.2],
            [128.0, 37.6],
            [127.7, 38.7],
          ],
        ],
      },
    },
    {
      id: 'kf-gaya-370',
      entityId: 'gaya',
      startTime: 370,
      endTime: 562,
      status: 'UNCERTAIN',
      transitionType: 'FADE',
      labelAnchor: [128.2, 35.3],
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [127.8, 36.2],
            [128.2, 36.2],
            [128.6, 35.4],
            [130.2, 35.1],
            [129.4, 34.2],
            [127.6, 34.0],
            [127.8, 36.2],
          ],
        ],
      },
    },

    // === 5세기 (427~550): 고구려 평양 천도 및 남진 전성기 ===
    {
      id: 'kf-goguryeo-475',
      entityId: 'goguryeo',
      startTime: 427,
      endTime: 550,
      status: 'CORE',
      transitionType: 'MORPH',
      labelAnchor: [126.5, 40.3],
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [121.6, 43.3],
            [131.2, 43.2],
            [130.5, 37.4],
            [128.2, 36.8],
            [127.6, 36.7],
            [125.0, 36.9],
            [121.4, 38.8],
            [121.6, 43.3],
          ],
        ],
      },
    },
    {
      id: 'kf-baekje-475',
      entityId: 'baekje',
      startTime: 475,
      endTime: 660,
      status: 'CORE',
      transitionType: 'MORPH',
      labelAnchor: [126.9, 35.8],
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [125.0, 36.9],
            [127.7, 36.7],
            [127.6, 34.0],
            [125.0, 34.0],
            [125.0, 36.9],
          ],
        ],
      },
    },

    // === 6~7세기 (551~668): 신라 한강 유역 확보 및 확장 ===
    {
      id: 'kf-goguryeo-551',
      entityId: 'goguryeo',
      startTime: 551,
      endTime: 668,
      status: 'CORE',
      transitionType: 'MORPH',
      labelAnchor: [126.2, 40.9],
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [121.8, 43.2],
            [131.0, 43.1],
            [130.4, 38.8],
            [127.6, 38.6],
            [124.2, 38.1],
            [121.4, 38.8],
            [121.8, 43.2],
          ],
        ],
      },
    },
    {
      id: 'kf-silla-551',
      entityId: 'silla',
      startTime: 551,
      endTime: 668,
      status: 'CORE',
      transitionType: 'MORPH',
      labelAnchor: [128.4, 36.5],
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [124.2, 38.1],
            [127.6, 38.6],
            [130.4, 38.8],
            [130.4, 34.4],
            [127.6, 34.0],
            [127.7, 36.7],
            [125.0, 36.9],
            [124.2, 38.1],
          ],
        ],
      },
    },
    // 분쟁지(DISPUTED) 예시: 한강 유역 쟁탈전 구간 (470~474)
    {
      id: 'kf-disputed-hangang',
      entityId: 'goguryeo',
      startTime: 470,
      endTime: 474,
      status: 'DISPUTED',
      transitionType: 'FADE',
      labelAnchor: [127.1, 37.55],
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [125.6, 37.9],
            [127.7, 37.8],
            [127.5, 37.1],
            [125.6, 37.1],
            [125.6, 37.9],
          ],
        ],
      },
    },
    // 점령지(OCCUPIED) 예시: 660년 백제 멸망 이후 신라 점령 구간 (661~668)
    {
      id: 'kf-occupied-baekje',
      entityId: 'silla',
      startTime: 661,
      endTime: 668,
      status: 'OCCUPIED',
      transitionType: 'FADE',
      labelAnchor: [126.9, 35.8],
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [125.0, 36.9],
            [127.7, 36.7],
            [127.6, 34.0],
            [125.0, 34.0],
            [125.0, 36.9],
          ],
        ],
      },
    },
  ],
  cameraKeyframes: [
    {
      id: 'cam-1',
      time: 370,
      center: [127.3, 37.6],
      zoom: 5.4,
      bearing: 0,
      pitch: 0,
      easing: 'easeInOut',
    },
    {
      id: 'cam-2',
      time: 475,
      center: [126.9, 38.6],
      zoom: 5.2,
      bearing: 0,
      pitch: 15,
      easing: 'easeInOut',
    },
    {
      id: 'cam-3',
      time: 612,
      center: [126.4, 39.4],
      zoom: 5.8,
      bearing: 0,
      pitch: 20,
      easing: 'easeInOut',
    },
  ],
  campaigns: [
    {
      id: 'camp-goguryeo-south',
      name: '고구려 한성 공략전',
      timeRange: { start: 472, end: 478 },
      factions: ['goguryeo', 'baekje'],
      summary: '장수왕의 남진 정책으로 백제 수도 한성을 함락시킨 작전.',
    },
    {
      id: 'camp-salsu',
      name: '살수 대첩 전역',
      timeRange: { start: 610, end: 615 },
      factions: ['goguryeo'],
      summary: '을지문덕이 청천강(살수)에서 수나라 별동대를 격파한 전투.',
    },
  ],
  tacticalPaths: [
    {
      id: 'path-hansung',
      campaignId: 'camp-goguryeo-south',
      entityId: 'goguryeo',
      coordinates: [
        [125.75, 39.03],
        [126.3, 38.4],
        [126.8, 37.9],
        [127.1, 37.52],
      ],
      startTime: 472,
      endTime: 478,
      arrowStyle: 'ADVANCE',
      unitType: 'CAVALRY',
      commander: '장수왕',
      troops: 30000,
    },
    {
      id: 'path-salsu-counter',
      campaignId: 'camp-salsu',
      entityId: 'goguryeo',
      coordinates: [
        [125.75, 39.03],
        [125.7, 39.4],
        [125.65, 39.65],
      ],
      startTime: 610,
      endTime: 615,
      arrowStyle: 'FLANK',
      unitType: 'INFANTRY',
      commander: '을지문덕',
      troops: 50000,
    },
  ],
  battleNodes: [
    {
      id: 'battle-hansung',
      campaignId: 'camp-goguryeo-south',
      name: '한성 전투 (475)',
      coordinate: [127.1, 37.52],
      startTime: 473,
      endTime: 482,
      winnerEntityId: 'goguryeo',
      commanderA: '장수왕',
      commanderB: '개로왕',
      summary: '고구려군이 백제 한성을 점령하여 한강 유역을 장악하고 백제는 웅진으로 천도함.',
      externalTimelineEventId: 'evt-475-hansung',
    },
    {
      id: 'battle-salsu',
      campaignId: 'camp-salsu',
      name: '살수 대첩 (612)',
      coordinate: [125.65, 39.65],
      startTime: 610,
      endTime: 620,
      winnerEntityId: 'goguryeo',
      commanderA: '을지문덕',
      commanderB: '우중문',
      summary: '을지문덕의 유인 전술과 수공으로 수나라 30만 별동대를 대파한 대첩.',
      externalTimelineEventId: 'evt-612-salsu',
    },
  ],
  eventPins: [
    {
      id: 'pin-427',
      title: '고구려 평양 천도',
      time: 427,
      coordinate: [125.75, 39.03],
      externalTimelineEventId: 'evt-427-pyongyang',
      focusTargetId: 'kf-goguryeo-475',
      summary: '장수왕이 수도를 국내성에서 평양성으로 옮겨 본격적인 남진 정책을 추진함.',
    },
    {
      id: 'pin-475',
      title: '백제 웅진 천도',
      time: 475,
      coordinate: [127.12, 36.45],
      externalTimelineEventId: 'evt-475-ungjin',
      focusTargetId: 'kf-baekje-475',
      summary: '한성 함락 이후 문주왕이 웅진(공주)으로 천도하여 국가를 재건함.',
    },
    {
      id: 'pin-553',
      title: '신라 한강 유역 장악',
      time: 553,
      coordinate: [127.0, 37.55],
      externalTimelineEventId: 'evt-553-hangang',
      focusTargetId: 'kf-silla-551',
      summary: '진흥왕 시기 신라가 한강 하류까지 확보하며 중국과의 직접 교역로를 개척함.',
    },
  ],
  cities: [
    {
      id: 'city-gungnae',
      name: '국내성',
      entityId: 'goguryeo',
      coordinate: [126.18, 41.12],
      startTime: 370,
      endTime: 426,
      isCapital: true,
    },
    {
      id: 'city-pyongyang',
      name: '평양성',
      entityId: 'goguryeo',
      coordinate: [125.75, 39.03],
      startTime: 427,
      endTime: 668,
      isCapital: true,
    },
    {
      id: 'city-hansung',
      name: '위례성(한성)',
      entityId: 'baekje',
      coordinate: [127.12, 37.52],
      startTime: 370,
      endTime: 474,
      isCapital: true,
    },
    {
      id: 'city-ungjin',
      name: '웅진',
      entityId: 'baekje',
      coordinate: [127.12, 36.45],
      startTime: 475,
      endTime: 537,
      isCapital: true,
    },
    {
      id: 'city-sabi',
      name: '사비',
      entityId: 'baekje',
      coordinate: [126.91, 36.28],
      startTime: 538,
      endTime: 660,
      isCapital: true,
    },
    {
      id: 'city-geumseong',
      name: '금성(경주)',
      entityId: 'silla',
      coordinate: [129.22, 35.84],
      startTime: 370,
      endTime: 668,
      isCapital: true,
    },
    {
      id: 'city-gimhae',
      name: '금관가야',
      entityId: 'gaya',
      coordinate: [128.88, 35.23],
      startTime: 370,
      endTime: 532,
      isCapital: false,
    },
  ],
  quizItems: [
    {
      id: 'quiz-1',
      type: 'LOCATE_TERRITORY',
      prompt: '서기 475년 기준, 한강 유역을 장악하고 남진한 국가는 지도에서 어디인가요? 해당 영토를 클릭하세요.',
      hiddenLayers: ['entityLabels', 'eventPins'],
      targetKeyframeOrNodeId: 'kf-goguryeo-475',
      targetTime: 475,
      passThreshold: 1,
    },
    {
      id: 'quiz-2',
      type: 'GUESS_ERA',
      prompt: '국명이 숨겨진 현재 국경선 배치를 보고 정확한 연도를 추론해 보세요. (허용 오차 ±30년)',
      hiddenLayers: ['entityLabels', 'timelineYear'],
      targetKeyframeOrNodeId: 'kf-silla-551',
      targetTime: 560,
      passThreshold: 30,
    },
    {
      id: 'quiz-3',
      type: 'GUESS_BATTLE',
      prompt: '청천강 일대 부대 이동 경로와 교전 지점을 보고 해당 전투명을 맞혀 보세요.',
      hiddenLayers: ['battleLabels', 'entityLabels'],
      targetKeyframeOrNodeId: 'battle-salsu',
      targetTime: 612,
      passThreshold: 1,
      choices: [
        { id: 'battle-salsu', label: '살수 대첩 (612)' },
        { id: 'battle-hansung', label: '한성 전투 (475)' },
        { id: 'battle-hwangsanbeol', label: '황산벌 전투 (660)' },
      ],
    },
    {
      id: 'quiz-4',
      type: 'DRAW_BORDER',
      prompt: '백지도 위에 6세기 신라의 영토를 펜툴로 직접 그려보세요! (통과 기준: IoU 50% 이상)',
      hiddenLayers: ['entityLabels', 'eventPins'],
      targetKeyframeOrNodeId: 'kf-silla-551',
      targetTime: 560,
      passThreshold: 0.5,
    },
  ],
};
