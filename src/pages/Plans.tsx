import { useCallback, useEffect, useState } from 'react';
import { Check, Edit3, Layers, Plus, Trash2, X, XCircle } from 'lucide-react';
import { remainingInstalments } from '../../shared/calc';
import { formatDateSG, formatSGD, roundCents, todaySG } from '../../shared/format';
import type { BnplFrequency, BnplPlan, BnplProvider } from '../../shared/types';
import { api } from '../lib/api';

const PROVIDERS: BnplProvider[] = ['Atome', 'Grab PayLater', 'SPayLater', 'Other'];

const PROVIDER_DOT: Record<BnplProvider, string> = {
  Atome: 'bg-slate-900',
  'Grab PayLater': 'bg-emerald-600',
  SPayLater: 'bg-orange-500',
  Other: 'bg-teal-600',
};

interface PlanFormState {
  provider: BnplProvider;
  merchant: string;
  totalAmount: string;
  instalmentAmount: string;
  instalmentsTotal: string;
  instalmentsPaid: string;
  frequency: BnplFrequency;
  nextDueDate: string;
  notes: string;
}

function emptyForm(): PlanFormState {
  return {
    provider: 'Atome',
    merchant: '',
    totalAmount: '',
    instalmentAmount: '',
    instalmentsTotal: '3',
    instalmentsPaid: '0',
    frequency: 'monthly',
    nextDueDate: todaySG(),
    notes: '',
  };
}

export default function Plans() {
  const [plans, setPlans] = useState<BnplPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PlanFormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadPlans = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listPlans();
      setPlans(res.plans);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load plans');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const openAdd = () => {
    setEditingId(null);
    setForm(emptyForm());
    setShowForm(true);
  };

  const openEdit = (plan: BnplPlan) => {
    setEditingId(plan.id);
    setForm({
      provider: plan.provider,
      merchant: plan.merchant,
      totalAmount: String(plan.totalAmount),
      instalmentAmount: String(plan.instalmentAmount),
      instalmentsTotal: String(plan.instalmentsTotal),
      instalmentsPaid: String(plan.instalmentsPaid),
      frequency: plan.frequency,
      nextDueDate: plan.nextDueDate,
      notes: plan.notes || '',
    });
    setShowForm(true);
  };

  const handleTotalOrCountChange = (nextTotal: string, nextCount: string) => {
    const t = Number(nextTotal);
    const c = Number(nextCount);
    const computed =
      !Number.isNaN(t) && t > 0 && !Number.isNaN(c) && c >= 1
        ? String(roundCents(t / c))
        : form.instalmentAmount;
    setForm((prev) => ({
      ...prev,
      totalAmount: nextTotal,
      instalmentsTotal: nextCount,
      instalmentAmount: computed,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        provider: form.provider,
        merchant: form.merchant.trim(),
        totalAmount: Number(form.totalAmount),
        instalmentAmount: Number(form.instalmentAmount),
        instalmentsTotal: Number(form.instalmentsTotal),
        instalmentsPaid: Number(form.instalmentsPaid),
        frequency: form.frequency,
        nextDueDate: form.nextDueDate,
        notes: form.notes.trim(),
      };
      if (editingId) {
        await api.updatePlan(editingId, payload);
      } else {
        await api.createPlan(payload);
      }
      setShowForm(false);
      setEditingId(null);
      await loadPlans();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save plan');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkPaid = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await api.markPlanPaid(id);
      await loadPlans();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark paid');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelRefund = async (plan: BnplPlan) => {
    if (
      !window.confirm(
        `Cancel "${plan.merchant}" (e.g. item refunded)? It will be excluded from totals.`
      )
    ) {
      return;
    }
    setBusyId(plan.id);
    try {
      await api.updatePlan(plan.id, { status: 'cancelled' });
      await loadPlans();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel plan');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (plan: BnplPlan) => {
    if (!window.confirm(`Permanently delete "${plan.merchant}"?`)) return;
    setBusyId(plan.id);
    try {
      await api.deletePlan(plan.id);
      await loadPlans();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete plan');
    } finally {
      setBusyId(null);
    }
  };

  const visiblePlans = showInactive ? plans : plans.filter((p) => p.status === 'active');
  const grouped = PROVIDERS.map((provider) => ({
    provider,
    items: visiblePlans.filter((p) => p.provider === provider),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">BNPL plans</h1>
          <span className="text-xs font-medium text-slate-400">
            {plans.filter((p) => p.status === 'active').length} active
          </span>
        </div>
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-500 cursor-pointer">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            Show closed
          </label>
          <button
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Add plan
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Edit plan' : 'New BNPL plan'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Provider</label>
              <select
                value={form.provider}
                onChange={(e) => setForm({ ...form, provider: e.target.value as BnplProvider })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              >
                {PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Merchant</label>
              <input
                required
                value={form.merchant}
                onChange={(e) => setForm({ ...form, merchant: e.target.value })}
                placeholder="Uniqlo"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Total amount (SGD)
              </label>
              <input
                required
                type="number"
                step="0.01"
                min="0.01"
                value={form.totalAmount}
                onChange={(e) => handleTotalOrCountChange(e.target.value, form.instalmentsTotal)}
                placeholder="120.00"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Total instalments
              </label>
              <input
                required
                type="number"
                min="1"
                max="60"
                value={form.instalmentsTotal}
                onChange={(e) => handleTotalOrCountChange(form.totalAmount, e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Per instalment (SGD)
              </label>
              <input
                required
                type="number"
                step="0.01"
                min="0.01"
                value={form.instalmentAmount}
                onChange={(e) => setForm({ ...form, instalmentAmount: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Paid so far</label>
              <input
                required
                type="number"
                min="0"
                max={form.instalmentsTotal || '60'}
                value={form.instalmentsPaid}
                onChange={(e) => setForm({ ...form, instalmentsPaid: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Frequency</label>
              <select
                value={form.frequency}
                onChange={(e) => setForm({ ...form, frequency: e.target.value as BnplFrequency })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              >
                <option value="monthly">Monthly</option>
                <option value="biweekly">Biweekly</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Next due date</label>
              <input
                required
                type="date"
                value={form.nextDueDate}
                onChange={(e) => setForm({ ...form, nextDueDate: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
              <input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Optional"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Save plan'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="h-36 rounded-xl border border-slate-200/80 bg-white animate-pulse" />
      ) : grouped.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <Layers className="h-6 w-6 text-slate-300 mx-auto" />
          <div className="text-sm font-semibold text-slate-800">No active BNPL plans</div>
          <p className="text-xs text-slate-500">Add a plan manually or upload a statement screenshot.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.map(({ provider, items }) => (
            <section key={provider} className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${PROVIDER_DOT[provider]}`} />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {provider}
                </h2>
                <span className="text-xs text-slate-400">{items.length}</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {items.map((plan) => {
                  const remCount = remainingInstalments(plan);
                  const remBalance = roundCents(remCount * plan.instalmentAmount);
                  const pct =
                    plan.instalmentsTotal > 0
                      ? Math.round((plan.instalmentsPaid / plan.instalmentsTotal) * 100)
                      : 0;

                  return (
                    <div
                      key={plan.id}
                      className={`rounded-xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4 ${
                        plan.status === 'active' ? '' : 'opacity-65'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="font-semibold text-slate-900 truncate">
                              {plan.merchant}
                            </h3>
                            {plan.status !== 'active' && (
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold capitalize ${
                                  plan.status === 'completed'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {plan.status}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {formatSGD(plan.instalmentAmount)} /{' '}
                            {plan.frequency === 'biweekly' ? '2 wks' : 'mo'} · Total{' '}
                            {formatSGD(plan.totalAmount)}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-base font-semibold text-slate-900 tabular-nums">
                            {formatSGD(remBalance)}
                          </div>
                          <div className="text-[11px] text-slate-400">left</div>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs text-slate-500">
                          <span className="tabular-nums">
                            {plan.instalmentsPaid} / {plan.instalmentsTotal} paid
                          </span>
                          <span>
                            {plan.status === 'active'
                              ? `Due ${formatDateSG(plan.nextDueDate)}`
                              : plan.status === 'completed'
                                ? 'Completed'
                                : 'Cancelled'}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-teal-600 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      {plan.notes && (
                        <p className="text-xs text-slate-400 truncate">{plan.notes}</p>
                      )}

                      <div className="flex items-center gap-1.5 pt-2.5 border-t border-slate-100">
                        {plan.status === 'active' && (
                          <button
                            onClick={() => void handleMarkPaid(plan.id)}
                            disabled={busyId === plan.id}
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-50 transition-colors"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Mark paid
                          </button>
                        )}
                        <button
                          onClick={() => openEdit(plan)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        {plan.status === 'active' && (
                          <button
                            onClick={() => void handleCancelRefund(plan)}
                            disabled={busyId === plan.id}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-amber-50 hover:text-amber-700 transition-colors"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Refund
                          </button>
                        )}
                        <button
                          onClick={() => void handleDelete(plan)}
                          disabled={busyId === plan.id}
                          className="ml-auto inline-flex items-center rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                          title="Delete plan"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
