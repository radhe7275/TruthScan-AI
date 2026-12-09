import { useEffect, useState } from 'react';
import { Check, Moon, ShieldCheck, Sun, Trash2 } from 'lucide-react';
import type { UserProfile, UserSettings } from '../../shared/types';
import { api } from '../lib/api';

interface SettingsPageProps {
  user: UserProfile;
  settings: UserSettings;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onSettingsUpdated: (next: UserSettings) => void;
}

export function SettingsPage({
  user,
  settings,
  theme,
  onToggleTheme,
  onSettingsUpdated,
}: SettingsPageProps) {
  const [retentionHours, setRetentionHours] = useState(settings.retentionHours);
  const [strictUncertain, setStrictUncertain] = useState(settings.strictUncertainThreshold);
  const [includeMetaPdf, setIncludeMetaPdf] = useState(settings.includeMetadataInPdf);
  const [tempFilesActive, setTempFilesActive] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  const [purging, setPurging] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    api
      .getSettings()
      .then((res) => {
        setRetentionHours(res.settings.retentionHours);
        setStrictUncertain(res.settings.strictUncertainThreshold);
        setIncludeMetaPdf(res.settings.includeMetadataInPdf);
        setTempFilesActive(res.tempFilesActive);
      })
      .catch(() => undefined);
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await api.updateSettings({
        retentionHours,
        strictUncertainThreshold: strictUncertain,
        includeMetadataInPdf: includeMetaPdf,
        themePreference: theme,
      });
      onSettingsUpdated(res.settings);
      setTempFilesActive(res.tempFilesActive);
      setFeedback('Forensic governance settings saved.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handlePurge = async () => {
    setPurging(true);
    setFeedback(null);
    try {
      const res = await api.purgeTempStorage();
      setTempFilesActive(res.tempFilesActive);
      setFeedback(`Temporary storage purged (${res.purgedCount} file(s) removed).`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Purge failed.');
    } finally {
      setPurging(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
          Security, Retention & Preferences
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Control temporary file lifecycle, evidence fusion abstention thresholds, PDF dossier
          fields, and workspace theme.
        </p>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/30 text-xs text-blue-800 dark:text-blue-300 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Account Profile */}
      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222]">
        <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
          Analyst Account
        </h3>
        <div className="mt-4 grid sm:grid-cols-3 gap-4 text-xs">
          <div>
            <p className="text-slate-500 dark:text-slate-400">Full Name</p>
            <p className="mt-1 font-medium text-slate-950 dark:text-white">{user.fullName}</p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Email</p>
            <p className="mt-1 font-mono text-slate-950 dark:text-white">{user.email}</p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Organization</p>
            <p className="mt-1 font-medium text-slate-950 dark:text-white">{user.organization}</p>
          </div>
        </div>
      </section>

      {/* Retention & Evidence Controls */}
      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C1222] space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              Temporary File Retention Policy
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Controls how long uploaded raw media remains in confined temporary storage before
              automatic deletion.
            </p>
          </div>
          <select
            value={retentionHours}
            onChange={(e) => setRetentionHours(Number(e.target.value))}
            aria-label="Temporary file retention duration"
            className="px-3.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#060913] text-slate-950 dark:text-white focus:outline-none focus:border-blue-500"
          >
            <option value={0}>Immediate purge after analysis (Recommended)</option>
            <option value={1}>Delete after 1 hour</option>
            <option value={24}>Delete after 24 hours</option>
            <option value={168}>Delete after 7 days</option>
          </select>
        </div>

        <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <p className="text-sm font-medium text-slate-950 dark:text-white">
              Strict Uncertain Abstention Band (36%–64%)
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Widens the Uncertain / insufficient evidence range to minimize false accusations on
              heavily compressed or ambiguous media.
            </p>
          </div>
          <input
            type="checkbox"
            checked={strictUncertain}
            onChange={(e) => setStrictUncertain(e.target.checked)}
            className="mt-1 h-4 w-4 accent-blue-600"
          />
        </div>

        <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <p className="text-sm font-medium text-slate-950 dark:text-white">
              Include Extracted Container Tags in PDF Reports
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Embeds raw EXIF, PNG text chunks, and audio container headers inside exported PDF
              dossiers.
            </p>
          </div>
          <input
            type="checkbox"
            checked={includeMetaPdf}
            onChange={(e) => setIncludeMetaPdf(e.target.checked)}
            className="mt-1 h-4 w-4 accent-blue-600"
          />
        </div>

        <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <p className="text-sm font-medium text-slate-950 dark:text-white">
              Interface Appearance
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Switch between dark navy cybersecurity console and high-contrast light mode.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg hover:border-blue-500 transition-colors whitespace-nowrap"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              Active files in temporary sandbox:{' '}
              <strong className="font-mono text-slate-950 dark:text-white">
                {tempFilesActive}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handlePurge}
              disabled={purging}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{purging ? 'Purging...' : 'Purge Temp Storage'}</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
