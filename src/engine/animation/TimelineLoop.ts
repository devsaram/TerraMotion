/**
 * Section 2: requestAnimationFrame 기반 타임라인 루프
 */
export class TimelineLoop {
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private onTick: (deltaSeconds: number) => void;

  constructor(onTick: (deltaSeconds: number) => void) {
    this.onTick = onTick;
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();

    const frame = (now: number) => {
      const deltaSeconds = Math.min(0.1, (now - this.lastFrameMs) / 1000);
      this.lastFrameMs = now;
      this.onTick(deltaSeconds);
      this.rafId = requestAnimationFrame(frame);
    };

    this.rafId = requestAnimationFrame(frame);
  }

  public stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
