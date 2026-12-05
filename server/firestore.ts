import { Firestore } from '@google-cloud/firestore';
import { addDays, addMonthsClamped } from '../shared/calc.js';
import { roundCents, todaySG } from '../shared/format.js';
import type {
  BnplFrequency,
  BnplPlan,
  BnplProvider,
  BnplStatus,
  CardBill,
  CardBillStatus,
  FinancialSnapshot,
  UserProfile,
} from '../shared/types.js';
import { buildDemoData } from './demoData.js';

// Uses Application Default Credentials (gcloud auth application-default login locally; service account on Cloud Run)
const db = new Firestore();

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VALID_PROVIDERS: BnplProvider[] = ['Atome', 'Grab PayLater', 'SPayLater', 'Other'];
const VALID_FREQUENCIES: BnplFrequency[] = ['monthly', 'biweekly'];
const VALID_PLAN_STATUSES: BnplStatus[] = ['active', 'completed', 'cancelled'];
const VALID_BILL_STATUSES: CardBillStatus[] = ['unpaid', 'paid_minimum', 'paid_full'];
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_MONTH_RE = /^\d{4}-\d{2}$/;
const LAST4_RE = /^\d{4}$/;

export class ValidationError extends Error {
  status = 400;
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends Error {
  status = 404;
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

function userDoc(userId: string) {
  return db.collection('users').doc(userId);
}

function plansCol(userId: string) {
  return userDoc(userId).collection('bnplPlans');
}

function billsCol(userId: string) {
  return userDoc(userId).collection('cardBills');
}

function asNumber(val: unknown, field: string, { min = 0, max = 1_000_000 } = {}): number {
  const num = typeof val === 'string' && val.trim() !== '' ? Number(val) : val;
  if (typeof num !== 'number' || Number.isNaN(num) || !Number.isFinite(num)) {
    throw new ValidationError(`${field} must be a valid number`);
  }
  if (num < min || num > max) {
    throw new ValidationError(`${field} must be between ${min} and ${max}`);
  }
  return roundCents(num);
}

function asNullableNumber(
  val: unknown,
  field: string,
  opts?: { min?: number; max?: number }
): number | null {
  if (val === null || val === undefined || val === '') return null;
  return asNumber(val, field, opts);
}

function asInt(val: unknown, field: string, min: number, max: number): number {
  const num = asNumber(val, field, { min, max });
  if (!Number.isInteger(num)) {
    throw new ValidationError(`${field} must be a whole number`);
  }
  return num;
}

function asString(val: unknown, field: string, maxLen = 120, allowEmpty = false): string {
  if (typeof val !== 'string') {
    throw new ValidationError(`${field} must be text`);
  }
  const trimmed = val.trim();
  if (!allowEmpty && trimmed.length === 0) {
    throw new ValidationError(`${field} is required`);
  }
  if (trimmed.length > maxLen) {
    throw new ValidationError(`${field} must be at most ${maxLen} characters`);
  }
  return trimmed;
}

function asIsoDate(val: unknown, field: string): string {
  const str = asString(val, field, 10);
  if (!ISO_DATE_RE.test(str)) {
    throw new ValidationError(`${field} must be in YYYY-MM-DD format`);
  }
  return str;
}

function asYearMonth(val: unknown, field: string): string {
  const str = asString(val, field, 7);
  if (!YEAR_MONTH_RE.test(str)) {
    throw new ValidationError(`${field} must be in YYYY-MM format`);
  }
  return str;
}

function asLast4(val: unknown): string {
  const str = asString(val, 'last4', 4);
  if (!LAST4_RE.test(str)) {
    throw new ValidationError('last4 must be exactly 4 digits');
  }
  return str;
}

export function validateProfilePatch(body: Record<string, unknown>): Partial<UserProfile> {
  const out: Partial<UserProfile> = {};
  if ('monthlyIncome' in body) {
    out.monthlyIncome = asNullableNumber(body.monthlyIncome, 'monthlyIncome', { min: 0, max: 500_000 });
  }
  if ('paydayDay' in body) {
    if (body.paydayDay === null || body.paydayDay === undefined || body.paydayDay === '') {
      out.paydayDay = null;
    } else {
      out.paydayDay = asInt(body.paydayDay, 'paydayDay', 1, 31);
    }
  }
  if ('bnplMonthlyCap' in body) {
    out.bnplMonthlyCap = asNullableNumber(body.bnplMonthlyCap, 'bnplMonthlyCap', {
      min: 0,
      max: 100_000,
    });
  }
  return out;
}

export function validateNewPlan(body: Record<string, unknown>): Omit<BnplPlan, 'id' | 'createdAt' | 'updatedAt'> {
  const provider = asString(body.provider ?? 'Other', 'provider', 40) as BnplProvider;
  if (!VALID_PROVIDERS.includes(provider)) {
    throw new ValidationError(`provider must be one of: ${VALID_PROVIDERS.join(', ')}`);
  }
  const merchant = asString(body.merchant, 'merchant', 100);
  const instalmentsTotal = asInt(body.instalmentsTotal, 'instalmentsTotal', 1, 60);
  const instalmentsPaid = asInt(body.instalmentsPaid ?? 0, 'instalmentsPaid', 0, instalmentsTotal);
  const totalAmount = asNumber(body.totalAmount, 'totalAmount', { min: 0.01, max: 100_000 });
  const instalmentAmount =
    body.instalmentAmount !== undefined && body.instalmentAmount !== null && body.instalmentAmount !== ''
      ? asNumber(body.instalmentAmount, 'instalmentAmount', { min: 0.01, max: 100_000 })
      : roundCents(totalAmount / instalmentsTotal);
  const frequency = (body.frequency ?? 'monthly') as BnplFrequency;
  if (!VALID_FREQUENCIES.includes(frequency)) {
    throw new ValidationError('frequency must be monthly or biweekly');
  }
  const nextDueDate = asIsoDate(body.nextDueDate, 'nextDueDate');
  const requestedStatus = (body.status ?? 'active') as BnplStatus;
  if (!VALID_PLAN_STATUSES.includes(requestedStatus)) {
    throw new ValidationError('Invalid plan status');
  }
  const status: BnplStatus =
    requestedStatus === 'active' && instalmentsPaid >= instalmentsTotal
      ? 'completed'
      : requestedStatus;
  const notes = typeof body.notes === 'string' ? asString(body.notes, 'notes', 300, true) : '';

  return {
    provider,
    merchant,
    totalAmount,
    instalmentAmount,
    instalmentsTotal,
    instalmentsPaid,
    frequency,
    nextDueDate,
    status,
    notes,
  };
}

export function validatePlanPatch(
  body: Record<string, unknown>,
  existing: BnplPlan
): Partial<BnplPlan> {
  const out: Partial<BnplPlan> = {};
  if ('provider' in body) {
    const p = asString(body.provider, 'provider', 40) as BnplProvider;
    if (!VALID_PROVIDERS.includes(p)) {
      throw new ValidationError(`provider must be one of: ${VALID_PROVIDERS.join(', ')}`);
    }
    out.provider = p;
  }
  if ('merchant' in body) out.merchant = asString(body.merchant, 'merchant', 100);
  if ('totalAmount' in body) out.totalAmount = asNumber(body.totalAmount, 'totalAmount', { min: 0.01, max: 100_000 });
  if ('instalmentAmount' in body) {
    out.instalmentAmount = asNumber(body.instalmentAmount, 'instalmentAmount', { min: 0.01, max: 100_000 });
  }
  const total =
    'instalmentsTotal' in body
      ? asInt(body.instalmentsTotal, 'instalmentsTotal', 1, 60)
      : existing.instalmentsTotal;
  if ('instalmentsTotal' in body) out.instalmentsTotal = total;

  const paid =
    'instalmentsPaid' in body
      ? asInt(body.instalmentsPaid, 'instalmentsPaid', 0, total)
      : existing.instalmentsPaid;
  if ('instalmentsPaid' in body) out.instalmentsPaid = paid;
  if (paid > total) {
    throw new ValidationError('instalmentsPaid cannot exceed instalmentsTotal');
  }

  if ('frequency' in body) {
    const f = body.frequency as BnplFrequency;
    if (!VALID_FREQUENCIES.includes(f)) throw new ValidationError('frequency must be monthly or biweekly');
    out.frequency = f;
  }
  if ('nextDueDate' in body) out.nextDueDate = asIsoDate(body.nextDueDate, 'nextDueDate');
  if ('status' in body) {
    const s = body.status as BnplStatus;
    if (!VALID_PLAN_STATUSES.includes(s)) throw new ValidationError('Invalid status');
    out.status = s;
  }
  if ('notes' in body) out.notes = asString(body.notes ?? '', 'notes', 300, true);

  return out;
}

export function validateNewBill(body: Record<string, unknown>): Omit<CardBill, 'id' | 'createdAt' | 'updatedAt'> {
  const cardName = asString(body.cardName, 'cardName', 100);
  const issuer = asString(body.issuer ?? 'Bank', 'issuer', 80);
  const last4 = asLast4(body.last4);
  const statementMonth = asYearMonth(body.statementMonth, 'statementMonth');
  const statementBalance = asNumber(body.statementBalance, 'statementBalance', { min: 0, max: 500_000 });
  const minimumPayment = asNumber(body.minimumPayment, 'minimumPayment', { min: 0, max: 500_000 });
  if (minimumPayment > statementBalance && statementBalance > 0) {
    throw new ValidationError('minimumPayment cannot exceed statementBalance');
  }
  const dueDate = asIsoDate(body.dueDate, 'dueDate');
  const creditLimit = asNullableNumber(body.creditLimit, 'creditLimit', { min: 0, max: 1_000_000 });
  const aprPercent = asNullableNumber(body.aprPercent, 'aprPercent', { min: 0, max: 100 });
  const amountPaid = asNumber(body.amountPaid ?? 0, 'amountPaid', { min: 0, max: 500_000 });
  let status = (body.status ?? 'unpaid') as CardBillStatus;
  if (!VALID_BILL_STATUSES.includes(status)) {
    throw new ValidationError('Invalid card bill status');
  }
  if (statementBalance === 0 || amountPaid >= statementBalance) {
    status = 'paid_full';
  } else if (status === 'unpaid' && minimumPayment > 0 && amountPaid >= minimumPayment) {
    status = 'paid_minimum';
  }

  return {
    cardName,
    issuer,
    last4,
    statementMonth,
    statementBalance,
    minimumPayment,
    dueDate,
    creditLimit,
    aprPercent,
    amountPaid,
    status,
  };
}

export function validateBillPatch(body: Record<string, unknown>): Partial<CardBill> {
  const out: Partial<CardBill> = {};
  if ('cardName' in body) out.cardName = asString(body.cardName, 'cardName', 100);
  if ('issuer' in body) out.issuer = asString(body.issuer, 'issuer', 80);
  if ('last4' in body) out.last4 = asLast4(body.last4);
  if ('statementMonth' in body) out.statementMonth = asYearMonth(body.statementMonth, 'statementMonth');
  if ('statementBalance' in body) {
    out.statementBalance = asNumber(body.statementBalance, 'statementBalance', { min: 0, max: 500_000 });
  }
  if ('minimumPayment' in body) {
    out.minimumPayment = asNumber(body.minimumPayment, 'minimumPayment', { min: 0, max: 500_000 });
  }
  if ('dueDate' in body) out.dueDate = asIsoDate(body.dueDate, 'dueDate');
  if ('creditLimit' in body) {
    out.creditLimit = asNullableNumber(body.creditLimit, 'creditLimit', { min: 0, max: 1_000_000 });
  }
  if ('aprPercent' in body) {
    out.aprPercent = asNullableNumber(body.aprPercent, 'aprPercent', { min: 0, max: 100 });
  }
  if ('amountPaid' in body) {
    out.amountPaid = asNumber(body.amountPaid, 'amountPaid', { min: 0, max: 500_000 });
  }
  if ('status' in body) {
    const s = body.status as CardBillStatus;
    if (!VALID_BILL_STATUSES.includes(s)) throw new ValidationError('Invalid card bill status');
    out.status = s;
  }
  return out;
}

// --- Data Access ---

export async function getProfile(userId: string): Promise<UserProfile> {
  const snap = await userDoc(userId).get();
  if (!snap.exists) {
    return {
      monthlyIncome: null,
      paydayDay: null,
      bnplMonthlyCap: null,
      createdAt: new Date().toISOString(),
    };
  }
  const data = snap.data() as Partial<UserProfile>;
  return {
    monthlyIncome: data.monthlyIncome ?? null,
    paydayDay: data.paydayDay ?? null,
    bnplMonthlyCap: data.bnplMonthlyCap ?? null,
    createdAt: data.createdAt ?? new Date().toISOString(),
  };
}

export async function updateProfile(
  userId: string,
  body: Record<string, unknown>
): Promise<UserProfile> {
  const patch = validateProfilePatch(body);
  const existing = await getProfile(userId);
  const updated: UserProfile = {
    monthlyIncome: 'monthlyIncome' in patch ? patch.monthlyIncome ?? null : existing.monthlyIncome,
    paydayDay: 'paydayDay' in patch ? patch.paydayDay ?? null : existing.paydayDay,
    bnplMonthlyCap: 'bnplMonthlyCap' in patch ? patch.bnplMonthlyCap ?? null : existing.bnplMonthlyCap,
    createdAt: existing.createdAt,
  };
  await userDoc(userId).set(updated, { merge: true });
  return updated;
}

export async function listPlans(userId: string): Promise<BnplPlan[]> {
  const snap = await plansCol(userId).orderBy('nextDueDate', 'asc').get();
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BnplPlan, 'id'>) }));
}

export async function createPlan(userId: string, body: Record<string, unknown>): Promise<BnplPlan> {
  const validated = validateNewPlan(body);
  const nowIso = new Date().toISOString();
  const data: Omit<BnplPlan, 'id'> = {
    ...validated,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const ref = await plansCol(userId).add(data);
  return { id: ref.id, ...data };
}

export async function updatePlan(
  userId: string,
  planId: string,
  body: Record<string, unknown>
): Promise<BnplPlan> {
  const ref = plansCol(userId).doc(planId);
  const snap = await ref.get();
  if (!snap.exists) throw new NotFoundError('BNPL plan not found');
  const existing = { id: snap.id, ...(snap.data() as Omit<BnplPlan, 'id'>) };
  const patch = validatePlanPatch(body, existing);
  const merged: BnplPlan = {
    ...existing,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  if (merged.status === 'active' && merged.instalmentsPaid >= merged.instalmentsTotal) {
    merged.status = 'completed';
  }
  const { id: _id, ...toSave } = merged;
  await ref.set(toSave);
  return merged;
}

export async function deletePlan(userId: string, planId: string): Promise<void> {
  const ref = plansCol(userId).doc(planId);
  const snap = await ref.get();
  if (!snap.exists) throw new NotFoundError('BNPL plan not found');
  await ref.delete();
}

export async function markPlanPaid(userId: string, planId: string): Promise<BnplPlan> {
  const ref = plansCol(userId).doc(planId);
  const snap = await ref.get();
  if (!snap.exists) throw new NotFoundError('BNPL plan not found');
  const existing = { id: snap.id, ...(snap.data() as Omit<BnplPlan, 'id'>) };
  if (existing.status !== 'active') {
    throw new ValidationError('Only active plans can be marked paid');
  }
  const nextPaid = Math.min(existing.instalmentsTotal, existing.instalmentsPaid + 1);
  const isCompleted = nextPaid >= existing.instalmentsTotal;
  const nextDueDate = isCompleted
    ? existing.nextDueDate
    : existing.frequency === 'biweekly'
      ? addDays(existing.nextDueDate, 14)
      : addMonthsClamped(existing.nextDueDate, 1);

  const updated: BnplPlan = {
    ...existing,
    instalmentsPaid: nextPaid,
    nextDueDate,
    status: isCompleted ? 'completed' : 'active',
    updatedAt: new Date().toISOString(),
  };
  const { id: _id, ...toSave } = updated;
  await ref.set(toSave);
  return updated;
}

export async function listBills(userId: string): Promise<CardBill[]> {
  const snap = await billsCol(userId).orderBy('dueDate', 'asc').get();
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CardBill, 'id'>) }));
}

export async function createBill(userId: string, body: Record<string, unknown>): Promise<CardBill> {
  const validated = validateNewBill(body);
  const nowIso = new Date().toISOString();
  const data: Omit<CardBill, 'id'> = {
    ...validated,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const ref = await billsCol(userId).add(data);
  return { id: ref.id, ...data };
}

export async function updateBill(
  userId: string,
  billId: string,
  body: Record<string, unknown>
): Promise<CardBill> {
  const ref = billsCol(userId).doc(billId);
  const snap = await ref.get();
  if (!snap.exists) throw new NotFoundError('Credit card bill not found');
  const existing = { id: snap.id, ...(snap.data() as Omit<CardBill, 'id'>) };
  const patch = validateBillPatch(body);
  const merged: CardBill = {
    ...existing,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  if (merged.amountPaid >= merged.statementBalance && merged.statementBalance > 0) {
    merged.status = 'paid_full';
  }
  const { id: _id, ...toSave } = merged;
  await ref.set(toSave);
  return merged;
}

export async function deleteBill(userId: string, billId: string): Promise<void> {
  const ref = billsCol(userId).doc(billId);
  const snap = await ref.get();
  if (!snap.exists) throw new NotFoundError('Credit card bill not found');
  await ref.delete();
}

export async function recordBillPayment(
  userId: string,
  billId: string,
  body: Record<string, unknown>
): Promise<CardBill> {
  const ref = billsCol(userId).doc(billId);
  const snap = await ref.get();
  if (!snap.exists) throw new NotFoundError('Credit card bill not found');
  const existing = { id: snap.id, ...(snap.data() as Omit<CardBill, 'id'>) };

  const mode = typeof body.mode === 'string' ? body.mode : 'custom';
  let newAmountPaid = existing.amountPaid;

  if (mode === 'full') {
    newAmountPaid = existing.statementBalance;
  } else if (mode === 'minimum') {
    newAmountPaid = Math.max(existing.amountPaid, existing.minimumPayment);
  } else if (mode === 'custom') {
    const payment = asNumber(body.amount, 'amount', { min: 0.01, max: 500_000 });
    newAmountPaid = roundCents(existing.amountPaid + payment);
  } else {
    throw new ValidationError('mode must be full, minimum, or custom');
  }

  newAmountPaid = Math.min(roundCents(newAmountPaid), existing.statementBalance);

  let status: CardBillStatus = 'unpaid';
  if (newAmountPaid >= existing.statementBalance) {
    status = 'paid_full';
  } else if (newAmountPaid >= existing.minimumPayment && existing.minimumPayment > 0) {
    status = 'paid_minimum';
  }

  const updated: CardBill = {
    ...existing,
    amountPaid: newAmountPaid,
    status,
    updatedAt: new Date().toISOString(),
  };
  const { id: _id, ...toSave } = updated;
  await ref.set(toSave);
  return updated;
}

export async function getSnapshot(userId: string): Promise<FinancialSnapshot> {
  const [profile, plans, bills] = await Promise.all([
    getProfile(userId),
    listPlans(userId),
    listBills(userId),
  ]);
  return {
    profile,
    plans,
    bills,
    today: todaySG(),
  };
}

export async function deleteAllUserData(userId: string): Promise<void> {
  const [planSnap, billSnap] = await Promise.all([plansCol(userId).get(), billsCol(userId).get()]);
  const batch = db.batch();
  for (const doc of planSnap.docs) batch.delete(doc.ref);
  for (const doc of billSnap.docs) batch.delete(doc.ref);
  batch.delete(userDoc(userId));
  await batch.commit();
}

export async function replaceWithDemoData(userId: string): Promise<FinancialSnapshot> {
  await deleteAllUserData(userId);
  const demo = buildDemoData();
  const batch = db.batch();
  batch.set(userDoc(userId), demo.profile);
  for (const plan of demo.plans) {
    batch.set(plansCol(userId).doc(), plan);
  }
  for (const bill of demo.bills) {
    batch.set(billsCol(userId).doc(), bill);
  }
  await batch.commit();
  return getSnapshot(userId);
}
