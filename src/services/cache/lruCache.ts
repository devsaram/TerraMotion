/**
 * Section 6.4: L1 브라우저 메모리 LRU 캐시
 * 현재 재생 구간 앞뒤의 복원 폴리곤 및 보간 프레임 캐싱용
 */
export class LRUCache<K, V> {
  private maxSize: number;
  private map = new Map<K, V>();

  constructor(maxSize = 128) {
    this.maxSize = maxSize;
  }

  public get(key: K): V | undefined {
    const value = this.map.get(key);
    if (value === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  public set(key: K, value: V): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxSize) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
      }
    }
    this.map.set(key, value);
  }

  public clear(): void {
    this.map.clear();
  }
}
