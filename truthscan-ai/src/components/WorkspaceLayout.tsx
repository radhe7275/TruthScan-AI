import { useState, type ReactNode } from 'react';
import {
  AudioWaveform,
  FileBarChart2,
  FileSearch,
  Film,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  Shield,
  Sun,
  X,
} from 'lucide-react';
import type { UserProfile } from '../../shared/types';

export type WorkspaceRoute =
  | 'dashboard'
  | 'image'
  | 'video'
  | 'audio'
  | 'results'
  | 'history'
  | 'reports'
  | 'settings';

interface WorkspaceLayoutProps {
  activeRoute: WorkspaceRoute;
  onNavigate: (route: WorkspaceRoute) => void;
  user: UserProfile;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onLogout: () => void;
  hasActiveReport: boolean;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  id: WorkspaceRoute;
  label: string;
  group: 'Workspace' | 'Detectors' | 'Governance';
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', group: 'Workspace', icon: LayoutDashboard },
  { id: 'results', label: 'Analysis Results', group: 'Workspace', icon: FileSearch },
  { id: 'image', label: 'Image Detector', group: 'Detectors', icon: ImageIcon },
  { id: 'video', label: 'Video Detector', group: 'Detectors', icon: Film },
  { id: 'audio', label: 'Audio Detector', group: 'Detectors', icon: AudioWaveform },
  { id: 'history', label: 'History', group: 'Governance', icon: History },
  { id: 'reports', label: 'Reports & Metrics', group: 'Governance', icon: FileBarChart2 },
  { id: 'settings', label: 'Settings', group: 'Governance', icon: Settings },
];

const ROUTE_TITLES: Record<WorkspaceRoute, string> = {
  dashboard: 'Dashboard',
  image: 'Image Detector',
  video: 'Video Detector',
  audio: 'Audio Detector',
  results: 'Analysis Results',
  history: 'Analysis History',
  reports: 'Reports & Evaluation Metrics',
  settings: 'Security & Settings',
};

export function WorkspaceLayout({
  activeRoute,
  onNavigate,
  user,
  theme,
  onToggleTheme,
  onLogout,
  hasActiveReport,
  children,
}: WorkspaceLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const renderNav = (closeOnSelect = false) => (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNavigate('dashboard');
            if (closeOnSelect) setMobileOpen(false);
          }}
          className="flex items-center gap-2.5 text-left"
        >
          <Shield className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="font-display font-bold text-base tracking-tight text-slate-950 dark:text-white whitespace-nowrap">
            TruthScan AI
          </span>
        </button>
        {closeOnSelect && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        {(['Workspace', 'Detectors', 'Governance'] as const).map((group) => (
          <div key={group}>
            <p className="px-3 mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              {group}
            </p>
            <div className="space-y-1">
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      if (closeOnSelect) setMobileOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'results' && hasActiveReport && !active && (
                      <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                        Active
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800/80 shrink-0">
        <div className="px-2 py-1.5">
          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
            {user.fullName}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{user.organization}</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="mt-2 w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 rounded-lg transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#060913] text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0A101F] sticky top-0 h-screen">
        {renderNav(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-[#0A101F] h-full border-r border-slate-200 dark:border-slate-800 z-10">
            {renderNav(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-8 border-b border-slate-200 dark:border-slate-800/80 bg-slate-50/90 dark:bg-[#060913]/90 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
                Forensic Console
              </span>
              <span className="text-slate-400 dark:text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-950 dark:text-white truncate">
                {ROUTE_TITLES[activeRoute]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] rounded-lg transition-colors whitespace-nowrap"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('image')}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap"
            >
              New Scan
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1320px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
