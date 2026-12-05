import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  Database,
  Download,
  FileSpreadsheet,
  Save,
  Trash2,
} from 'lucide-react';
import { addDays, getRemainingSchedule, remainingCardAmounts } from '../../shared/calc';
import { formatSGD } from '../../shared/format';
import type { FinancialSnapshot } from '../../shared/types';
import { api } from '../lib/api';
import { createGoogleTasksReminders, exportToGoogleSheets } from '../lib/googleCalendar';

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeCsv(val: string | number | null | undefined): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function buildCsv(snapshot: FinancialSnapshot): string {
  const lines: string[] = [
    'Type,ProviderOrIssuer,Name,Last4,TotalOrBalance,InstalmentOrMin,PaidCountOrAmount,NextOrDueDate,Status',
  ];
  for (const p of snapshot.plans) {
    lines.push(
      [
        'BNPL',
        p.provider,
        p.merchant,
        '',
        p.totalAmount,
        p.instalmentAmount,
        `${p.instalmentsPaid}/${p.instalmentsTotal}`,
        p.nextDueDate,
        p.status,
      ]
        .map(escapeCsv)
        .join(',')
    );
  }
  for (const b of snapshot.bills) {
    lines.push(
      [
        'CreditCard',
        b.issuer,
        b.cardName,
        b.last4,
        b.statementBalance,
        b.minimumPayment,
        b.amountPaid,
        b.dueDate,
        b.status,
      ]
        .map(escapeCsv)
        .join(',')
    );
  }
  return lines.join('\r\n');
}

function toIcsDate(isoDate: string): string {
  return isoDate.replace(/-/g, '');
}

function buildIcs(snapshot: FinancialSnapshot): string {
  const events: string[] = [];
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

  for (const plan of snapshot.plans) {
    if (plan.status !== 'active') continue;
    const schedule = getRemainingSchedule(plan);
    for (const inst of schedule) {
      const reminderDate = addDays(inst.date, -2);
      const endDate = addDays(reminderDate, 1);
      events.push(
        [
          'BEGIN:VEVENT',
          `UID:laterlah-bnpl-${plan.id}-${inst.instalmentNumber}@laterlah.app`,
          `DTSTAMP:${nowStamp}`,
          `DTSTART;VALUE=DATE:${toIcsDate(reminderDate)}`,
          `DTEND;VALUE=DATE:${toIcsDate(endDate)}`,
          `SUMMARY:LaterLah Reminder: ${plan.provider} - ${plan.merchant} (${formatSGD(inst.amount)})`,
          `DESCRIPTION:Instalment ${inst.instalmentNumber}/${plan.instalmentsTotal} due on ${inst.date}. Amount: ${formatSGD(inst.amount)}.`,
          'END:VEVENT',
        ].join('\r\n')
      );
    }
  }

  for (const bill of snapshot.bills) {
    const rem = remainingCardAmounts(bill);
    if (rem.full <= 0) continue;
    const reminderDate = addDays(bill.dueDate, -2);
    const endDate = addDays(reminderDate, 1);
    events.push(
      [
        'BEGIN:VEVENT',
        `UID:laterlah-card-${bill.id}@laterlah.app`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART;VALUE=DATE:${toIcsDate(reminderDate)}`,
        `DTEND;VALUE=DATE:${toIcsDate(endDate)}`,
        `SUMMARY:LaterLah Reminder: ${bill.cardName} (****${bill.last4}) due ${formatSGD(rem.full)}`,
        `DESCRIPTION:Statement balance remaining: ${formatSGD(rem.full)} (Min ${formatSGD(rem.minimum)}). Due on ${bill.dueDate}. Pay in full to avoid interest.`,
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LaterLah//Payment Reminders//EN',
    'CALSCALE:GREGORIAN',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');
}

export default function Settings() {
  const [snapshot, setSnapshot] = useState<FinancialSnapshot | null>(null);
  const [monthlyIncome, setMonthlyIncome] = useState('');
  const [paydayDay, setPaydayDay] = useState('');
  const [bnplMonthlyCap, setBnplMonthlyCap] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const googleClientId =
    (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || '';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await api.getSnapshot();
      setSnapshot(snap);
      setMonthlyIncome(
        snap.profile.monthlyIncome !== null ? String(snap.profile.monthlyIncome) : ''
      );
      setPaydayDay(snap.profile.paydayDay !== null ? String(snap.profile.paydayDay) : '');
      setBnplMonthlyCap(
        snap.profile.bnplMonthlyCap !== null ? String(snap.profile.bnplMonthlyCap) : ''
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      await api.updateProfile({
        monthlyIncome: monthlyIncome.trim() === '' ? null : Number(monthlyIncome),
        paydayDay: paydayDay.trim() === '' ? null : Number(paydayDay),
        bnplMonthlyCap: bnplMonthlyCap.trim() === '' ? null : Number(bnplMonthlyCap),
      });
      setMessage('Profile saved.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadDemo = async () => {
    if (!window.confirm('Replace your current data with the LaterLah demo dataset?')) return;
    setError(null);
    setMessage(null);
    try {
      await api.loadDemoData();
      setMessage('Demo data loaded.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load demo data');
    }
  };

  const handleDeleteAll = async () => {
    if (!window.confirm('Delete ALL your LaterLah data permanently? This cannot be undone.')) {
      return;
    }
    setError(null);
    setMessage(null);
    try {
      await api.deleteAllData();
      setMessage('All data deleted.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete data');
    }
  };

  if (loading) {
    return <div className="h-44 rounded-xl border border-slate-200/80 bg-white animate-pulse" />;
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Settings</h1>

      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs space-y-4"
      >
        <h2 className="text-sm font-semibold text-slate-900">Budget &amp; payday</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Monthly income (SGD)
            </label>
            <input
              type="number"
              step="1"
              min="0"
              value={monthlyIncome}
              onChange={(e) => setMonthlyIncome(e.target.value)}
              placeholder="3200"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Payday (1–31)
            </label>
            <input
              type="number"
              min="1"
              max="31"
              value={paydayDay}
              onChange={(e) => setPaydayDay(e.target.value)}
              placeholder="25"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Monthly BNPL cap (SGD)
            </label>
            <input
              type="number"
              step="1"
              min="0"
              value={bnplMonthlyCap}
              onChange={(e) => setBnplMonthlyCap(e.target.value)}
              placeholder="150"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
            />
          </div>
        </div>
        <div className="pt-1">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Exports &amp; reminders</h2>
        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={() =>
              snapshot &&
              downloadFile('laterlah-export.csv', buildCsv(snapshot), 'text/csv;charset=utf-8')
            }
            disabled={!snapshot}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" />
            Export CSV
          </button>
          <button
            onClick={() =>
              snapshot &&
              downloadFile(
                'laterlah-reminders.ics',
                buildIcs(snapshot),
                'text/calendar;charset=utf-8'
              )
            }
            disabled={!snapshot}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Calendar className="h-3.5 w-3.5 text-slate-500" />
            Download reminders (.ics)
          </button>
          {googleClientId && (
            <>
              <button
                type="button"
                disabled={!snapshot || googleBusy}
                onClick={async () => {
                  if (!snapshot) return;
                  setGoogleBusy(true);
                  setError(null);
                  try {
                    const url = await exportToGoogleSheets(googleClientId, snapshot);
                    setMessage('Exported to Google Sheets.');
                    window.open(url, '_blank', 'noopener,noreferrer');
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Google Sheets export failed');
                  } finally {
                    setGoogleBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Google Sheets
              </button>
              <button
                type="button"
                disabled={!snapshot || googleBusy}
                onClick={async () => {
                  if (!snapshot) return;
                  setGoogleBusy(true);
                  setError(null);
                  try {
                    const count = await createGoogleTasksReminders(googleClientId, snapshot);
                    setMessage(`Added ${count} reminders to Google Tasks.`);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Google Tasks export failed');
                  } finally {
                    setGoogleBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
              >
                <CheckSquare className="h-3.5 w-3.5" />
                Google Tasks
              </button>
            </>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Data</h2>
        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={() => void handleLoadDemo()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Database className="h-3.5 w-3.5 text-teal-700" />
            Load demo data
          </button>
          <button
            onClick={() => void handleDeleteAll()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete all my data
          </button>
        </div>
        <p className="text-[11px] text-slate-400">
          Scoped to this browser’s anonymous ID. Screenshots are never stored.
        </p>
      </div>
    </div>
  );
}
