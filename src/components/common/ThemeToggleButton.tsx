import { Moon, Sun } from 'lucide-react';
import { useAppStore } from '@/store';

interface ThemeToggleButtonProps {
  showLabel?: boolean;
  className?: string;
}

export function ThemeToggleButton({
  showLabel = false,
  className = '',
}: ThemeToggleButtonProps) {
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);

  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={isDark ? '라이트 모드로 전환' : '다크 모드로 전환'}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 py-2 text-xs font-medium text-slate-200 shadow-sm backdrop-blur-md transition hover:bg-slate-800 ${className}`}
    >
      {isDark ? (
        <>
          <Sun className="h-4 w-4 text-amber-400" />
          {showLabel && <span>라이트 모드</span>}
        </>
      ) : (
        <>
          <Moon className="h-4 w-4 text-sky-400" />
          {showLabel && <span>다크 모드</span>}
        </>
      )}
    </button>
  );
}
