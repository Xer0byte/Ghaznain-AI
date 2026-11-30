import React from 'react';
import { Menu, Home } from 'lucide-react';

interface FeatureWindowBarProps {
  title: string;
  subtitle?: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  theme: 'light' | 'dark';
  onToggleSidebar: () => void;
  onCloseToHome: () => void;
  rightActions?: React.ReactNode;
  accentBadge?: string;
}

export const FeatureWindowBar: React.FC<FeatureWindowBarProps> = ({
  title,
  subtitle,
  icon: Icon,
  theme,
  onToggleSidebar,
  onCloseToHome,
  rightActions,
  accentBadge,
}) => {
  const isDark = theme === 'dark';

  return (
    <header
      className={`h-14 shrink-0 w-full px-3 sm:px-5 border-b flex items-center justify-between gap-3 z-30 select-none ${
        isDark
          ? 'bg-[#080808] border-[#1f1f1f] text-white'
          : 'bg-white border-gray-200 text-gray-900'
      }`}
    >
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
            isDark
              ? 'bg-[#121212] border-[#262626] text-neutral-300 hover:text-white hover:border-[#00ff9d]/50'
              : 'bg-gray-50 border-gray-200 text-gray-700 hover:text-black hover:border-black/40'
          }`}
          title="Toggle Sidebar"
          aria-label="Toggle Sidebar"
        >
          <Menu size={18} />
        </button>

        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
            isDark
              ? 'bg-[#00ff9d]/10 border-[#00ff9d]/30 text-[#00ff9d]'
              : 'bg-black text-white border-black'
          }`}
        >
          <Icon size={17} />
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-sm sm:text-base font-bold tracking-tight truncate">
              {title}
            </h1>
            {accentBadge && (
              <span
                className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 border ${
                  isDark
                    ? 'bg-[#00ff9d]/10 text-[#00ff9d] border-[#00ff9d]/30'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {accentBadge}
              </span>
            )}
          </div>
          {subtitle && (
            <p
              className={`text-[11px] truncate hidden md:block ${
                isDark ? 'text-neutral-400' : 'text-neutral-500'
              }`}
            >
              {subtitle}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {rightActions}
        <button
          type="button"
          onClick={onCloseToHome}
          className={`h-9 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            isDark
              ? 'bg-[#121212] border-[#262626] text-neutral-300 hover:text-white hover:border-white/30'
              : 'bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100 hover:text-black'
          }`}
          title="Return to Workspace Home"
        >
          <Home size={14} />
          <span className="hidden sm:inline">Workspace Home</span>
        </button>
      </div>
    </header>
  );
};
