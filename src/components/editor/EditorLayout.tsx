import type { ReactNode } from 'react';
import { EditorHeader } from './EditorHeader';
import { EditorLeftPanel } from './EditorLeftPanel';
import { EditorInspector } from './EditorInspector';
import { MultiTrackTimeline } from './MultiTrackTimeline';

interface EditorLayoutProps {
  children: ReactNode; // MapCanvas
}

/**
 * Section 4.2: 에디터 모드 (Editor Mode) — Figma + 영상 편집기 스타일
 */
export function EditorLayout({ children }: EditorLayoutProps) {
  return (
    <div className="flex h-full w-full flex-col bg-slate-950">
      <EditorHeader />
      <div className="flex min-h-0 flex-1">
        <EditorLeftPanel />
        <main className="relative min-w-0 flex-1">{children}</main>
        <EditorInspector />
      </div>
      <MultiTrackTimeline />
    </div>
  );
}
