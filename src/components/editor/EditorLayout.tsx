import { useEffect, type ReactNode } from 'react';
import { EditorHeader } from './EditorHeader';
import { EditorLeftPanel } from './EditorLeftPanel';
import { EditorInspector } from './EditorInspector';
import { MultiTrackTimeline } from './MultiTrackTimeline';
import type { MapController } from '@/engine/map/MapController';
import { useAppStore, useEditorStore, useTimelineStore } from '@/store';

interface EditorLayoutProps {
  mapController: MapController | null;
  children: ReactNode; // MapCanvas
}

/**
 * Section 4.2: 에디터 모드 (Editor Mode) — Figma + 영상 편집기 스타일
 */
export function EditorLayout({ mapController, children }: EditorLayoutProps) {
  const statusMessage = useEditorStore((s) => s.statusMessage);

  // 에디터 단축키 (Cmd/Ctrl+Z, Shift+Z, V/P/F/S/M, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      const editor = useEditorStore.getState();
      const app = useAppStore.getState();

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          const next = editor.popRedo(app.project);
          if (next) {
            app.setProject(next);
            useTimelineStore.getState().setTimeRange(next.timeRange);
          }
        } else {
          const prev = editor.popUndo(app.project);
          if (prev) {
            app.setProject(prev);
            useTimelineStore.getState().setTimeRange(prev.timeRange);
          }
        }
        return;
      }

      switch (e.key.toLowerCase()) {
        case 'v':
          editor.setActiveTool('select');
          break;
        case 'p':
          editor.setActiveTool('pen');
          break;
        case 'f':
          editor.setActiveTool('freehand');
          break;
        case 's':
          editor.setActiveTool('split');
          break;
        case 'm':
          editor.setActiveTool('merge');
          break;
        case 'backspace':
        case 'delete':
          if (editor.activeTool === 'pen') {
            e.preventDefault();
            mapController?.undoBezierAnchor();
          }
          break;
        case 'enter':
          if (editor.activeTool === 'pen') {
            e.preventDefault();
            mapController?.finishBezierPath();
          }
          break;
        case 'escape':
          editor.clearMergeCandidates();
          mapController?.cancelBezierPath();
          if (editor.editingVerticesKeyframeId) {
            mapController?.cancelVertexEdit();
            editor.setEditingVerticesKeyframeId(null);
          }
          editor.setActiveTool('select');
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mapController]);

  return (
    <div className="flex h-full w-full flex-col bg-slate-950">
      <EditorHeader />
      <div className="flex min-h-0 flex-1">
        <EditorLeftPanel mapController={mapController} />
        <main className="relative min-w-0 flex-1">
          {children}
          {statusMessage && (
            <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded-xl border border-amber-400/50 bg-slate-900/95 px-4 py-2 text-xs font-medium text-amber-200 shadow-xl backdrop-blur-md">
              {statusMessage}
            </div>
          )}
        </main>
        <EditorInspector mapController={mapController} />
      </div>
      <MultiTrackTimeline mapController={mapController} />
    </div>
  );
}
