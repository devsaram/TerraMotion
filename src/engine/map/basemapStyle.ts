import type { StyleSpecification } from 'maplibre-gl';
import type { BaseMapStyleId } from '@/types';

/**
 * Section 3.1: 커스텀 백지도 스타일
 * - 현대 국경, 도로, 현대 도시명이 제거된 역사 지도용 백지도.
 * - historical-terrain: Esri World Physical Map (순수 지형/산맥/강/해안선, 현대 국경 없음)
 * - historical-minimal: Esri World Shaded Relief (미니멀 음영 기복 백지도)
 * - dark-atlas: 다크 테마 아틀라스 스타일
 * - modern-osm-overlay: 현대 지도 반투명 오버레이 (토글 ON 시에만 표시)
 * - 추후 자체 PMTiles + Protomaps / Natural Earth 벡터 타일로 손쉽게 교체 가능
 */
export function createHistoricalBasemapStyle(
  styleId: BaseMapStyleId,
  options: { showModernOverlay?: boolean; showTerrain?: boolean } = {}
): StyleSpecification {
  const isDark = styleId === 'dark-atlas';
  const showTerrain = options.showTerrain !== false;

  const physicalTiles =
    styleId === 'historical-minimal'
      ? [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}',
        ]
      : [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Physical_Map/MapServer/tile/{z}/{y}/{x}',
        ];

  return {
    version: 8,
    name: `TerraMotion - ${styleId}`,
    glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
    sources: {
      // 현대 국경·라벨이 전혀 없는 순수 자연 지형 래스터 타일
      'physical-terrain': {
        type: 'raster',
        tiles: physicalTiles,
        tileSize: 256,
        maxzoom: 8,
        attribution: 'Terrain © Esri / US National Park Service',
      },
      // 현대 지도 반투명 오버레이용 소스 (토글 ON 시에만 표시)
      'modern-osm-overlay': {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        attribution: '© OpenStreetMap contributors',
      },
    },
    layers: [
      {
        id: 'background-ocean',
        type: 'background',
        paint: {
          'background-color': isDark ? '#0b1623' : '#b8d3e3',
        },
      },
      {
        id: 'historical-terrain-layer',
        type: 'raster',
        source: 'physical-terrain',
        layout: {
          visibility: showTerrain ? 'visible' : 'none',
        },
        paint: {
          'raster-opacity': isDark ? 0.55 : 1,
          'raster-saturation': isDark ? -0.65 : styleId === 'historical-minimal' ? -0.35 : -0.15,
          'raster-brightness-max': isDark ? 0.48 : 0.98,
          'raster-brightness-min': isDark ? 0.05 : 0.08,
          'raster-contrast': isDark ? 0.25 : 0.08,
        },
      },
      {
        id: 'modern-overlay-layer',
        type: 'raster',
        source: 'modern-osm-overlay',
        layout: {
          visibility: options.showModernOverlay ? 'visible' : 'none',
        },
        paint: {
          'raster-opacity': 0.38,
        },
      },
    ],
  };
}
