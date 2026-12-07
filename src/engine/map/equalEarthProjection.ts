/**
 * Equal Earth (이퀄 어스) 정적(Equal-Area) 의사원통 도법
 * Šavrič, Patterson & Jenny (2018), "The Equal Earth map projection"
 * - 면적 왜곡 없이 전 세계 대륙과 영토의 실제 면적 비율을 정확하게 표현
 */

const A1 = 1.340264;
const A2 = -0.081106;
const A3 = 0.000893;
const A4 = 0.003796;
const M = Math.sqrt(3) / 2;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/** Equal Earth 투영 평면의 최대 X/Y 범위 (약 ±2.708, ±1.317) */
export const EQUAL_EARTH_MAX_X = (2 * Math.sqrt(3) * Math.PI) / (3 * A1);
export const EQUAL_EARTH_MAX_Y = 1.317362759;

/**
 * 경위도(deg) -> Equal Earth 투영 평면 좌표 [x, y] (위쪽이 +y)
 */
export function projectEqualEarth(
  lngDeg: number,
  latDeg: number
): [number, number] {
  const lambda = Math.max(-180, Math.min(180, lngDeg)) * DEG2RAD;
  const phi = Math.max(-90, Math.min(90, latDeg)) * DEG2RAD;

  const sinTheta = M * Math.sin(phi);
  const theta = Math.asin(Math.max(-1, Math.min(1, sinTheta)));
  const t2 = theta * theta;
  const t6 = t2 * t2 * t2;

  const x =
    (2 * Math.sqrt(3) * lambda * Math.cos(theta)) /
    (3 * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)));
  const y = theta * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));

  return [x, y];
}

/**
 * Equal Earth 투영 평면 좌표 [x, y] -> 경위도(deg) [lng, lat] (범위 밖이면 null)
 */
export function unprojectEqualEarth(
  x: number,
  y: number
): [number, number] | null {
  if (Math.abs(y) > EQUAL_EARTH_MAX_Y + 0.01) return null;

  // Newton-Raphson으로 y = theta * (A1 + A2*t^2 + A3*t^7 + A4*t^9) 역해 구하기
  let theta = y / A1;
  for (let i = 0; i < 8; i += 1) {
    const t2 = theta * theta;
    const t6 = t2 * t2 * t2;
    const f = theta * (A1 + A2 * t2 + t6 * (A3 + A4 * t2)) - y;
    const df = A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2);
    const delta = f / df;
    theta -= delta;
    if (Math.abs(delta) < 1e-11) break;
  }

  const sinPhi = Math.sin(theta) / M;
  if (Math.abs(sinPhi) > 1.0001) return null;
  const phi = Math.asin(Math.max(-1, Math.min(1, sinPhi)));

  const t2 = theta * theta;
  const t6 = t2 * t2 * t2;
  const denom = 2 * Math.sqrt(3) * Math.cos(theta);
  if (Math.abs(denom) < 1e-9) return null;

  const lambda =
    (3 * x * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2))) / denom;
  const lngDeg = lambda * RAD2DEG;
  const latDeg = phi * RAD2DEG;

  if (Math.abs(lngDeg) > 180.5) return null;
  return [
    Math.max(-180, Math.min(180, lngDeg)),
    Math.max(-90, Math.min(90, latDeg)),
  ];
}

/**
 * Equal Earth 지구 외곽 타원(Sphere Outline) 좌표 생성
 */
export function buildEqualEarthOutline(steps = 90): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const lat = -90 + (180 * i) / steps;
    pts.push(projectEqualEarth(180, lat));
  }
  for (let i = steps; i >= 0; i -= 1) {
    const lat = -90 + (180 * i) / steps;
    pts.push(projectEqualEarth(-180, lat));
  }
  return pts;
}

/**
 * 경위선(Graticule) 30도 간격 라인 생성
 */
export function buildEqualEarthGraticule(): [number, number][][] {
  const lines: [number, number][][] = [];

  // 위선 (-60, -30, 0, 30, 60)
  for (let lat = -60; lat <= 60; lat += 30) {
    const line: [number, number][] = [];
    for (let lng = -180; lng <= 180; lng += 6) {
      line.push(projectEqualEarth(lng, lat));
    }
    lines.push(line);
  }

  // 경선 (-150 ~ 150)
  for (let lng = -150; lng <= 150; lng += 30) {
    const line: [number, number][] = [];
    for (let lat = -90; lat <= 90; lat += 4) {
      line.push(projectEqualEarth(lng, lat));
    }
    lines.push(line);
  }

  return lines;
}
