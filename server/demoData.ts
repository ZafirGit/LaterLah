import { addDays, addMonthsToYearMonth } from '../shared/calc.js';
import { todaySG } from '../shared/format.js';
import type { BnplPlan, CardBill, UserProfile } from '../shared/types.js';

export function buildDemoData(now: Date = new Date()): {
  profile: UserProfile;
  plans: Omit<BnplPlan, 'id'>[];
  bills: Omit<CardBill, 'id'>[];
} {
  const today = todaySG(now);
  const currentMonth = today.slice(0, 7);
  const prevMonth = addMonthsToYearMonth(currentMonth, -1);
  const timestamp = now.toISOString();

  const profile: UserProfile = {
    monthlyIncome: 3200,
    paydayDay: 25,
    bnplMonthlyCap: 150,
    createdAt: timestamp,
  };

  const plans: Omit<BnplPlan, 'id'>[] = [
    {
      provider: 'Atome',
      merchant: 'Uniqlo',
      totalAmount: 120,
      instalmentAmount: 40,
      instalmentsTotal: 3,
      instalmentsPaid: 1,
      frequency: 'monthly',
      nextDueDate: addDays(today, 3),
      status: 'active',
      notes: 'Workwear basics',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      provider: 'Grab PayLater',
      merchant: 'Courts',
      totalAmount: 540,
      instalmentAmount: 45,
      instalmentsTotal: 12,
      instalmentsPaid: 9,
      frequency: 'monthly',
      nextDueDate: addDays(today, 6),
      status: 'active',
      notes: 'Desk monitor',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      provider: 'SPayLater',
      merchant: 'Shopee',
      totalAmount: 90,
      instalmentAmount: 30,
      instalmentsTotal: 3,
      instalmentsPaid: 0,
      frequency: 'monthly',
      nextDueDate: addDays(today, 10),
      status: 'active',
      notes: 'Running shoes',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ];

  const bills: Omit<CardBill, 'id'>[] = [
    {
      cardName: 'Everyday Card',
      issuer: 'Merlion Bank',
      last4: '4417',
      statementMonth: prevMonth,
      statementBalance: 684.2,
      minimumPayment: 50,
      dueDate: addDays(today, 12),
      creditLimit: 5000,
      aprPercent: null,
      amountPaid: 0,
      status: 'unpaid',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ];

  return { profile, plans, bills };
}
