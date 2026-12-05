import { currentMonthSG, roundCents, todaySG } from './format.js';
import type { BnplFrequency, BnplPlan, CardBill, UserProfile } from './types.js';

export interface ScheduledInstalment {
  date: string; // YYYY-MM-DD
  amount: number;
  instalmentNumber: number;
}

export interface CardMonthDue {
  full: number;
  minimum: number;
}

export interface MonthlyObligations {
  bnpl: number;
  cardFull: number;
  cardMinimum: number;
  totalIfPayFull: number;
}

export interface TimelinePoint {
  month: string; // YYYY-MM
  bnpl: number;
  card: number;
}

export interface SimulateBnplResult {
  method: 'bnpl';
  instalmentAmount: number;
  totalCost: number;
  currentMonthly: number;
  newMonthly: number;
  monthlyDelta: number;
  monthsAffected: number;
  oldDebtFreeDate: string | null;
  newDebtFreeDate: string | null;
  bnplMonthlyCap: number | null;
  overCapBy: number;
}

export interface SimulateCardResult {
  method: 'credit_card';
  addedToNextStatement: number;
  existingUnpaidCards: number;
  newStatementEstimate: number;
  aprPercent: number | null;
  interestIfMinimumOnly: number | null;
  interestNote: string;
}

export type SimulatePurchaseResult = SimulateBnplResult | SimulateCardResult;

export interface CompareOptionInput {
  label: string;
  price: number;
  instalments: number;
  frequency?: BnplFrequency;
  fee?: number | null;
}

export interface CompareOptionResult {
  label: string;
  instalments: number;
  frequency: BnplFrequency;
  fee: number;
  totalCost: number;
  instalmentAmount: number;
  monthlyImpact: number;
  newMonthly?: number;
  overCapBy?: number;
  newDebtFreeDate?: string | null;
}

export interface WaitUntilPlanEndsResult {
  currentMonthly: number;
  newInstalmentAmount: number;
  buyNowMonthly: number;
  soonestEndingPlan: {
    id: string;
    provider: string;
    merchant: string;
    instalmentAmount: number;
    lastPaymentDate: string;
    freeMonth: string;
  } | null;
  waitUntilMonth: string | null;
  monthlyAfterWaiting: number;
  monthlySavingsByWaiting: number;
  overCapNow: number;
  overCapAfterWaiting: number;
}

export interface SafeToSpendResult {
  amount: number | null;
  reason: string | null;
  daysToNextPayday: number | null;
  nextPaydayDate: string | null;
  bnplDueInCycle: number;
  cardsDueInCycle: number;
  remainingAfterBills: number | null;
}

export interface UpcomingDueItem {
  kind: 'bnpl' | 'card';
  id: string;
  title: string;
  subtitle: string;
  dueDate: string; // YYYY-MM-DD
  amount: number;
  daysUntil: number;
}

export interface PaydayClashResult {
  clash: boolean;
  daysShort: number;
  nextPaydayDate: string | null;
}

// --- Pure calendar date helpers (no local timezone drift) ---

export function parseIsoDate(iso: string): { y: number; m: number; d: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) {
    throw new Error(`Invalid ISO date: ${iso}`);
  }
  return {
    y: Number(match[1]),
    m: Number(match[2]),
    d: Number(match[3]),
  };
}

export function formatIsoDate(y: number, m: number, d: number): string {
  const ys = String(y).padStart(4, '0');
  const ms = String(m).padStart(2, '0');
  const ds = String(d).padStart(2, '0');
  return `${ys}-${ms}-${ds}`;
}

export function daysInMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

export function addMonthsClamped(iso: string, monthsToAdd: number): string {
  const { y, m, d } = parseIsoDate(iso);
  const totalMonths = y * 12 + (m - 1) + monthsToAdd;
  const targetY = Math.floor(totalMonths / 12);
  const targetM = (totalMonths % 12) + 1;
  const clampedD = Math.min(d, daysInMonth(targetY, targetM));
  return formatIsoDate(targetY, targetM, clampedD);
}

export function addMonthsToYearMonth(yearMonth: string, monthsToAdd: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim());
  if (!match) {
    throw new Error(`Invalid YYYY-MM: ${yearMonth}`);
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const totalMonths = y * 12 + (m - 1) + monthsToAdd;
  const targetY = Math.floor(totalMonths / 12);
  const targetM = (totalMonths % 12) + 1;
  return `${String(targetY).padStart(4, '0')}-${String(targetM).padStart(2, '0')}`;
}

export function addDays(iso: string, days: number): string {
  const { y, m, d } = parseIsoDate(iso);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return formatIsoDate(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
}

export function diffDays(fromIso: string, toIso: string): number {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  const msA = Date.UTC(a.y, a.m - 1, a.d);
  const msB = Date.UTC(b.y, b.m - 1, b.d);
  return Math.round((msB - msA) / 86_400_000);
}

export function getNextPaydayDate(today: string, paydayDay: number): string {
  const { y, m, d } = parseIsoDate(today);
  const clampedPaydayThisMonth = Math.min(Math.max(1, Math.floor(paydayDay)), daysInMonth(y, m));
  if (d < clampedPaydayThisMonth) {
    return formatIsoDate(y, m, clampedPaydayThisMonth);
  }
  // Payday already happened today or earlier this month -> next month's payday
  const nextMonth = addMonthsToYearMonth(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`, 1);
  const ny = Number(nextMonth.slice(0, 4));
  const nm = Number(nextMonth.slice(5, 7));
  const clampedNext = Math.min(Math.max(1, Math.floor(paydayDay)), daysInMonth(ny, nm));
  return formatIsoDate(ny, nm, clampedNext);
}

// --- Core financial calculation functions ---

export function remainingInstalments(plan: BnplPlan): number {
  if (plan.status !== 'active') return 0;
  return Math.max(0, Math.floor(plan.instalmentsTotal) - Math.floor(plan.instalmentsPaid));
}

export function getRemainingSchedule(plan: BnplPlan): ScheduledInstalment[] {
  const remaining = remainingInstalments(plan);
  if (remaining <= 0) return [];
  const schedule: ScheduledInstalment[] = [];
  const amount = roundCents(plan.instalmentAmount);
  for (let i = 0; i < remaining; i++) {
    const date =
      plan.frequency === 'biweekly'
        ? addDays(plan.nextDueDate, i * 14)
        : addMonthsClamped(plan.nextDueDate, i);
    schedule.push({
      date,
      amount,
      instalmentNumber: plan.instalmentsPaid + i + 1,
    });
  }
  return schedule;
}

export function bnplMonthlyTotal(plans: BnplPlan[], month: string): number {
  let total = 0;
  for (const plan of plans) {
    if (plan.status !== 'active') continue;
    const schedule = getRemainingSchedule(plan);
    for (const item of schedule) {
      if (item.date.startsWith(month)) {
        total += item.amount;
      }
    }
  }
  return roundCents(total);
}

export function remainingCardAmounts(bill: CardBill): CardMonthDue {
  if (bill.status === 'paid_full') {
    return { full: 0, minimum: 0 };
  }
  const paid = Math.max(0, bill.amountPaid || 0);
  const full = Math.max(0, roundCents(bill.statementBalance - paid));
  const rawMin = bill.status === 'paid_minimum' ? 0 : Math.max(0, roundCents(bill.minimumPayment - paid));
  const minimum = Math.min(full, rawMin);
  return { full, minimum };
}

export function cardDueInMonth(bills: CardBill[], month: string): CardMonthDue {
  let full = 0;
  let minimum = 0;
  for (const bill of bills) {
    if (!bill.dueDate.startsWith(month)) continue;
    const rem = remainingCardAmounts(bill);
    full += rem.full;
    minimum += rem.minimum;
  }
  return {
    full: roundCents(full),
    minimum: roundCents(minimum),
  };
}

export function monthlyObligations(
  plans: BnplPlan[],
  bills: CardBill[],
  month: string
): MonthlyObligations {
  const bnpl = bnplMonthlyTotal(plans, month);
  const card = cardDueInMonth(bills, month);
  return {
    bnpl,
    cardFull: card.full,
    cardMinimum: card.minimum,
    totalIfPayFull: roundCents(bnpl + card.full),
  };
}

export function debtFreeDate(plans: BnplPlan[]): string | null {
  let latest: string | null = null;
  for (const plan of plans) {
    if (plan.status !== 'active') continue;
    const schedule = getRemainingSchedule(plan);
    if (schedule.length === 0) continue;
    const lastDate = schedule[schedule.length - 1].date;
    if (!latest || lastDate > latest) {
      latest = lastDate;
    }
  }
  return latest;
}

export function projectTimeline(
  plans: BnplPlan[],
  bills: CardBill[],
  months = 12,
  startMonth: string = currentMonthSG()
): TimelinePoint[] {
  const result: TimelinePoint[] = [];
  for (let i = 0; i < months; i++) {
    const month = addMonthsToYearMonth(startMonth, i);
    result.push({
      month,
      bnpl: bnplMonthlyTotal(plans, month),
      card: cardDueInMonth(bills, month).full,
    });
  }
  return result;
}

export function simulatePurchase(params: {
  plans: BnplPlan[];
  bills: CardBill[];
  price: number;
  instalments?: number;
  frequency?: BnplFrequency;
  firstDueDate?: string;
  method: 'bnpl' | 'credit_card';
  bnplMonthlyCap?: number | null;
  aprPercent?: number | null;
  fee?: number | null;
  referenceMonth?: string;
}): SimulatePurchaseResult {
  const price = roundCents(Math.max(0, params.price));

  if (params.method === 'credit_card') {
    const existingUnpaidCards = roundCents(
      params.bills.reduce((sum, bill) => sum + remainingCardAmounts(bill).full, 0)
    );
    const newStatementEstimate = roundCents(existingUnpaidCards + price);
    const knownApr =
      params.aprPercent !== undefined && params.aprPercent !== null
        ? params.aprPercent
        : params.bills.find((b) => b.aprPercent !== null && b.aprPercent > 0)?.aprPercent ?? null;

    let interestIfMinimumOnly: number | null = null;
    if (knownApr !== null && knownApr > 0) {
      // Transparent 1-month revolving interest estimate assuming 3% minimum payment
      const carriedBalance = price * 0.97;
      interestIfMinimumOnly = roundCents((carriedBalance * (knownApr / 100)) / 12);
    }

    return {
      method: 'credit_card',
      addedToNextStatement: price,
      existingUnpaidCards,
      newStatementEstimate,
      aprPercent: knownApr,
      interestIfMinimumOnly,
      interestNote:
        interestIfMinimumOnly !== null
          ? `Estimate for 1 month at ${knownApr}% APR if paying minimum only`
          : 'Add your card APR on the Credit cards page to estimate interest if carrying a balance',
    };
  }

  const instalments = Math.max(1, Math.floor(params.instalments ?? 3));
  const frequency: BnplFrequency = params.frequency ?? 'monthly';
  const fee = roundCents(Math.max(0, params.fee ?? 0));
  const totalCost = roundCents(price + fee);
  const instalmentAmount = roundCents(totalCost / instalments);
  const firstDueDate = params.firstDueDate || todaySG();
  const targetMonth = params.referenceMonth || firstDueDate.slice(0, 7);

  const syntheticPlan: BnplPlan = {
    id: '__simulated__',
    provider: 'Other',
    merchant: 'Simulated purchase',
    totalAmount: totalCost,
    instalmentAmount,
    instalmentsTotal: instalments,
    instalmentsPaid: 0,
    frequency,
    nextDueDate: firstDueDate,
    status: 'active',
    notes: '',
    createdAt: '',
    updatedAt: '',
  };

  const currentMonthly = bnplMonthlyTotal(params.plans, targetMonth);
  const combinedPlans = [...params.plans, syntheticPlan];
  const newMonthly = bnplMonthlyTotal(combinedPlans, targetMonth);

  const syntheticSchedule = getRemainingSchedule(syntheticPlan);
  const affectedMonthsSet = new Set(syntheticSchedule.map((item) => item.date.slice(0, 7)));

  const oldDebtFreeDate = debtFreeDate(params.plans);
  const newDebtFreeDate = debtFreeDate(combinedPlans);
  const cap = params.bnplMonthlyCap ?? null;
  const overCapBy = cap !== null && newMonthly > cap ? roundCents(newMonthly - cap) : 0;

  return {
    method: 'bnpl',
    instalmentAmount,
    totalCost,
    currentMonthly,
    newMonthly,
    monthlyDelta: roundCents(newMonthly - currentMonthly),
    monthsAffected: affectedMonthsSet.size,
    oldDebtFreeDate,
    newDebtFreeDate,
    bnplMonthlyCap: cap,
    overCapBy,
  };
}

export function compareOptions(
  options: CompareOptionInput[],
  context?: {
    plans: BnplPlan[];
    bnplMonthlyCap?: number | null;
    firstDueDate?: string;
    referenceMonth?: string;
  }
): CompareOptionResult[] {
  return options.map((opt) => {
    const instalments = Math.max(1, Math.floor(opt.instalments));
    const frequency: BnplFrequency = opt.frequency ?? 'monthly';
    const fee = roundCents(Math.max(0, opt.fee ?? 0));
    const totalCost = roundCents(Math.max(0, opt.price) + fee);
    const instalmentAmount = roundCents(totalCost / instalments);
    const monthlyImpact = frequency === 'biweekly' ? roundCents(instalmentAmount * 2) : instalmentAmount;

    const base: CompareOptionResult = {
      label: opt.label,
      instalments,
      frequency,
      fee,
      totalCost,
      instalmentAmount,
      monthlyImpact,
    };

    if (context) {
      const sim = simulatePurchase({
        plans: context.plans,
        bills: [],
        price: opt.price,
        instalments,
        frequency,
        fee,
        firstDueDate: context.firstDueDate,
        referenceMonth: context.referenceMonth,
        bnplMonthlyCap: context.bnplMonthlyCap,
        method: 'bnpl',
      }) as SimulateBnplResult;
      base.newMonthly = sim.newMonthly;
      base.overCapBy = sim.overCapBy;
      base.newDebtFreeDate = sim.newDebtFreeDate;
    }

    return base;
  });
}

export function waitUntilPlanEnds(
  plans: BnplPlan[],
  price: number,
  instalments: number,
  referenceMonth: string = currentMonthSG(),
  bnplMonthlyCap: number | null = null
): WaitUntilPlanEndsResult {
  const safeInstalments = Math.max(1, Math.floor(instalments));
  const newInstalmentAmount = roundCents(Math.max(0, price) / safeInstalments);
  const currentMonthly = bnplMonthlyTotal(plans, referenceMonth);
  const buyNowMonthly = roundCents(currentMonthly + newInstalmentAmount);

  let soonest: WaitUntilPlanEndsResult['soonestEndingPlan'] = null;

  for (const plan of plans) {
    if (plan.status !== 'active') continue;
    const schedule = getRemainingSchedule(plan);
    if (schedule.length === 0) continue;
    const lastPaymentDate = schedule[schedule.length - 1].date;
    const freeMonth = addMonthsToYearMonth(lastPaymentDate.slice(0, 7), 1);

    if (!soonest || lastPaymentDate < soonest.lastPaymentDate) {
      soonest = {
        id: plan.id,
        provider: plan.provider,
        merchant: plan.merchant,
        instalmentAmount: roundCents(plan.instalmentAmount),
        lastPaymentDate,
        freeMonth,
      };
    }
  }

  const waitUntilMonth = soonest ? soonest.freeMonth : null;
  const monthlyAfterWaiting = waitUntilMonth
    ? roundCents(bnplMonthlyTotal(plans, waitUntilMonth) + newInstalmentAmount)
    : buyNowMonthly;
  const monthlySavingsByWaiting = roundCents(buyNowMonthly - monthlyAfterWaiting);

  const overCapNow =
    bnplMonthlyCap !== null && buyNowMonthly > bnplMonthlyCap
      ? roundCents(buyNowMonthly - bnplMonthlyCap)
      : 0;
  const overCapAfterWaiting =
    bnplMonthlyCap !== null && monthlyAfterWaiting > bnplMonthlyCap
      ? roundCents(monthlyAfterWaiting - bnplMonthlyCap)
      : 0;

  return {
    currentMonthly,
    newInstalmentAmount,
    buyNowMonthly,
    soonestEndingPlan: soonest,
    waitUntilMonth,
    monthlyAfterWaiting,
    monthlySavingsByWaiting,
    overCapNow,
    overCapAfterWaiting,
  };
}

export function safeToSpendToday(
  profile: UserProfile,
  plans: BnplPlan[],
  bills: CardBill[],
  today: string = todaySG()
): SafeToSpendResult {
  if (
    profile.monthlyIncome === null ||
    profile.monthlyIncome <= 0 ||
    profile.paydayDay === null ||
    profile.paydayDay < 1 ||
    profile.paydayDay > 31
  ) {
    return {
      amount: null,
      reason: 'Set your monthly income and payday in Settings to calculate Safe to spend today.',
      daysToNextPayday: null,
      nextPaydayDate: null,
      bnplDueInCycle: 0,
      cardsDueInCycle: 0,
      remainingAfterBills: null,
    };
  }

  const nextPaydayDate = getNextPaydayDate(today, profile.paydayDay);
  const daysToNextPayday = Math.max(1, diffDays(today, nextPaydayDate));

  let bnplDueInCycle = 0;
  for (const plan of plans) {
    if (plan.status !== 'active') continue;
    for (const item of getRemainingSchedule(plan)) {
      if (item.date >= today && item.date < nextPaydayDate) {
        bnplDueInCycle += item.amount;
      }
    }
  }
  bnplDueInCycle = roundCents(bnplDueInCycle);

  let cardsDueInCycle = 0;
  for (const bill of bills) {
    if (bill.status === 'paid_full') continue;
    if (bill.dueDate >= today && bill.dueDate < nextPaydayDate) {
      cardsDueInCycle += remainingCardAmounts(bill).full;
    }
  }
  cardsDueInCycle = roundCents(cardsDueInCycle);

  const remainingAfterBills = roundCents(profile.monthlyIncome - bnplDueInCycle - cardsDueInCycle);
  const amount = Math.max(0, roundCents(remainingAfterBills / daysToNextPayday));

  return {
    amount,
    reason: null,
    daysToNextPayday,
    nextPaydayDate,
    bnplDueInCycle,
    cardsDueInCycle,
    remainingAfterBills: Math.max(0, remainingAfterBills),
  };
}

export function dueWithinDays(
  plans: BnplPlan[],
  bills: CardBill[],
  days: number,
  today: string = todaySG()
): UpcomingDueItem[] {
  const endDate = addDays(today, Math.max(0, days));
  const items: UpcomingDueItem[] = [];

  for (const plan of plans) {
    if (plan.status !== 'active') continue;
    for (const inst of getRemainingSchedule(plan)) {
      if (inst.date >= today && inst.date <= endDate) {
        items.push({
          kind: 'bnpl',
          id: plan.id,
          title: plan.merchant,
          subtitle: `${plan.provider} · Instalment ${inst.instalmentNumber}/${plan.instalmentsTotal}`,
          dueDate: inst.date,
          amount: inst.amount,
          daysUntil: diffDays(today, inst.date),
        });
      }
    }
  }

  for (const bill of bills) {
    const rem = remainingCardAmounts(bill);
    if (rem.full <= 0) continue;
    if (bill.dueDate >= today && bill.dueDate <= endDate) {
      items.push({
        kind: 'card',
        id: bill.id,
        title: `${bill.cardName} (•••• ${bill.last4})`,
        subtitle: `${bill.issuer} · Credit card bill`,
        dueDate: bill.dueDate,
        amount: rem.full,
        daysUntil: diffDays(today, bill.dueDate),
      });
    }
  }

  return items.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || b.amount - a.amount);
}

export function firstChargeBeforePayday(
  firstDueDate: string,
  paydayDay: number | null,
  today: string = todaySG()
): PaydayClashResult {
  if (paydayDay === null || paydayDay < 1 || paydayDay > 31) {
    return { clash: false, daysShort: 0, nextPaydayDate: null };
  }

  const nextPaydayDate = getNextPaydayDate(today, paydayDay);
  if (firstDueDate < nextPaydayDate) {
    return {
      clash: true,
      daysShort: diffDays(firstDueDate, nextPaydayDate),
      nextPaydayDate,
    };
  }

  return {
    clash: false,
    daysShort: 0,
    nextPaydayDate,
  };
}

export function findExistingPlansAtMerchant(plans: BnplPlan[], merchantQuery: string): BnplPlan[] {
  const q = merchantQuery.trim().toLowerCase();
  if (!q) return [];
  return plans.filter(
    (p) =>
      p.status === 'active' &&
      (p.merchant.toLowerCase().includes(q) || p.provider.toLowerCase().includes(q))
  );
}
