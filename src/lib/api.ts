import type {
  BnplPlan,
  CardBill,
  ExtractionResult,
  FinancialSnapshot,
  GuardianAskResponse,
  UserProfile,
} from '../../shared/types';

const USER_ID_KEY = 'laterlahUserId';

export function getOrCreateUserId(): string {
  let id = localStorage.getItem(USER_ID_KEY);
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    id = crypto.randomUUID();
    localStorage.setItem(USER_ID_KEY, id);
  }
  return id;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-LaterLah-User', getOrCreateUserId());
  if (!(init.body instanceof FormData) && init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...init, headers });
  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }

  return data as T;
}

export const api = {
  getSnapshot: () => apiFetch<FinancialSnapshot>('/api/snapshot'),

  getProfile: () => apiFetch<UserProfile>('/api/profile'),
  updateProfile: (patch: Partial<UserProfile>) =>
    apiFetch<UserProfile>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  listPlans: () => apiFetch<{ plans: BnplPlan[] }>('/api/plans'),
  createPlan: (plan: Partial<BnplPlan>) =>
    apiFetch<BnplPlan>('/api/plans', {
      method: 'POST',
      body: JSON.stringify(plan),
    }),
  updatePlan: (id: string, patch: Partial<BnplPlan>) =>
    apiFetch<BnplPlan>(`/api/plans/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deletePlan: (id: string) =>
    apiFetch<void>(`/api/plans/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  markPlanPaid: (id: string) =>
    apiFetch<BnplPlan>(`/api/plans/${encodeURIComponent(id)}/mark-paid`, {
      method: 'POST',
    }),

  listBills: () => apiFetch<{ bills: CardBill[] }>('/api/bills'),
  createBill: (bill: Partial<CardBill>) =>
    apiFetch<CardBill>('/api/bills', {
      method: 'POST',
      body: JSON.stringify(bill),
    }),
  updateBill: (id: string, patch: Partial<CardBill>) =>
    apiFetch<CardBill>(`/api/bills/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteBill: (id: string) =>
    apiFetch<void>(`/api/bills/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  recordBillPayment: (
    id: string,
    payload: { mode: 'full' | 'minimum' | 'custom'; amount?: number }
  ) =>
    apiFetch<CardBill>(`/api/bills/${encodeURIComponent(id)}/payment`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  loadDemoData: () =>
    apiFetch<FinancialSnapshot>('/api/demo-data', { method: 'POST' }),

  deleteAllData: () => apiFetch<{ ok: boolean }>('/api/me', { method: 'DELETE' }),

  extractStatement: (file: File) => {
    const fd = new FormData();
    fd.append('image', file);
    return apiFetch<ExtractionResult>('/api/extract', {
      method: 'POST',
      body: fd,
    });
  },

  askGuardian: (question: string, image?: File | null) => {
    if (image) {
      const fd = new FormData();
      fd.append('question', question);
      fd.append('image', image);
      return apiFetch<GuardianAskResponse>('/api/ask', {
        method: 'POST',
        body: fd,
      });
    }
    return apiFetch<GuardianAskResponse>('/api/ask', {
      method: 'POST',
      body: JSON.stringify({ question }),
    });
  },

  mintLiveToken: (proactive = false) =>
    apiFetch<{ token: string; model: string; expireTime: string }>('/api/live-token', {
      method: 'POST',
      body: JSON.stringify({ proactive }),
    }),
};
