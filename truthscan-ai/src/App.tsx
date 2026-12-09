import { useEffect, useState } from 'react';
import type { AnalysisReport, UserProfile, UserSettings } from '../shared/types';
import { api, setAuthToken, type AuthResponse } from './lib/api';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { WorkspaceLayout, type WorkspaceRoute } from './components/WorkspaceLayout';
import { DashboardPage } from './pages/DashboardPage';
import { ImageDetectorPage } from './pages/ImageDetectorPage';
import { VideoDetectorPage } from './pages/VideoDetectorPage';
import { AudioDetectorPage } from './pages/AudioDetectorPage';
import { AnalysisResultsPage } from './pages/AnalysisResultsPage';
import { HistoryPage } from './pages/HistoryPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';

type AppView = 'landing' | 'auth' | 'workspace';

export default function App() {
  const [view, setView] = useState<AppView>('landing');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [workspaceRoute, setWorkspaceRoute] = useState<WorkspaceRoute>('dashboard');

  const [user, setUser] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettings>({
    retentionHours: 0,
    strictUncertainThreshold: true,
    includeMetadataInPdf: true,
    themePreference: 'dark',
  });
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [activeReport, setActiveReport] = useState<AnalysisReport | null>(null);
  const [sandboxLoading, setSandboxLoading] = useState(false);

  // Sync `.dark` class on <html> for Tailwind v4 custom-variant dark
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleAuthenticated = (auth: AuthResponse) => {
    setAuthToken(auth.token);
    setUser(auth.user);
    setSettings(auth.settings);
    if (auth.settings.themePreference) {
      setTheme(auth.settings.themePreference);
    }
    setView('workspace');
    setWorkspaceRoute('dashboard');
  };

  const handleQuickSandbox = async () => {
    setSandboxLoading(true);
    try {
      const auth = await api.sandboxLogin();
      handleAuthenticated(auth);
    } finally {
      setSandboxLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    setActiveReport(null);
    setView('landing');
  };

  const handleAnalysisComplete = (report: AnalysisReport) => {
    setActiveReport(report);
    setWorkspaceRoute('results');
  };

  const handleInspectReport = async (id: string) => {
    try {
      const { report } = await api.getAnalysis(id);
      setActiveReport(report);
      setWorkspaceRoute('results');
    } catch {
      // ignore if deleted
    }
  };

  if (view === 'landing') {
    return (
      <LandingPage
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onEnterAuth={(mode) => {
          setAuthMode(mode);
          setView('auth');
        }}
        onQuickSandbox={handleQuickSandbox}
        sandboxLoading={sandboxLoading}
      />
    );
  }

  if (view === 'auth' || !user) {
    return (
      <AuthPage
        initialMode={authMode}
        onBack={() => setView('landing')}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <WorkspaceLayout
      activeRoute={workspaceRoute}
      onNavigate={setWorkspaceRoute}
      user={user}
      theme={theme}
      onToggleTheme={handleToggleTheme}
      onLogout={handleLogout}
      hasActiveReport={Boolean(activeReport)}
    >
      {workspaceRoute === 'dashboard' && (
        <DashboardPage
          theme={theme}
          onNavigate={setWorkspaceRoute}
          onInspectReport={handleInspectReport}
        />
      )}
      {workspaceRoute === 'image' && (
        <ImageDetectorPage onAnalysisComplete={handleAnalysisComplete} />
      )}
      {workspaceRoute === 'video' && (
        <VideoDetectorPage onAnalysisComplete={handleAnalysisComplete} />
      )}
      {workspaceRoute === 'audio' && (
        <AudioDetectorPage onAnalysisComplete={handleAnalysisComplete} />
      )}
      {workspaceRoute === 'results' && (
        <AnalysisResultsPage
          report={activeReport}
          theme={theme}
          includeMetadataInPdf={settings.includeMetadataInPdf}
          onNavigate={setWorkspaceRoute}
        />
      )}
      {workspaceRoute === 'history' && (
        <HistoryPage onInspectReport={handleInspectReport} onNavigate={setWorkspaceRoute} />
      )}
      {workspaceRoute === 'reports' && (
        <ReportsPage
          theme={theme}
          includeMetadataInPdf={settings.includeMetadataInPdf}
          onInspectReport={handleInspectReport}
        />
      )}
      {workspaceRoute === 'settings' && (
        <SettingsPage
          user={user}
          settings={settings}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onSettingsUpdated={setSettings}
        />
      )}
    </WorkspaceLayout>
  );
}
