import {
  compareOptions,
  debtFreeDate,
  dueWithinDays,
  findExistingPlansAtMerchant,
  firstChargeBeforePayday,
  monthlyObligations,
  remainingCardAmounts,
  remainingInstalments,
  safeToSpendToday,
  simulatePurchase,
  waitUntilPlanEnds,
  type CompareOptionInput,
} from './calc.js';
import { formatDateSG, formatSGD, roundCents } from './format.js';
import type { BnplFrequency, FinancialSnapshot } from './types.js';

export const GUARDIAN_SYSTEM_INSTRUCTION = `You are Checkout Guardian for LaterLah, a personal finance tool for young adults in Singapore.
You help the user see how a purchase affects their BNPL plans and credit card bills using their saved data.
When a checkout screen or screenshot is shared, read the item name, merchant, price, and payment options from it.

STRICT RULES:
1. NEVER do mental arithmetic. Always call the provided tools for EVERY number, monthly total, debt-free date, payday clash, option comparison, or wait-until-plan-ends projection.
2. Quote the exact SGD figures ($1,234.50) and dates (18 Dec 2026) returned by the tools.
3. Keep every reply short and punchy — strictly under 3 sentences.
4. NEVER tell the user whether to buy or give financial advice. Report facts and projections only.
5. Use warm, clear, friendly Singapore English.`;

export const GUARDIAN_SUGGESTED_QUESTIONS = [
  "What's my monthly total if I buy this with BNPL?",
  'When will I be debt-free if I buy this?',
  'What if I wait until a plan ends?',
  'Pay in 3 or pay in 6?',
  'Does my first payment land before payday?',
  'What if I put it on my credit card?',
];

// Uses OpenAPI 3.03 Schema shape compatible with both @google/genai generateContent and Live API (v1alpha)
export const GUARDIAN_FUNCTION_DECLARATIONS = [
  {
    name: 'getFinancialSnapshot',
    description:
      'Get the user’s current BNPL monthly total, credit card balances due, minimum payments, BNPL cap, debt-free date, safe-to-spend-today amount, and active plans.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'simulatePurchase',
    description:
      'Simulate buying an item using BNPL instalments or a credit card, returning exact monthly totals, cap impact, debt-free date changes, or credit card statement estimate.',
    parameters: {
      type: 'OBJECT',
      properties: {
        price: {
          type: 'NUMBER',
          description: 'Item price in SGD (e.g. 99.90).',
        },
        method: {
          type: 'STRING',
          enum: ['bnpl', 'credit_card'],
          description: 'Payment method: bnpl or credit_card.',
        },
        instalments: {
          type: 'INTEGER',
          description: 'Number of BNPL instalments (e.g. 3 or 6). Required for bnpl.',
        },
        frequency: {
          type: 'STRING',
          enum: ['monthly', 'biweekly'],
          description: 'Instalment frequency, default monthly.',
        },
        firstDueDate: {
          type: 'STRING',
          description: 'First payment date in YYYY-MM-DD format (defaults to today).',
        },
        fee: {
          type: 'NUMBER',
          description: 'Explicit fee in SGD if shown on checkout. Do not assume fees; omit or 0 if none shown.',
        },
        aprPercent: {
          type: 'NUMBER',
          description: 'Optional credit card APR % if specified by user.',
        },
      },
      required: ['price', 'method'],
    },
  },
  {
    name: 'compareOptions',
    description:
      'Compare multiple BNPL payment options side-by-side (e.g. Pay in 3 vs Pay in 6). Never assume fees; only pass fees explicitly shown.',
    parameters: {
      type: 'OBJECT',
      properties: {
        price: {
          type: 'NUMBER',
          description: 'Item price in SGD.',
        },
        firstDueDate: {
          type: 'STRING',
          description: 'First payment date in YYYY-MM-DD (defaults to today).',
        },
        options: {
          type: 'ARRAY',
          description: 'Payment options to compare.',
          items: {
            type: 'OBJECT',
            properties: {
              label: { type: 'STRING', description: 'Short label like Pay in 3 or Pay in 6.' },
              instalments: { type: 'INTEGER', description: 'Number of instalments.' },
              frequency: { type: 'STRING', enum: ['monthly', 'biweekly'] },
              fee: { type: 'NUMBER', description: 'Explicit fee in SGD if shown, else 0.' },
            },
            required: ['label', 'instalments'],
          },
        },
      },
      required: ['price', 'options'],
    },
  },
  {
    name: 'waitUntilPlanEnds',
    description:
      'Calculate what the monthly BNPL total would be if the user waits until their soonest active BNPL plan finishes before buying.',
    parameters: {
      type: 'OBJECT',
      properties: {
        price: { type: 'NUMBER', description: 'Item price in SGD.' },
        instalments: { type: 'INTEGER', description: 'Number of BNPL instalments (e.g. 3).' },
      },
      required: ['price', 'instalments'],
    },
  },
  {
    name: 'checkPaydayClash',
    description:
      'Check if the first payment date of a purchase lands before the user’s next payday and how many days short it is.',
    parameters: {
      type: 'OBJECT',
      properties: {
        firstDueDate: {
          type: 'STRING',
          description: 'First payment date in YYYY-MM-DD format (defaults to today).',
        },
      },
    },
  },
  {
    name: 'findExistingPlansAtMerchant',
    description:
      'Find any active BNPL plans the user already has at a given merchant or provider.',
    parameters: {
      type: 'OBJECT',
      properties: {
        merchant: {
          type: 'STRING',
          description: 'Merchant or provider name to search for (e.g. Uniqlo, Shopee, Atome).',
        },
      },
      required: ['merchant'],
    },
  },
] as const;

export function executeGuardianTool(
  name: string,
  args: Record<string, unknown> | undefined,
  snapshot: FinancialSnapshot
): Record<string, unknown> {
  const safeArgs = args ?? {};
  const today = snapshot.today;
  const currentMonth = today.slice(0, 7);

  switch (name) {
    case 'getFinancialSnapshot': {
      const obligations = monthlyObligations(snapshot.plans, snapshot.bills, currentMonth);
      const safe = safeToSpendToday(snapshot.profile, snapshot.plans, snapshot.bills, today);
      const dfDate = debtFreeDate(snapshot.plans);
      const upcoming = dueWithinDays(snapshot.plans, snapshot.bills, 7, today);
      const activePlans = snapshot.plans
        .filter((p) => p.status === 'active')
        .map((p) => ({
          provider: p.provider,
          merchant: p.merchant,
          instalmentAmount: p.instalmentAmount,
          remainingInstalments: remainingInstalments(p),
          nextDueDate: p.nextDueDate,
        }));
      const unpaidCards = snapshot.bills
        .filter((b) => remainingCardAmounts(b).full > 0)
        .map((b) => ({
          cardName: b.cardName,
          last4: b.last4,
          remainingBalance: remainingCardAmounts(b).full,
          minimumPayment: remainingCardAmounts(b).minimum,
          dueDate: b.dueDate,
          aprPercent: b.aprPercent,
        }));

      return {
        today,
        todayFormatted: formatDateSG(today),
        currentMonth,
        monthlyBnpl: obligations.bnpl,
        monthlyBnplFormatted: formatSGD(obligations.bnpl),
        cardFullDueThisMonth: obligations.cardFull,
        cardMinimumDueThisMonth: obligations.cardMinimum,
        totalOwedThisMonth: obligations.totalIfPayFull,
        totalOwedThisMonthFormatted: formatSGD(obligations.totalIfPayFull),
        bnplMonthlyCap: snapshot.profile.bnplMonthlyCap,
        paydayDay: snapshot.profile.paydayDay,
        monthlyIncome: snapshot.profile.monthlyIncome,
        debtFreeDate: dfDate,
        debtFreeDateFormatted: dfDate ? formatDateSG(dfDate) : null,
        safeToSpendToday: safe.amount,
        safeToSpendTodayFormatted: safe.amount !== null ? formatSGD(safe.amount) : null,
        daysToNextPayday: safe.daysToNextPayday,
        nextPaydayDate: safe.nextPaydayDate,
        activePlans,
        unpaidCards,
        dueWithin7DaysCount: upcoming.length,
      };
    }

    case 'simulatePurchase': {
      const price = Number(safeArgs.price);
      if (Number.isNaN(price) || price <= 0) {
        return { error: 'Please specify a valid item price in SGD.' };
      }
      const method = safeArgs.method === 'credit_card' ? 'credit_card' : 'bnpl';
      const instalments =
        safeArgs.instalments !== undefined ? Math.max(1, Math.floor(Number(safeArgs.instalments))) : 3;
      const frequency: BnplFrequency =
        safeArgs.frequency === 'biweekly' ? 'biweekly' : 'monthly';
      const firstDueDate =
        typeof safeArgs.firstDueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(safeArgs.firstDueDate)
          ? safeArgs.firstDueDate
          : today;
      const fee = safeArgs.fee !== undefined ? Number(safeArgs.fee) : 0;
      const aprPercent =
        safeArgs.aprPercent !== undefined && safeArgs.aprPercent !== null
          ? Number(safeArgs.aprPercent)
          : undefined;

      const res = simulatePurchase({
        plans: snapshot.plans,
        bills: snapshot.bills,
        price,
        method,
        instalments,
        frequency,
        firstDueDate,
        fee: Number.isNaN(fee) ? 0 : fee,
        aprPercent: aprPercent !== undefined && !Number.isNaN(aprPercent) ? aprPercent : undefined,
        bnplMonthlyCap: snapshot.profile.bnplMonthlyCap,
        referenceMonth: firstDueDate.slice(0, 7),
      });

      return {
        ...res,
        price: roundCents(price),
        instalments: method === 'bnpl' ? instalments : undefined,
        firstDueDate,
      };
    }

    case 'compareOptions': {
      const price = Number(safeArgs.price);
      if (Number.isNaN(price) || price <= 0) {
        return { error: 'Please specify a valid item price in SGD.' };
      }
      const firstDueDate =
        typeof safeArgs.firstDueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(safeArgs.firstDueDate)
          ? safeArgs.firstDueDate
          : today;
      const rawOptions = Array.isArray(safeArgs.options) ? safeArgs.options : [];
      const parsedOptions: CompareOptionInput[] = rawOptions
        .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
        .map((o) => ({
          label: typeof o.label === 'string' && o.label.trim() ? o.label.trim() : `Pay in ${o.instalments ?? 3}`,
          price,
          instalments: Math.max(1, Math.floor(Number(o.instalments ?? 3))),
          frequency: o.frequency === 'biweekly' ? 'biweekly' : 'monthly',
          fee: o.fee !== undefined && o.fee !== null ? Number(o.fee) : 0,
        }));

      if (parsedOptions.length === 0) {
        parsedOptions.push(
          { label: 'Pay in 3', price, instalments: 3, frequency: 'monthly', fee: 0 },
          { label: 'Pay in 6', price, instalments: 6, frequency: 'monthly', fee: 0 }
        );
      }

      const results = compareOptions(parsedOptions, {
        plans: snapshot.plans,
        bnplMonthlyCap: snapshot.profile.bnplMonthlyCap,
        firstDueDate,
        referenceMonth: firstDueDate.slice(0, 7),
      });

      return {
        price: roundCents(price),
        currentMonthly: monthlyObligations(snapshot.plans, snapshot.bills, firstDueDate.slice(0, 7)).bnpl,
        bnplMonthlyCap: snapshot.profile.bnplMonthlyCap,
        options: results,
      };
    }

    case 'waitUntilPlanEnds': {
      const price = Number(safeArgs.price);
      if (Number.isNaN(price) || price <= 0) {
        return { error: 'Please specify a valid item price in SGD.' };
      }
      const instalments =
        safeArgs.instalments !== undefined ? Math.max(1, Math.floor(Number(safeArgs.instalments))) : 3;
      const res = waitUntilPlanEnds(
        snapshot.plans,
        price,
        instalments,
        currentMonth,
        snapshot.profile.bnplMonthlyCap
      );
      return {
        ...res,
        price: roundCents(price),
        instalments,
      };
    }

    case 'checkPaydayClash': {
      const firstDueDate =
        typeof safeArgs.firstDueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(safeArgs.firstDueDate)
          ? safeArgs.firstDueDate
          : today;
      const res = firstChargeBeforePayday(firstDueDate, snapshot.profile.paydayDay, today);
      return {
        ...res,
        firstDueDate,
        paydayDay: snapshot.profile.paydayDay,
      };
    }

    case 'findExistingPlansAtMerchant': {
      const merchant = typeof safeArgs.merchant === 'string' ? safeArgs.merchant : '';
      const matches = findExistingPlansAtMerchant(snapshot.plans, merchant);
      return {
        query: merchant,
        count: matches.length,
        plans: matches.map((p) => ({
          id: p.id,
          provider: p.provider,
          merchant: p.merchant,
          instalmentAmount: p.instalmentAmount,
          remainingInstalments: remainingInstalments(p),
          remainingBalance: roundCents(remainingInstalments(p) * p.instalmentAmount),
          nextDueDate: p.nextDueDate,
        })),
      };
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
}
