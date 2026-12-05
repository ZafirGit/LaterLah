import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Layers,
  Plus,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { remainingInstalments } from '../../shared/calc';
import { formatDateSG, formatSGD, roundCents, todaySG } from '../../shared/format';
import type { BnplFrequency, BnplPlan, BnplProvider } from '../../shared/types';
import { api } from '../lib/api';

const PROVIDERS: BnplProvider[] = ['Atome', 'Grab PayLater', 'SPayLater', 'Other'];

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
    if (!window.confirm(`Cancel "${plan.merchant}" (e.g. item refunded)? It will be excluded from totals.`)) {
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
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">BNPL plans</h1>
          <p className="text-sm text-slate-500">
            Track instalments across Atome, Grab PayLater, SPayLater, and more.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
            />
            Show completed/cancelled
          </label>
          <button
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" />
            Add plan
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-2xl border border-teal-200 bg-white p-6 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">
              {editingId ? 'Edit BNPL plan' : 'Add BNPL plan manually'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Provider</label>
              <select
                value={form.provider}
                onChange={(e) => setForm({ ...form, provider: e.target.value as BnplProvider })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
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
                placeholder="e.g. Uniqlo"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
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
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Instalments total
              </label>
              <input
                required
                type="number"
                min="1"
                max="60"
                value={form.instalmentsTotal}
                onChange={(e) => handleTotalOrCountChange(form.totalAmount, e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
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
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Instalments paid
              </label>
              <input
                required
                type="number"
                min="0"
                max={form.instalmentsTotal || '60'}
                value={form.instalmentsPaid}
                onChange={(e) => setForm({ ...form, instalmentsPaid: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Frequency</label>
              <select
                value={form.frequency}
                onChange={(e) => setForm({ ...form, frequency: e.target.value as BnplFrequency })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="monthly">Monthly</option>
                <option value="biweekly">Biweekly (every 14 days)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Next due date</label>
              <input
                required
                type="date"
                value={form.nextDueDate}
                onChange={(e) => setForm({ ...form, nextDueDate: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Notes (optional)
              </label>
              <input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="e.g. Shoes"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-teal-600 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingId ? 'Save changes' : 'Add plan'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="h-40 rounded-2xl border border-slate-200 bg-white animate-pulse" />
      ) : grouped.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-3">
          <Layers className="h-8 w-8 text-slate-300 mx-auto" />
          <div className="font-semibold text-slate-800">No BNPL plans yet</div>
          <p className="text-sm text-slate-500">
            Add one manually above, paste a statement screenshot on Add Statement, or load demo data
            from the Dashboard.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.map(({ provider, items }) => (
            <section key={provider} className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                  {provider} ({items.length})
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                      className={`rounded-2xl border bg-white p-5 shadow-xs space-y-4 ${
                        plan.status === 'active' ? 'border-slate-200' : 'border-slate-200 opacity-70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="font-bold text-slate-900">{plan.merchant}</h3>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                plan.status === 'active'
                                  ? 'bg-teal-50 text-teal-700'
                                  : plan.status === 'completed'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {plan.status}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {formatSGD(plan.instalmentAmount)} /{' '}
                            {plan.frequency === 'biweekly' ? '2 weeks' : 'month'} · Total{' '}
                            {formatSGD(plan.totalAmount)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-lg font-bold text-slate-900 tabular-nums">
                            {formatSGD(remBalance)}
                          </div>
                          <div className="text-[11px] text-slate-500">remaining</div>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs text-slate-600">
                          <span>
                            {plan.instalmentsPaid} of {plan.instalmentsTotal} paid
                          </span>
                          <span>
                            {plan.status === 'active'
                              ? `Next due: ${formatDateSG(plan.nextDueDate)}`
                              : plan.status === 'completed'
                                ? 'Finished'
                                : 'Cancelled'}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-teal-600 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      {plan.notes && (
                        <p className="text-xs text-slate-500 italic">{plan.notes}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                        {plan.status === 'active' && (
                          <button
                            onClick={() => void handleMarkPaid(plan.id)}
                            disabled={busyId === plan.id}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark 1 paid
                          </button>
                        )}
                        <button
                          onClick={() => openEdit(plan)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        {plan.status === 'active' && (
                          <button
                            onClick={() => void handleCancelRefund(plan)}
                            disabled={busyId === plan.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Cancel (refund)
                          </button>
                        )}
                        <button
                          onClick={() => void handleDelete(plan)}
                          disabled={busyId === plan.id}
                          className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-slate-400 hover:text-rose-600"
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
