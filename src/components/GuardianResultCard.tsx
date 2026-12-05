import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Layers,
  Scale,
  Search,
} from 'lucide-react';
import { formatDateSG, formatMonthSG, formatSGD } from '../../shared/format';
import type { GuardianToolExecution } from '../../shared/types';

export default function GuardianResultCard({ item }: { item: GuardianToolExecution }) {
  const { tool, result } = item;

  if (typeof result.error === 'string') {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
        {result.error}
      </div>
    );
  }

  if (tool === 'simulatePurchase') {
    if (result.method === 'credit_card') {
      const added = Number(result.addedToNextStatement ?? 0);
      const nextEst = Number(result.newStatementEstimate ?? 0);
      const existing = Number(result.existingUnpaidCards ?? 0);
      const interest =
        typeof result.interestIfMinimumOnly === 'number' ? result.interestIfMinimumOnly : null;
      const apr = typeof result.aprPercent === 'number' ? result.aprPercent : null;

      return (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <CreditCard className="h-3.5 w-3.5 text-indigo-600" />
              Credit card impact
            </span>
            <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 tabular-nums">
              +{formatSGD(added)}
            </span>
          </div>

          <div className="flex items-baseline gap-2.5 text-lg font-semibold text-slate-900 tabular-nums">
            <span className="text-slate-400 font-medium text-base">{formatSGD(existing)}</span>
            <ArrowRight className="h-4 w-4 text-slate-400 shrink-0 self-center" />
            <span>{formatSGD(nextEst)}</span>
            <span className="text-xs font-normal text-slate-500">est. balance</span>
          </div>

          {interest !== null ? (
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-3 py-1.5">
              Est. 1-month interest if paying minimum ({apr}% APR):{' '}
              <strong className="tabular-nums">{formatSGD(interest)}</strong>
            </div>
          ) : (
            <div className="text-xs text-slate-500">
              Pay in full to avoid interest · Add APR on Cards for interest estimates
            </div>
          )}
        </div>
      );
    }

    const curr = Number(result.currentMonthly ?? 0);
    const next = Number(result.newMonthly ?? 0);
    const instAmt = Number(result.instalmentAmount ?? 0);
    const monthsAffected = Number(result.monthsAffected ?? 0);
    const oldDf = typeof result.oldDebtFreeDate === 'string' ? result.oldDebtFreeDate : null;
    const newDf = typeof result.newDebtFreeDate === 'string' ? result.newDebtFreeDate : null;
    const overCapBy = Number(result.overCapBy ?? 0);
    const cap = typeof result.bnplMonthlyCap === 'number' ? result.bnplMonthlyCap : null;

    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            <Layers className="h-3.5 w-3.5 text-teal-700" />
            BNPL projection
          </span>
          {cap !== null && (
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                overCapBy > 0
                  ? 'bg-rose-50 text-rose-700 border border-rose-200/70'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
              }`}
            >
              {overCapBy > 0
                ? `Over cap by ${formatSGD(overCapBy)}`
                : `Under ${formatSGD(cap)} cap`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 tabular-nums">
          <span className="text-base font-medium text-slate-400">{formatSGD(curr)}</span>
          <ArrowRight className="h-4 w-4 text-slate-400 shrink-0 self-center" />
          <span className="text-xl font-bold tracking-tight text-slate-900">{formatSGD(next)}</span>
          <span className="text-xs font-medium text-teal-700">
            +{formatSGD(instAmt)}/mo for {monthsAffected}{' '}
            {monthsAffected === 1 ? 'month' : 'months'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-slate-100 text-xs text-slate-500">
          <span>
            Debt-free:{' '}
            <strong className="text-slate-700">{oldDf ? formatDateSG(oldDf) : 'Now'}</strong>
            {' → '}
            <strong className="text-slate-900">{newDf ? formatDateSG(newDf) : 'Now'}</strong>
          </span>
        </div>
      </div>
    );
  }

  if (tool === 'compareOptions' && Array.isArray(result.options)) {
    const opts = result.options as Array<{
      label: string;
      instalments: number;
      fee: number;
      instalmentAmount: number;
      newMonthly?: number;
      overCapBy?: number;
      newDebtFreeDate?: string | null;
    }>;

    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <Scale className="h-3.5 w-3.5 text-teal-700" />
          Option comparison
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {opts.map((o, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-xs text-slate-800">{o.label}</span>
                {o.fee > 0 ? (
                  <span className="text-[11px] text-amber-700 font-medium">
                    Fee {formatSGD(o.fee)}
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-400">No fee shown</span>
                )}
              </div>
              <div className="text-base font-bold text-slate-900 tabular-nums">
                {formatSGD(o.instalmentAmount)}
                <span className="text-xs font-normal text-slate-500"> / mo × {o.instalments}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1 pt-1 text-[11px] text-slate-500 tabular-nums">
                {typeof o.newMonthly === 'number' && (
                  <span>
                    Total <strong className="text-slate-700">{formatSGD(o.newMonthly)}/mo</strong>
                  </span>
                )}
                {o.newDebtFreeDate && <span>Ends {formatDateSG(o.newDebtFreeDate)}</span>}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (tool === 'waitUntilPlanEnds') {
    const buyNow = Number(result.buyNowMonthly ?? 0);
    const afterWait = Number(result.monthlyAfterWaiting ?? 0);
    const savings = Number(result.monthlySavingsByWaiting ?? 0);
    const waitMonth = typeof result.waitUntilMonth === 'string' ? result.waitUntilMonth : null;
    const plan = result.soonestEndingPlan as {
      provider?: string;
      merchant?: string;
      instalmentAmount?: number;
      lastPaymentDate?: string;
    } | null;

    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <Clock className="h-3.5 w-3.5 text-teal-700" />
          Timing comparison
        </div>
        {plan && waitMonth ? (
          <>
            <div className="grid grid-cols-2 gap-3 tabular-nums">
              <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5">
                <div className="text-[11px] text-slate-500">Buy now</div>
                <div className="text-base font-bold text-slate-900">{formatSGD(buyNow)}/mo</div>
              </div>
              <div className="rounded-lg bg-teal-50/70 border border-teal-200/80 p-2.5">
                <div className="text-[11px] text-teal-800">Wait till {formatMonthSG(waitMonth)}</div>
                <div className="text-base font-bold text-teal-800">{formatSGD(afterWait)}/mo</div>
              </div>
            </div>
            <div className="text-xs text-slate-500">
              {plan.merchant} ({formatSGD(plan.instalmentAmount)}/mo) ends{' '}
              <strong className="text-slate-700">{formatDateSG(plan.lastPaymentDate)}</strong> ·
              Peak drops by <strong className="text-slate-900">{formatSGD(savings)}/mo</strong>
            </div>
          </>
        ) : (
          <div className="text-xs text-slate-600">
            No active BNPL plans ending soon · Buy now: <strong>{formatSGD(buyNow)}/mo</strong>
          </div>
        )}
      </div>
    );
  }

  if (tool === 'checkPaydayClash') {
    const clash = Boolean(result.clash);
    const daysShort = Number(result.daysShort ?? 0);
    const nextPayday = typeof result.nextPaydayDate === 'string' ? result.nextPaydayDate : null;
    const firstDue = typeof result.firstDueDate === 'string' ? result.firstDueDate : null;

    return (
      <div
        className={`rounded-xl border p-3.5 flex items-start gap-2.5 ${
          clash
            ? 'border-amber-200 bg-amber-50/60 text-amber-950'
            : 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
        }`}
      >
        {clash ? (
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
        ) : (
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
        )}
        <div className="text-xs leading-relaxed">
          {!nextPayday ? (
            <span>Set your payday in Settings to check payday timing.</span>
          ) : clash ? (
            <span>
              First charge (<strong>{formatDateSG(firstDue)}</strong>) lands{' '}
              <strong>
                {daysShort} {daysShort === 1 ? 'day' : 'days'} before
              </strong>{' '}
              payday ({formatDateSG(nextPayday)}).
            </span>
          ) : (
            <span>
              First charge (<strong>{formatDateSG(firstDue)}</strong>) falls on or after payday (
              {formatDateSG(nextPayday)}).
            </span>
          )}
        </div>
      </div>
    );
  }

  if (tool === 'getFinancialSnapshot') {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <Calendar className="h-3.5 w-3.5 text-teal-700" />
          Current snapshot
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <div className="text-slate-500">BNPL / mo</div>
            <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
              {formatSGD(Number(result.monthlyBnpl ?? 0))}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Cards due</div>
            <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
              {formatSGD(Number(result.cardFullDueThisMonth ?? 0))}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Owed this mo</div>
            <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
              {formatSGD(Number(result.totalOwedThisMonth ?? 0))}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Debt-free</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {typeof result.debtFreeDate === 'string'
                ? formatDateSG(result.debtFreeDate)
                : 'Debt-free'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (tool === 'findExistingPlansAtMerchant') {
    const count = Number(result.count ?? 0);
    const query = String(result.query ?? '');
    const plans = Array.isArray(result.plans)
      ? (result.plans as Array<{ merchant: string; provider: string; remainingBalance: number }>)
      : [];

    return (
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-1.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <Search className="h-3.5 w-3.5 text-teal-700" />
          Plans at “{query}”
        </div>
        {count === 0 ? (
          <div className="text-xs text-slate-500">No active plans found.</div>
        ) : (
          <div className="space-y-1 text-xs text-slate-700">
            {plans.map((p, idx) => (
              <div key={idx} className="flex items-center justify-between">
                <span>
                  <strong>{p.merchant}</strong> · {p.provider}
                </span>
                <span className="font-semibold tabular-nums">
                  {formatSGD(p.remainingBalance)} left
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return null;
}
