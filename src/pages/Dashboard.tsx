import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarPlus,
  CreditCard,
  Database,
  Layers,
  ScanLine,
  ShieldCheck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  debtFreeDate,
  dueWithinDays,
  monthlyObligations,
  projectTimeline,
  remainingCardAmounts,
  safeToSpendToday,
} from '../../shared/calc';
import { formatDateSG, formatMonthSG, formatSGD } from '../../shared/format';
import type { FinancialSnapshot } from '../../shared/types';
import { api } from '../lib/api';
import { buildGoogleCalendarLink } from '../lib/googleCalendar';

export default function Dashboard() {
  const [snapshot, setSnapshot] = useState<FinancialSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getSnapshot();
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const handleLoadDemo = async () => {
    setLoadingDemo(true);
    setError(null);
    try {
      const data = await api.loadDemoData();
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load demo data');
    } finally {
      setLoadingDemo(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-7 w-40 bg-slate-200/80 rounded-lg" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="h-36 bg-white border border-slate-200/80 rounded-xl" />
          <div className="h-36 bg-white border border-slate-200/80 rounded-xl" />
        </div>
        <div className="h-72 bg-white border border-slate-200/80 rounded-xl" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-white p-6 space-y-3 shadow-2xs">
        <div className="flex items-center gap-2 text-rose-700 font-semibold text-sm">
          <AlertTriangle className="h-4 w-4" />
          Could not load your data
        </div>
        <p className="text-sm text-slate-600">{error}</p>
        <button
          onClick={() => void loadSnapshot()}
          className="inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!snapshot) return null;

  const { profile, plans, bills, today } = snapshot;
  const currentMonth = today.slice(0, 7);
  const activePlans = plans.filter((p) => p.status === 'active');
  const isEmpty = plans.length === 0 && bills.length === 0;

  const obligations = monthlyObligations(plans, bills, currentMonth);
  const safe = safeToSpendToday(profile, plans, bills, today);
  const bnplDebtFree = debtFreeDate(plans);
  const dueSoon = dueWithinDays(plans, bills, 7, today);
  const timeline = projectTimeline(plans, bills, 12, currentMonth).map((pt) => ({
    ...pt,
    label: formatMonthSG(pt.month).replace(' 20', ' ’'),
  }));

  const unpaidBills = bills.filter((b) => remainingCardAmounts(b).full > 0);
  const totalUnpaidCards = unpaidBills.reduce((s, b) => s + remainingCardAmounts(b).full, 0);
  const totalMinCards = unpaidBills.reduce((s, b) => s + remainingCardAmounts(b).minimum, 0);
  const nextCardDue = unpaidBills.length > 0 ? unpaidBills[0].dueDate : null;

  const bnplCap = profile.bnplMonthlyCap;
  const capPct =
    bnplCap && bnplCap > 0 ? Math.min(100, Math.round((obligations.bnpl / bnplCap) * 100)) : 0;
  const isOverCap = bnplCap !== null && obligations.bnpl > bnplCap;

  return (
    <div className="space-y-6">
      {/* Header + primary actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Overview</h1>
          <span className="text-xs font-medium text-slate-400">
            {formatDateSG(today)}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/add"
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
          >
            <ScanLine className="h-3.5 w-3.5" />
            Add statement
          </Link>
          <Link
            to="/guardian"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
            Checkout Guardian
          </Link>
        </div>
      </div>

      {/* Clean empty state */}
      {isEmpty && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-2xs">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900">No plans or bills tracked yet</h2>
            <p className="text-xs text-slate-500">
              Load the Singapore demo dataset or upload a statement screenshot to get started.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              onClick={() => void handleLoadDemo()}
              disabled={loadingDemo}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <Database className="h-3.5 w-3.5" />
              {loadingDemo ? 'Loading…' : 'Load demo data'}
            </button>
            <Link
              to="/add"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Add statement
            </Link>
          </div>
        </div>
      )}

      {/* Primary KPI row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Owed this month</span>
            <span className="text-[11px] font-medium text-slate-400">
              {formatMonthSG(currentMonth)}
            </span>
          </div>
          <div className="mt-2 text-3xl sm:text-[34px] font-semibold tracking-tight text-slate-900 tabular-nums">
            {formatSGD(obligations.totalIfPayFull)}
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-teal-600" />
              BNPL <strong className="text-slate-900 tabular-nums">{formatSGD(obligations.bnpl)}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-indigo-500" />
              Cards <strong className="text-slate-900 tabular-nums">{formatSGD(obligations.cardFull)}</strong>
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Safe to spend today</span>
            {safe.nextPaydayDate && (
              <span className="text-[11px] font-medium text-slate-400">
                Payday {formatDateSG(safe.nextPaydayDate)}
              </span>
            )}
          </div>
          {safe.amount !== null ? (
            <>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="text-3xl sm:text-[34px] font-semibold tracking-tight text-teal-700 tabular-nums">
                  {formatSGD(safe.amount)}
                </span>
                <span className="text-sm font-medium text-slate-400">/ day</span>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>
                  {safe.daysToNextPayday} {safe.daysToNextPayday === 1 ? 'day' : 'days'} left
                </span>
                <span className="tabular-nums">
                  {formatSGD(safe.bnplDueInCycle + safe.cardsDueInCycle)} due before payday
                </span>
              </div>
            </>
          ) : (
            <div className="mt-3 space-y-2.5">
              <div className="text-2xl font-semibold text-slate-300 tabular-nums">—</div>
              <Link
                to="/settings"
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                Set income &amp; payday in Settings <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* BNPL & Credit Cards summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-teal-700" />
              <h2 className="text-sm font-semibold text-slate-900">BNPL</h2>
            </div>
            <Link
              to="/plans"
              className="text-xs font-medium text-slate-500 hover:text-teal-700 inline-flex items-center gap-0.5"
            >
              View all <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <div className="text-[11px] text-slate-500">This month</div>
              <div className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
                {formatSGD(obligations.bnpl)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Active plans</div>
              <div className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
                {activePlans.length}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Debt-free</div>
              <div className="text-sm font-semibold text-slate-900 mt-1">
                {bnplDebtFree ? formatDateSG(bnplDebtFree) : 'Debt-free'}
              </div>
            </div>
          </div>

          {bnplCap !== null && (
            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500">Monthly cap</span>
                <span
                  className={`font-semibold tabular-nums ${
                    isOverCap ? 'text-rose-600' : 'text-slate-700'
                  }`}
                >
                  {formatSGD(obligations.bnpl)} / {formatSGD(bnplCap)}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    isOverCap ? 'bg-rose-500' : capPct >= 85 ? 'bg-amber-500' : 'bg-teal-600'
                  }`}
                  style={{ width: `${capPct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-2xs flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-semibold text-slate-900">Credit cards</h2>
              </div>
              <Link
                to="/cards"
                className="text-xs font-medium text-slate-500 hover:text-teal-700 inline-flex items-center gap-0.5"
              >
                View all <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <div className="text-[11px] text-slate-500">Balances due</div>
                <div className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
                  {formatSGD(totalUnpaidCards)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Minimum due</div>
                <div className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
                  {formatSGD(totalMinCards)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Next due</div>
                <div className="text-sm font-semibold text-slate-900 mt-1">
                  {nextCardDue ? formatDateSG(nextCardDue) : 'All paid'}
                </div>
              </div>
            </div>
          </div>

          {totalUnpaidCards > 0 && (
            <div className="pt-2 border-t border-slate-100">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 border border-amber-200/80 px-2.5 py-1 text-[11px] font-medium text-amber-800">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                Pay in full to avoid interest
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 12-month stacked bar chart */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <h2 className="text-sm font-semibold text-slate-900">12-month forecast</h2>
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-teal-600" />
              BNPL
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-indigo-500" />
              Credit cards
            </span>
            {bnplCap !== null && bnplCap > 0 && (
              <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                <span className="h-0.5 w-3 bg-amber-500" />
                Cap {formatSGD(bnplCap)}
              </span>
            )}
          </div>
        </div>
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={timeline} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v: number) => `$${v}`}
              />
              <Tooltip
                cursor={{ fill: '#f8fafc' }}
                formatter={(value: number, name: string) => [
                  formatSGD(value),
                  name === 'bnpl' ? 'BNPL' : 'Credit cards',
                ]}
                contentStyle={{
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="bnpl" stackId="a" fill="#0d9488" radius={[0, 0, 3, 3]} maxBarSize={36} />
              <Bar dataKey="card" stackId="a" fill="#6366f1" radius={[3, 3, 0, 0]} maxBarSize={36} />
              {bnplCap !== null && bnplCap > 0 && (
                <ReferenceLine
                  y={bnplCap}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                />
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Due this week */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-slate-900">Due this week</h2>
          <span className="text-xs text-slate-400">
            {dueSoon.length} {dueSoon.length === 1 ? 'item' : 'items'}
          </span>
        </div>

        {dueSoon.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">No payments due in the next 7 days.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {dueSoon.map((item) => (
              <div
                key={`${item.kind}-${item.id}-${item.dueDate}`}
                className="py-3 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        item.kind === 'bnpl' ? 'bg-teal-600' : 'bg-indigo-500'
                      }`}
                    />
                    <span className="text-sm font-medium text-slate-900 truncate">
                      {item.title}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 pl-4">{item.subtitle}</div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <div className="text-sm font-semibold text-slate-900 tabular-nums">
                      {formatSGD(item.amount)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {item.daysUntil === 0
                        ? 'Today'
                        : item.daysUntil === 1
                          ? 'Tomorrow'
                          : `${formatDateSG(item.dueDate)} · ${item.daysUntil}d`}
                    </div>
                  </div>
                  <a
                    href={buildGoogleCalendarLink({
                      title: `LaterLah Reminder: ${item.title} (${formatSGD(item.amount)})`,
                      dueDate: item.dueDate,
                      details: `${item.subtitle}. Due on ${formatDateSG(item.dueDate)}. Amount: ${formatSGD(item.amount)}.`,
                    })}
                    target="_blank"
                    rel="noreferrer"
                    title="Add reminder to Google Calendar"
                    className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:bg-slate-50 hover:text-teal-700 hover:border-slate-300 transition-colors"
                  >
                    <CalendarPlus className="h-4 w-4" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
