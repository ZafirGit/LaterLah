import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonthsClamped,
  bnplMonthlyTotal,
  cardDueInMonth,
  compareOptions,
  debtFreeDate,
  dueWithinDays,
  findExistingPlansAtMerchant,
  firstChargeBeforePayday,
  monthlyObligations,
  projectTimeline,
  remainingInstalments,
  safeToSpendToday,
  simulatePurchase,
  waitUntilPlanEnds,
} from './calc.js';
import { formatDateSG, formatSGD } from './format.js';
import { executeGuardianTool } from './guardianTools.js';
import type { BnplPlan, CardBill, FinancialSnapshot, UserProfile } from './types.js';

function makePlan(overrides: Partial<BnplPlan> = {}): BnplPlan {
  return {
    id: 'plan-1',
    provider: 'Atome',
    merchant: 'Uniqlo',
    totalAmount: 120,
    instalmentAmount: 40,
    instalmentsTotal: 3,
    instalmentsPaid: 1,
    frequency: 'monthly',
    nextDueDate: '2026-12-10',
    status: 'active',
    notes: '',
    createdAt: '2026-11-10T00:00:00Z',
    updatedAt: '2026-11-10T00:00:00Z',
    ...overrides,
  };
}

function makeBill(overrides: Partial<CardBill> = {}): CardBill {
  return {
    id: 'bill-1',
    cardName: 'Everyday Card',
    issuer: 'SingaBank',
    last4: '4417',
    statementMonth: '2026-11',
    statementBalance: 684.2,
    minimumPayment: 50,
    dueDate: '2026-12-17',
    creditLimit: 5000,
    aprPercent: null,
    amountPaid: 0,
    status: 'unpaid',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

describe('formatting helpers', () => {
  it('formats SGD currency and SG dates', () => {
    expect(formatSGD(1234.5)).toBe('$1,234.50');
    expect(formatSGD(0)).toBe('$0.00');
    expect(formatDateSG('2026-12-18')).toBe('18 Dec 2026');
  });
});

describe('remainingInstalments & status filtering', () => {
  it('calculates remaining instalments and ignores completed/cancelled plans', () => {
    expect(remainingInstalments(makePlan({ instalmentsTotal: 3, instalmentsPaid: 1 }))).toBe(2);
    expect(remainingInstalments(makePlan({ status: 'completed' }))).toBe(0);
    expect(remainingInstalments(makePlan({ status: 'cancelled' }))).toBe(0);
  });

  it('handles zero plans gracefully', () => {
    expect(bnplMonthlyTotal([], '2026-12')).toBe(0);
    expect(debtFreeDate([])).toBeNull();
    expect(projectTimeline([], [], 3, '2026-12')).toEqual([
      { month: '2026-12', bnpl: 0, card: 0 },
      { month: '2027-01', bnpl: 0, card: 0 },
      { month: '2027-02', bnpl: 0, card: 0 },
    ]);
  });
});

describe('edge cases: finishing this month, biweekly, month-end, rounding', () => {
  it('drops plan finishing this month from next month', () => {
    const plan = makePlan({
      instalmentsTotal: 3,
      instalmentsPaid: 2,
      instalmentAmount: 40,
      nextDueDate: '2026-12-15',
    });
    expect(bnplMonthlyTotal([plan], '2026-12')).toBe(40);
    expect(bnplMonthlyTotal([plan], '2027-01')).toBe(0);
    expect(debtFreeDate([plan])).toBe('2026-12-15');
  });

  it('handles biweekly plans with multiple charges in the same month', () => {
    const biweekly = makePlan({
      id: 'bw-1',
      instalmentAmount: 25.33,
      instalmentsTotal: 4,
      instalmentsPaid: 0,
      frequency: 'biweekly',
      nextDueDate: '2026-12-01',
    });
    // Dec 1, Dec 15, Dec 29 (3 charges in Dec!), Jan 12 (1 charge in Jan)
    expect(bnplMonthlyTotal([biweekly], '2026-12')).toBe(75.99);
    expect(bnplMonthlyTotal([biweekly], '2027-01')).toBe(25.33);
    expect(debtFreeDate([biweekly])).toBe('2027-01-12');
  });

  it('clamps month-end due dates cleanly across Feb and preserves day 31 in Mar', () => {
    expect(addMonthsClamped('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonthsClamped('2027-01-31', 2)).toBe('2027-03-31');
    const monthEndPlan = makePlan({
      instalmentAmount: 33.33,
      instalmentsTotal: 3,
      instalmentsPaid: 0,
      nextDueDate: '2027-01-31',
    });
    expect(bnplMonthlyTotal([monthEndPlan], '2027-01')).toBe(33.33);
    expect(bnplMonthlyTotal([monthEndPlan], '2027-02')).toBe(33.33);
    expect(bnplMonthlyTotal([monthEndPlan], '2027-03')).toBe(33.33);
    expect(debtFreeDate([monthEndPlan])).toBe('2027-03-31');
  });

  it('ignores cancelled and completed plans in totals and debt-free date', () => {
    const plans: BnplPlan[] = [
      makePlan({ id: 'a', instalmentAmount: 40, status: 'active' }),
      makePlan({ id: 'b', instalmentAmount: 99, status: 'cancelled', nextDueDate: '2027-06-01' }),
      makePlan({ id: 'c', instalmentAmount: 88, status: 'completed', nextDueDate: '2027-08-01' }),
    ];
    expect(bnplMonthlyTotal(plans, '2026-12')).toBe(40);
    expect(debtFreeDate(plans)).toBe('2027-01-10');
  });

  it('rounds floating-point cents accurately', () => {
    const sim = simulatePurchase({
      plans: [],
      bills: [],
      price: 100,
      instalments: 3,
      method: 'bnpl',
      firstDueDate: '2026-12-06',
    });
    expect(sim.method).toBe('bnpl');
    if (sim.method === 'bnpl') {
      expect(sim.instalmentAmount).toBe(33.33);
    }
  });
});

describe('demo data exact verification (Section 10)', () => {
  const today = '2026-12-05';
  const demoProfile: UserProfile = {
    monthlyIncome: 3200,
    paydayDay: 25,
    bnplMonthlyCap: 150,
    createdAt: '2026-12-01T00:00:00Z',
  };

  const demoPlans: BnplPlan[] = [
    makePlan({
      id: 'demo-atome',
      provider: 'Atome',
      merchant: 'Uniqlo',
      totalAmount: 120,
      instalmentAmount: 40,
      instalmentsTotal: 3,
      instalmentsPaid: 1,
      nextDueDate: addDays(today, 3), // 2026-12-08 (2 remaining: Dec 2026, Jan 2027)
    }),
    makePlan({
      id: 'demo-grab',
      provider: 'Grab PayLater',
      merchant: 'Courts',
      totalAmount: 540,
      instalmentAmount: 45,
      instalmentsTotal: 12,
      instalmentsPaid: 9,
      nextDueDate: addDays(today, 6), // 2026-12-11 (3 remaining: Dec, Jan, Feb 2027)
    }),
    makePlan({
      id: 'demo-spay',
      provider: 'SPayLater',
      merchant: 'Shopee',
      totalAmount: 90,
      instalmentAmount: 30,
      instalmentsTotal: 3,
      instalmentsPaid: 0,
      nextDueDate: addDays(today, 10), // 2026-12-15 (3 remaining: Dec, Jan, Feb 2027)
    }),
  ];

  const demoBills: CardBill[] = [
    makeBill({
      id: 'demo-card',
      cardName: 'Everyday Card',
      issuer: 'Merlion Bank',
      last4: '4417',
      statementMonth: '2026-11',
      statementBalance: 684.2,
      minimumPayment: 50,
      dueDate: addDays(today, 12), // 2026-12-17
      aprPercent: null,
    }),
  ];

  it('matches exact monthly totals, obligations, and 12-month timeline', () => {
    expect(bnplMonthlyTotal(demoPlans, '2026-12')).toBe(115);
    expect(bnplMonthlyTotal(demoPlans, '2027-01')).toBe(115);
    expect(bnplMonthlyTotal(demoPlans, '2027-02')).toBe(75); // Uniqlo ends in Jan
    expect(bnplMonthlyTotal(demoPlans, '2027-03')).toBe(0);

    expect(cardDueInMonth(demoBills, '2026-12')).toEqual({ full: 684.2, minimum: 50 });
    expect(cardDueInMonth(demoBills, '2027-01')).toEqual({ full: 0, minimum: 0 });

    expect(monthlyObligations(demoPlans, demoBills, '2026-12')).toEqual({
      bnpl: 115,
      cardFull: 684.2,
      cardMinimum: 50,
      totalIfPayFull: 799.2,
    });

    expect(debtFreeDate(demoPlans)).toBe('2027-02-15');

    const timeline = projectTimeline(demoPlans, demoBills, 4, '2026-12');
    expect(timeline).toEqual([
      { month: '2026-12', bnpl: 115, card: 684.2 },
      { month: '2027-01', bnpl: 115, card: 0 },
      { month: '2027-02', bnpl: 75, card: 0 },
      { month: '2027-03', bnpl: 0, card: 0 },
    ]);
  });

  it('simulates $99.90 earbuds on Pay in 3 vs Pay in 6 vs Credit Card accurately', () => {
    const payIn3 = simulatePurchase({
      plans: demoPlans,
      bills: demoBills,
      price: 99.9,
      instalments: 3,
      frequency: 'monthly',
      firstDueDate: '2026-12-05',
      method: 'bnpl',
      bnplMonthlyCap: demoProfile.bnplMonthlyCap,
    });

    expect(payIn3).toMatchObject({
      method: 'bnpl',
      instalmentAmount: 33.3,
      currentMonthly: 115,
      newMonthly: 148.3,
      monthlyDelta: 33.3,
      monthsAffected: 3,
      oldDebtFreeDate: '2027-02-15',
      newDebtFreeDate: '2027-02-15',
      overCapBy: 0,
    });

    const payIn6 = simulatePurchase({
      plans: demoPlans,
      bills: demoBills,
      price: 99.9,
      instalments: 6,
      frequency: 'monthly',
      firstDueDate: '2026-12-05',
      method: 'bnpl',
      bnplMonthlyCap: demoProfile.bnplMonthlyCap,
    });

    expect(payIn6).toMatchObject({
      method: 'bnpl',
      instalmentAmount: 16.65,
      currentMonthly: 115,
      newMonthly: 131.65,
      monthsAffected: 6,
      oldDebtFreeDate: '2027-02-15',
      newDebtFreeDate: '2027-05-05',
      overCapBy: 0,
    });

    const comparison = compareOptions(
      [
        { label: 'Pay in 3', price: 99.9, instalments: 3 },
        { label: 'Pay in 6', price: 99.9, instalments: 6 },
      ],
      {
        plans: demoPlans,
        bnplMonthlyCap: demoProfile.bnplMonthlyCap,
        firstDueDate: '2026-12-05',
      }
    );
    expect(comparison[0].instalmentAmount).toBe(33.3);
    expect(comparison[0].fee).toBe(0);
    expect(comparison[1].instalmentAmount).toBe(16.65);
    expect(comparison[1].newDebtFreeDate).toBe('2027-05-05');

    const cardSim = simulatePurchase({
      plans: demoPlans,
      bills: demoBills,
      price: 99.9,
      method: 'credit_card',
    });
    expect(cardSim).toMatchObject({
      method: 'credit_card',
      addedToNextStatement: 99.9,
      existingUnpaidCards: 684.2,
      newStatementEstimate: 784.1,
      interestIfMinimumOnly: null,
    });

    const cardSimWithApr = simulatePurchase({
      plans: demoPlans,
      bills: demoBills,
      price: 99.9,
      method: 'credit_card',
      aprPercent: 27.9,
    });
    if (cardSimWithApr.method === 'credit_card') {
      expect(cardSimWithApr.interestIfMinimumOnly).toBe(2.25);
    }
  });

  it('computes waitUntilPlanEnds, safeToSpendToday, dueWithinDays, and payday clash', () => {
    const wait = waitUntilPlanEnds(demoPlans, 99.9, 3, '2026-12', 150);
    // Uniqlo finishes 2027-01-08 -> freeMonth 2027-02, where existing BNPL is $75 ($45 + $30)
    expect(wait.soonestEndingPlan?.merchant).toBe('Uniqlo');
    expect(wait.waitUntilMonth).toBe('2027-02');
    expect(wait.buyNowMonthly).toBe(148.3);
    expect(wait.monthlyAfterWaiting).toBe(108.3);
    expect(wait.monthlySavingsByWaiting).toBe(40);

    // Safe to spend today: income 3200 - (115 BNPL + 684.20 card due before Dec 25) = 2400.80 / 20 days = 120.04
    const safe = safeToSpendToday(demoProfile, demoPlans, demoBills, today);
    expect(safe.daysToNextPayday).toBe(20);
    expect(safe.nextPaydayDate).toBe('2026-12-25');
    expect(safe.bnplDueInCycle).toBe(115);
    expect(safe.cardsDueInCycle).toBe(684.2);
    expect(safe.amount).toBe(120.04);

    // Missing income/payday returns null with reason
    const missingSafe = safeToSpendToday(
      { monthlyIncome: null, paydayDay: null, bnplMonthlyCap: 150, createdAt: '' },
      demoPlans,
      demoBills,
      today
    );
    expect(missingSafe.amount).toBeNull();
    expect(missingSafe.reason).toBeTruthy();

    // Due within 7 days of Dec 5 -> Uniqlo (Dec 8) and Courts (Dec 11)
    const due7 = dueWithinDays(demoPlans, demoBills, 7, today);
    expect(due7.map((d) => d.title)).toEqual(['Uniqlo', 'Courts']);

    // Payday clash: first charge on Dec 10 vs payday Dec 25 -> clash, 15 days short
    expect(firstChargeBeforePayday('2026-12-10', 25, today)).toEqual({
      clash: true,
      daysShort: 15,
      nextPaydayDate: '2026-12-25',
    });
    expect(firstChargeBeforePayday('2026-12-26', 25, today)).toEqual({
      clash: false,
      daysShort: 0,
      nextPaydayDate: '2026-12-25',
    });

    // Existing plans at merchant
    expect(findExistingPlansAtMerchant(demoPlans, 'uniqlo')).toHaveLength(1);
    expect(findExistingPlansAtMerchant(demoPlans, 'grab')).toHaveLength(1);
  });

  it('flags overCapBy when new purchase pushes BNPL over monthly cap', () => {
    const bigBuy = simulatePurchase({
      plans: demoPlans,
      bills: demoBills,
      price: 180,
      instalments: 3,
      firstDueDate: '2026-12-06',
      method: 'bnpl',
      bnplMonthlyCap: 150,
    });
    if (bigBuy.method === 'bnpl') {
      expect(bigBuy.newMonthly).toBe(175);
      expect(bigBuy.overCapBy).toBe(25);
    }
  });

  it('executes all 6 Checkout Guardian tools consistently against demo snapshot', () => {
    const snapshot: FinancialSnapshot = {
      profile: demoProfile,
      plans: demoPlans,
      bills: demoBills,
      today,
    };

    const snapRes = executeGuardianTool('getFinancialSnapshot', {}, snapshot);
    expect(snapRes.monthlyBnpl).toBe(115);
    expect(snapRes.totalOwedThisMonth).toBe(799.2);

    const simRes = executeGuardianTool(
      'simulatePurchase',
      { price: 99.9, method: 'bnpl', instalments: 3 },
      snapshot
    );
    expect(simRes.newMonthly).toBe(148.3);

    const cmpRes = executeGuardianTool(
      'compareOptions',
      {
        price: 99.9,
        options: [
          { label: 'Pay in 3', instalments: 3 },
          { label: 'Pay in 6', instalments: 6 },
        ],
      },
      snapshot
    );
    expect((cmpRes.options as Array<{ instalmentAmount: number }>).map((o) => o.instalmentAmount)).toEqual([
      33.3,
      16.65,
    ]);

    const waitRes = executeGuardianTool('waitUntilPlanEnds', { price: 99.9, instalments: 3 }, snapshot);
    expect(waitRes.monthlyAfterWaiting).toBe(108.3);

    const clashRes = executeGuardianTool('checkPaydayClash', { firstDueDate: '2026-12-05' }, snapshot);
    expect(clashRes.clash).toBe(true);
    expect(clashRes.daysShort).toBe(20);

    const merchantRes = executeGuardianTool(
      'findExistingPlansAtMerchant',
      { merchant: 'Uniqlo' },
      snapshot
    );
    expect(merchantRes.count).toBe(1);
  });
});
