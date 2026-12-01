import { create } from 'zustand';
import type { HistoricalTimestamp, TimeRange } from '@/types';
import { SAMPLE_PROJECT } from '@/data/sampleScenario';
import { clampTime } from '@/utils/timeFormat';

export type PlaybackSpeed = 0.5 | 1 | 2 | 4;

interface TimelineState {
  currentTime: HistoricalTimestamp;
  timeRange: TimeRange;
  isPlaying: boolean;
  playbackSpeed: PlaybackSpeed;
  /** 드래그 스크러빙 중에는 모핑을 생략하고 스냅샷만 즉시 전환 (Section 6.2) */
  isScrubbing: boolean;
  cameraScriptingEnabled: boolean;

  setCurrentTime: (time: HistoricalTimestamp) => void;
  setTimeRange: (range: TimeRange) => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  setPlaybackSpeed: (speed: PlaybackSpeed) => void;
  setScrubbing: (scrubbing: boolean) => void;
  setCameraScriptingEnabled: (enabled: boolean) => void;
  jumpToTime: (time: HistoricalTimestamp) => void;
}

export const useTimelineStore = create<TimelineState>((set, get) => ({
  currentTime: SAMPLE_PROJECT.timeRange.start,
  timeRange: SAMPLE_PROJECT.timeRange,
  isPlaying: false,
  playbackSpeed: 1,
  isScrubbing: false,
  cameraScriptingEnabled: true,

  setCurrentTime: (time) => {
    const { timeRange } = get();
    set({ currentTime: clampTime(time, timeRange.start, timeRange.end) });
  },

  setTimeRange: (timeRange) =>
    set((state) => ({
      timeRange,
      currentTime: clampTime(state.currentTime, timeRange.start, timeRange.end),
    })),

  play: () => set({ isPlaying: true }),
  pause: () => set({ isPlaying: false }),
  togglePlay: () => set((state) => ({ isPlaying: !state.isPlaying })),
  setPlaybackSpeed: (playbackSpeed) => set({ playbackSpeed }),
  setScrubbing: (isScrubbing) => set({ isScrubbing }),
  setCameraScriptingEnabled: (cameraScriptingEnabled) =>
    set({ cameraScriptingEnabled }),

  jumpToTime: (time) => {
    const { timeRange } = get();
    set({
      currentTime: clampTime(time, timeRange.start, timeRange.end),
      isPlaying: false,
    });
  },
}));
