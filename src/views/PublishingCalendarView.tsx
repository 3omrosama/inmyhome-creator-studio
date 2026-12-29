import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Clock,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import type {
  Locale,
  PublishingCalendarResponse,
  PublishingPackage,
  PublishingSchedule,
} from '../types/studio';

interface PublishingCalendarViewProps {
  locale: Locale;
}

const COMMON_TIMEZONES = [
  'UTC',
  'Africa/Cairo',
  'Asia/Riyadh',
  'Asia/Dubai',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Los_Angeles',
];

export function PublishingCalendarView({ locale }: PublishingCalendarViewProps) {
  const t = TRANSLATIONS[locale].phase6;
  const tc = t.calendar;

  const [view, setView] = useState<'month' | 'week' | 'agenda'>('month');
  const [timezone, setTimezone] = useState('UTC');
  const [calendar, setCalendar] = useState<PublishingCalendarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [schedulingPkg, setSchedulingPkg] = useState<PublishingPackage | null>(null);
  const [reschedulingItem, setReschedulingItem] = useState<PublishingSchedule | null>(null);
  const [dateTimeInput, setDateTimeInput] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<PublishingCalendarResponse>(
        `/api/v1/publishing/calendar?view=${view}&timezone=${encodeURIComponent(timezone)}`,
      );
      setCalendar(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load calendar.');
    } finally {
      setLoading(false);
    }
  }, [view, timezone]);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);

  const openScheduleModal = (pkg: PublishingPackage) => {
    const defaultFuture = new Date(Date.now() + 86_400_000);
    setSchedulingPkg(pkg);
    setReschedulingItem(null);
    setDateTimeInput(defaultFuture.toISOString().slice(0, 16));
    setDurationMinutes(30);
    setNotes('');
  };

  const openRescheduleModal = (sched: PublishingSchedule) => {
    setReschedulingItem(sched);
    setSchedulingPkg(null);
    setDateTimeInput(new Date(sched.scheduledAtUtc).toISOString().slice(0, 16));
    setDurationMinutes(sched.durationMinutes);
    setNotes('');
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dateTimeInput) return;
    setSubmitting(true);
    setError(null);
    try {
      const iso = new Date(dateTimeInput).toISOString();
      if (schedulingPkg) {
        await apiRequest(`/api/v1/publishing/packages/${schedulingPkg.id}/schedule`, {
          method: 'POST',
          body: { scheduledAt: iso, timezone, durationMinutes, notes: notes.trim() || null },
        });
      } else if (reschedulingItem) {
        await apiRequest(`/api/v1/publishing/schedules/${reschedulingItem.id}/reschedule`, {
          method: 'POST',
          body: { scheduledAt: iso, timezone, durationMinutes, reason: notes.trim() || undefined },
        });
      }
      setSchedulingPkg(null);
      setReschedulingItem(null);
      await loadCalendar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save schedule.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelSchedule = async (scheduleId: string) => {
    setError(null);
    try {
      await apiRequest(`/api/v1/publishing/schedules/${scheduleId}/cancel`, {
        method: 'POST',
        body: {},
      });
      await loadCalendar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel schedule.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200">
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <div className="text-sm space-y-0.5">
          <div className="font-semibold">{t.internalScheduleNotice}</div>
          <p className="text-xs opacity-90">{t.disabledBannerBody}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{tc.heading}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{tc.subheading}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden">
            {(['month', 'week', 'agenda'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  view === v
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {v === 'month' ? tc.viewMonth : v === 'week' ? tc.viewWeek : tc.viewAgenda}
              </button>
            ))}
          </div>
          <select
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            aria-label={tc.timezoneLabel}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            {COMMON_TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="p-3 text-sm rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {calendar && calendar.conflicts.length > 0 && (
        <div className="p-3 text-xs rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {tc.conflictWarning} ({calendar.conflicts.length})
        </div>
      )}

      {loading || !calendar ? (
        <div className="p-8 text-center text-sm text-slate-500">...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Scheduled List */}
          <div className="lg:col-span-8 space-y-3">
            {calendar.schedules.length === 0 ? (
              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
                <CalendarDays className="w-8 h-8 mx-auto text-slate-400" />
                <p className="text-sm font-semibold">{tc.noSchedulesTitle}</p>
                <p className="text-xs text-slate-500">{tc.noSchedulesBody}</p>
              </div>
            ) : (
              calendar.schedules.map((s) => (
                <div
                  key={s.id}
                  className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="text-sm font-semibold">
                      {s.packageTitle || s.packageId}{' '}
                      <span className="text-xs font-mono text-slate-500">v{s.packageVersion}</span>
                    </div>
                    <div className="text-xs text-slate-500 flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5" />
                      <span className="font-mono">{s.scheduledAtLocal}</span> ({s.timezone})
                    </div>
                    <div className="text-[11px] text-amber-600 dark:text-amber-400">
                      {t.internalScheduleNotice}
                    </div>
                  </div>
                  {s.status === 'SCHEDULED' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openRescheduleModal(s)}
                        className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {tc.rescheduleBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCancelSchedule(s.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        {tc.cancelScheduleBtn}
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Right Sidebar: Approved Unscheduled + Drafts */}
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <h2 className="text-sm font-semibold">{tc.unscheduledApprovedTitle}</h2>
              {calendar.unscheduledApprovedPackages.length === 0 ? (
                <p className="text-xs text-slate-500">—</p>
              ) : (
                calendar.unscheduledApprovedPackages.map((pkg) => (
                  <div
                    key={pkg.id}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{pkg.title}</div>
                      <div className="text-[11px] font-mono text-slate-500">v{pkg.version}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openScheduleModal(pkg)}
                      className="px-2.5 py-1 text-[11px] font-medium text-white bg-blue-600 hover:bg-blue-700 rounded cursor-pointer shrink-0"
                    >
                      {tc.scheduleBtn}
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
              <h2 className="text-sm font-semibold">{tc.draftsTitle}</h2>
              {calendar.draftPackages.length === 0 ? (
                <p className="text-xs text-slate-500">—</p>
              ) : (
                calendar.draftPackages.map((pkg) => (
                  <div key={pkg.id} className="text-xs flex items-center justify-between py-1">
                    <span className="truncate">{pkg.title}</span>
                    <span className="text-[11px] text-slate-500 shrink-0 ms-2">
                      {t.statusLabels[pkg.status]}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Schedule / Reschedule Modal */}
      {(schedulingPkg || reschedulingItem) && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveSchedule(e)}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-5 space-y-4"
          >
            <h3 className="text-base font-semibold">{tc.modalScheduleTitle}</h3>
            <p className="text-xs text-amber-600 dark:text-amber-400">{t.internalScheduleNotice}</p>
            <div>
              <label className="block text-xs font-medium mb-1">{tc.dateTimeLabel}</label>
              <input
                type="datetime-local"
                required
                value={dateTimeInput}
                onChange={(e) => setDateTimeInput(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{tc.durationLabel}</label>
              <input
                type="number"
                min={15}
                max={240}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                {schedulingPkg ? tc.notesLabel : tc.reasonLabel}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setSchedulingPkg(null);
                  setReschedulingItem(null);
                }}
                className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {schedulingPkg ? tc.confirmSchedule : tc.confirmReschedule}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
