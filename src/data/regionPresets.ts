export interface MapRegionPreset {
  id: string;
  label: string;
  center: [number, number]; // [lng, lat]
  zoom: number;
}

export const MAP_REGION_PRESETS: MapRegionPreset[] = [
  { id: 'korea', label: '한반도', center: [127.3, 37.8], zoom: 5.5 },
  { id: 'china', label: '중국 · 동아시아', center: [108.5, 34.5], zoom: 4.0 },
  { id: 'middle-east', label: '중동 · 서아시아', center: [44.0, 30.5], zoom: 4.2 },
  { id: 'europe', label: '유럽 · 지중해', center: [14.5, 46.5], zoom: 3.8 },
  { id: 'south-asia', label: '인도 · 남아시아', center: [79.0, 22.0], zoom: 4.2 },
  { id: 'southeast-asia', label: '동남아시아', center: [108.0, 11.5], zoom: 4.1 },
  { id: 'africa', label: '아프리카', center: [20.0, 4.0], zoom: 3.0 },
  { id: 'americas', label: '아메리카', center: [-78.0, 12.0], zoom: 2.5 },
  { id: 'world', label: '전 세계', center: [20.0, 20.0], zoom: 1.7 },
];

export function getRegionPresetById(id?: string): MapRegionPreset {
  return (
    MAP_REGION_PRESETS.find((r) => r.id === id) ?? MAP_REGION_PRESETS[0]
  );
}
