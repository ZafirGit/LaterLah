import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CalendarPlus,
  CreditCard,
  Layers,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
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
        <div className="h-8 w-48 bg-slate-200 rounded-lg" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="h-36 bg-white border border-slate-200 rounded-2xl" />
          <div className="h-36 bg-white border border-slate-200 rounded-2xl" />
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-2xl" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 space-y-3">
        <div className="flex items-center gap-2 text-rose-800 font-semibold">
          <AlertTriangle className="h-5 w-5" />
          Could not load your data
        </div>
        <p className="text-sm text-rose-700">{error}</p>
        <button
          onClick={() => void loadSnapshot()}
          className="inline-flex items-center rounded-xl bg-rose-700 px-4 py-2 text-sm font-medium text-white hover:bg-rose-800"
        >
          Try again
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
  const capPct = bnplCap && bnplCap > 0 ? Math.min(100, Math.round((obligations.bnpl / bnplCap) * 100)) : 0;
  const isOverCap = bnplCap !== null && obligations.bnpl > bnplCap;

  return (
    <div className="space-y-6">
      {/* Header + quick actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500">
            {formatMonthSG(currentMonth)} · As of {formatDateSG(today)} (SGT)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/add"
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-teal-700 transition-colors"
          >
            <ScanLine className="h-4 w-4" />
            Add statement
          </Link>
          <Link
            to="/guardian"
            className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm font-semibold text-teal-800 hover:bg-teal-100 transition-colors"
          >
            <ShieldCheck className="h-4 w-4" />
            Checkout Guardian
          </Link>
        </div>
      </div>

      {/* Empty state banner */}
      {isEmpty && (
        <div className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50 via-white to-slate-50 p-6 md:p-8 shadow-xs">
          <div className="max-w-xl space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-100 px-3 py-1 text-xs font-semibold text-teal-800">
              <Sparkles className="h-3.5 w-3.5" />
              Welcome to LaterLah
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              See all your BNPL plans and credit card bills in one place
            </h2>
            <p className="text-sm text-slate-600">
              Start by loading realistic Singapore demo data to explore the dashboard and Checkout
              Guardian, or paste a statement screenshot to add your own.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <button
                onClick={() => void handleLoadDemo()}
                disabled={loadingDemo}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-teal-700 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                {loadingDemo ? 'Loading demo data...' : 'Load demo data'}
              </button>
              <Link
                to="/add"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ScanLine className="h-4 w-4" />
                Paste screenshot
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Hero metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Owed this month</span>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
              {formatMonthSG(currentMonth)}
            </span>
          </div>
          <div className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatSGD(obligations.totalIfPayFull)}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-teal-600" />
              BNPL: <strong className="tabular-nums">{formatSGD(obligations.bnpl)}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
              Credit cards: <strong className="tabular-nums">{formatSGD(obligations.cardFull)}</strong>
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Safe to spend today</span>
            <Wallet className="h-4 w-4 text-teal-600" />
          </div>
          {safe.amount !== null ? (
            <>
              <div className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-teal-700 tabular-nums">
                {formatSGD(safe.amount)}
                <span className="text-base font-medium text-slate-400"> / day</span>
              </div>
              <p className="mt-3 text-xs text-slate-600">
                {safe.daysToNextPayday} {safe.daysToNextPayday === 1 ? 'day' : 'days'} until payday (
                {formatDateSG(safe.nextPaydayDate)}) · After {formatSGD(safe.bnplDueInCycle + safe.cardsDueInCycle)}{' '}
                in bills due this cycle
              </p>
            </>
          ) : (
            <div className="mt-3 space-y-2">
              <p className="text-sm text-slate-600">{safe.reason}</p>
              <Link
                to="/settings"
                className="inline-flex items-center gap-1 text-sm font-semibold text-teal-700 hover:text-teal-800"
              >
                Set income &amp; payday <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* BNPL & Credit Cards summary cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-teal-50 p-2 text-teal-700">
                  <Layers className="h-4 w-4" />
                </div>
                <h2 className="font-semibold text-slate-900">BNPL plans</h2>
              </div>
              <Link
                to="/plans"
                className="text-xs font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1"
              >
                Manage <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-1">
              <div>
                <div className="text-xs text-slate-500">This month</div>
                <div className="text-lg font-bold text-slate-900 tabular-nums">
                  {formatSGD(obligations.bnpl)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Active plans</div>
                <div className="text-lg font-bold text-slate-900 tabular-nums">
                  {activePlans.length}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Debt-free</div>
                <div className="text-sm font-bold text-slate-900 pt-1">
                  {bnplDebtFree ? formatDateSG(bnplDebtFree) : 'Debt-free'}
                </div>
              </div>
            </div>

            {bnplCap !== null && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Monthly BNPL cap</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      isOverCap ? 'text-rose-600' : 'text-slate-700'
                    }`}
                  >
                    {formatSGD(obligations.bnpl)} / {formatSGD(bnplCap)}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isOverCap ? 'bg-rose-500' : capPct >= 80 ? 'bg-amber-500' : 'bg-teal-600'
                    }`}
                    style={{ width: `${capPct}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-indigo-50 p-2 text-indigo-700">
                  <CreditCard className="h-4 w-4" />
                </div>
                <h2 className="font-semibold text-slate-900">Credit cards</h2>
              </div>
              <Link
                to="/cards"
                className="text-xs font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1"
              >
                Manage <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-1">
              <div>
                <div className="text-xs text-slate-500">Balances due</div>
                <div className="text-lg font-bold text-slate-900 tabular-nums">
                  {formatSGD(totalUnpaidCards)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Minimum due</div>
                <div className="text-lg font-bold text-slate-900 tabular-nums">
                  {formatSGD(totalMinCards)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Next due</div>
                <div className="text-sm font-bold text-slate-900 pt-1">
                  {nextCardDue ? formatDateSG(nextCardDue) : 'All paid'}
                </div>
              </div>
            </div>

            {totalUnpaidCards > 0 && (
              <div className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs font-medium text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Pay in full to avoid interest
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 12-month stacked bar chart */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h2 className="font-semibold text-slate-900">12-month obligation forecast</h2>
            <p className="text-xs text-slate-500">
              Projected BNPL instalments vs credit card statements due each month
            </p>
          </div>
          {bnplCap !== null && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full self-start">
              <span className="h-0.5 w-3 bg-amber-500 inline-block" />
              BNPL cap: {formatSGD(bnplCap)}
            </span>
          )}
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={timeline} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <YAxis
                tick={{ fontSize: 12, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v: number) => `$${v}`}
              />
              <Tooltip
                formatter={(value: number, name: string) => [
                  formatSGD(value),
                  name === 'bnpl' ? 'BNPL' : 'Credit cards',
                ]}
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                }}
              />
              <Legend
                formatter={(value: string) => (value === 'bnpl' ? 'BNPL' : 'Credit cards')}
                iconType="circle"
              />
              <Bar dataKey="bnpl" stackId="a" fill="#0d9488" radius={[0, 0, 4, 4]} />
              <Bar dataKey="card" stackId="a" fill="#6366f1" radius={[4, 4, 0, 0]} />
              {bnplCap !== null && bnplCap > 0 && (
                <ReferenceLine
                  y={bnplCap}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  strokeWidth={2}
                />
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Due this week */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-teal-600" />
            <h2 className="font-semibold text-slate-900">Due in the next 7 days</h2>
          </div>
          <span className="text-xs text-slate-500">
            {dueSoon.length} {dueSoon.length === 1 ? 'payment' : 'payments'}
          </span>
        </div>

        {dueSoon.length === 0 ? (
          <p className="text-sm text-slate-500">
            Nothing due in the next 7 days. You’re clear for the week!
          </p>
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
                      className={`inline-block h-2 w-2 rounded-full ${
                        item.kind === 'bnpl' ? 'bg-teal-600' : 'bg-indigo-500'
                      }`}
                    />
                    <span className="font-medium text-slate-900 truncate">{item.title}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{item.subtitle}</div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <div className="font-semibold text-slate-900 tabular-nums">
                      {formatSGD(item.amount)}
                    </div>
                    <div className="text-xs text-slate-500">
                      {item.daysUntil === 0
                        ? 'Due today'
                        : item.daysUntil === 1
                          ? 'Tomorrow'
                          : `In ${item.daysUntil} days · ${formatDateSG(item.dueDate)}`}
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
                    title="Add reminder to Google Calendar (2 days before due)"
                    className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-teal-50 hover:text-teal-700 hover:border-teal-200"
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
