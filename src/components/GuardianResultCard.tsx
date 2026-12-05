import {
  AlertTriangle,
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
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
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
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-900 uppercase tracking-wider">
            <CreditCard className="h-4 w-4 text-indigo-600" />
            Credit card simulation · calc.ts
          </div>
          <div className="text-sm font-semibold text-slate-900 tabular-nums">
            Unpaid cards: {formatSGD(existing)} → {formatSGD(nextEst)}{' '}
            <span className="text-indigo-700">(+{formatSGD(added)})</span>
          </div>
          {interest !== null ? (
            <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 inline-block">
              Est. 1-month interest if paying minimum only ({apr}% APR):{' '}
              <strong>{formatSGD(interest)}</strong> (estimate)
            </div>
          ) : (
            <div className="text-xs text-slate-600">
              Pay in full to avoid interest (APR not set on your card).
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
      <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-900 uppercase tracking-wider">
            <Layers className="h-4 w-4 text-teal-600" />
            BNPL simulation · calc.ts
          </div>
          {cap !== null && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                overCapBy > 0
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {overCapBy > 0
                ? `Over ${formatSGD(cap)} cap by ${formatSGD(overCapBy)}`
                : `Within ${formatSGD(cap)} cap`}
            </span>
          )}
        </div>
        <div className="text-sm font-bold text-slate-900 tabular-nums">
          Monthly BNPL: {formatSGD(curr)} → {formatSGD(next)}{' '}
          <span className="font-semibold text-teal-700">
            (+{formatSGD(instAmt)}/mo for {monthsAffected}{' '}
            {monthsAffected === 1 ? 'month' : 'months'})
          </span>
        </div>
        <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>
            Debt-free:{' '}
            <strong>{oldDf ? formatDateSG(oldDf) : 'Now'}</strong> →{' '}
            <strong>{newDf ? formatDateSG(newDf) : 'Now'}</strong>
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
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 uppercase tracking-wider">
          <Scale className="h-4 w-4 text-teal-600" />
          Option comparison · calc.ts
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {opts.map((o, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-slate-200 bg-white p-3 space-y-1"
            >
              <div className="font-semibold text-sm text-slate-900">{o.label}</div>
              <div className="text-sm font-bold text-teal-700 tabular-nums">
                {formatSGD(o.instalmentAmount)}/mo × {o.instalments}
              </div>
              {typeof o.newMonthly === 'number' && (
                <div className="text-xs text-slate-600 tabular-nums">
                  New monthly total: <strong>{formatSGD(o.newMonthly)}</strong>
                </div>
              )}
              {o.newDebtFreeDate && (
                <div className="text-xs text-slate-500">
                  Debt-free: {formatDateSG(o.newDebtFreeDate)}
                </div>
              )}
              <div className="text-[11px] text-slate-400">
                Fee shown: {formatSGD(o.fee)}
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
      <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-teal-900 uppercase tracking-wider">
          <Clock className="h-4 w-4 text-teal-600" />
          Wait until a plan ends · calc.ts
        </div>
        {plan && waitMonth ? (
          <>
            <div className="text-sm font-semibold text-slate-900 tabular-nums">
              Buy now: {formatSGD(buyNow)}/mo · Wait until {formatMonthSG(waitMonth)}:{' '}
              <span className="text-teal-700">{formatSGD(afterWait)}/mo</span>
            </div>
            <div className="text-xs text-slate-600">
              {plan.merchant} ({plan.provider}, {formatSGD(plan.instalmentAmount)}/mo) finishes on{' '}
              <strong>{formatDateSG(plan.lastPaymentDate)}</strong> — waiting lowers monthly peak by{' '}
              <strong>{formatSGD(savings)}/mo</strong>.
            </div>
          </>
        ) : (
          <div className="text-xs text-slate-600">
            You have no active BNPL plans ending soon. Monthly total if buying now:{' '}
            <strong>{formatSGD(buyNow)}</strong>.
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
        className={`rounded-xl border p-4 space-y-1.5 ${
          clash ? 'border-amber-200 bg-amber-50/70' : 'border-emerald-200 bg-emerald-50/60'
        }`}
      >
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-800">
          {clash ? (
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          )}
          Payday check · calc.ts
        </div>
        {!nextPayday ? (
          <div className="text-xs text-slate-600">
            Payday isn’t set yet — add your payday in Settings to check payday clashes.
          </div>
        ) : clash ? (
          <div className="text-sm font-semibold text-amber-900">
            1st charge ({formatDateSG(firstDue)}) lands{' '}
            <strong>
              {daysShort} {daysShort === 1 ? 'day' : 'days'} before
            </strong>{' '}
            next payday ({formatDateSG(nextPayday)}).
          </div>
        ) : (
          <div className="text-sm font-semibold text-emerald-900">
            1st charge ({formatDateSG(firstDue)}) is on or after payday ({formatDateSG(nextPayday)}).
          </div>
        )}
      </div>
    );
  }

  if (tool === 'getFinancialSnapshot') {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 uppercase tracking-wider">
          <Calendar className="h-4 w-4 text-teal-600" />
          Saved snapshot · calc.ts
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <div className="text-slate-500">BNPL / mo</div>
            <div className="font-bold text-slate-900 tabular-nums">
              {formatSGD(Number(result.monthlyBnpl ?? 0))}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Cards due</div>
            <div className="font-bold text-slate-900 tabular-nums">
              {formatSGD(Number(result.cardFullDueThisMonth ?? 0))}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Owed this mo</div>
            <div className="font-bold text-slate-900 tabular-nums">
              {formatSGD(Number(result.totalOwedThisMonth ?? 0))}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Debt-free</div>
            <div className="font-bold text-slate-900">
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
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 uppercase tracking-wider">
          <Search className="h-4 w-4 text-teal-600" />
          Existing plans matching “{query}”
        </div>
        {count === 0 ? (
          <div className="text-xs text-slate-600">No active BNPL plans found at {query}.</div>
        ) : (
          <div className="space-y-1 text-xs text-slate-700">
            {plans.map((p, idx) => (
              <div key={idx}>
                <strong>{p.merchant}</strong> ({p.provider}) — {formatSGD(p.remainingBalance)}{' '}
                remaining
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return null;
}
