import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, CreditCard, Edit3, Plus, Trash2, X } from 'lucide-react';
import { remainingCardAmounts } from '../../shared/calc';
import {
  currentMonthSG,
  formatDateSG,
  formatMonthSG,
  formatSGD,
  roundCents,
  todaySG,
} from '../../shared/format';
import type { CardBill } from '../../shared/types';
import { api } from '../lib/api';

interface BillFormState {
  cardName: string;
  issuer: string;
  last4: string;
  statementMonth: string;
  statementBalance: string;
  minimumPayment: string;
  dueDate: string;
  creditLimit: string;
  aprPercent: string;
}

function emptyBillForm(): BillFormState {
  return {
    cardName: '',
    issuer: '',
    last4: '',
    statementMonth: currentMonthSG(),
    statementBalance: '',
    minimumPayment: '50',
    dueDate: todaySG(),
    creditLimit: '',
    aprPercent: '',
  };
}

export default function Cards() {
  const [bills, setBills] = useState<CardBill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<BillFormState>(emptyBillForm());
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [customPayId, setCustomPayId] = useState<string | null>(null);
  const [customPayAmount, setCustomPayAmount] = useState('');

  const loadBills = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listBills();
      setBills(res.bills);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load credit card bills');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBills();
  }, [loadBills]);

  const openAdd = () => {
    setEditingId(null);
    setForm(emptyBillForm());
    setShowForm(true);
  };

  const openEdit = (bill: CardBill) => {
    setEditingId(bill.id);
    setForm({
      cardName: bill.cardName,
      issuer: bill.issuer,
      last4: bill.last4,
      statementMonth: bill.statementMonth,
      statementBalance: String(bill.statementBalance),
      minimumPayment: String(bill.minimumPayment),
      dueDate: bill.dueDate,
      creditLimit: bill.creditLimit !== null ? String(bill.creditLimit) : '',
      aprPercent: bill.aprPercent !== null ? String(bill.aprPercent) : '',
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        cardName: form.cardName.trim(),
        issuer: form.issuer.trim() || 'Bank',
        last4: form.last4.trim(),
        statementMonth: form.statementMonth,
        statementBalance: Number(form.statementBalance),
        minimumPayment: Number(form.minimumPayment),
        dueDate: form.dueDate,
        creditLimit: form.creditLimit.trim() === '' ? null : Number(form.creditLimit),
        aprPercent: form.aprPercent.trim() === '' ? null : Number(form.aprPercent),
      };
      if (editingId) {
        await api.updateBill(editingId, payload);
      } else {
        await api.createBill(payload);
      }
      setShowForm(false);
      setEditingId(null);
      await loadBills();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save credit card bill');
    } finally {
      setSaving(false);
    }
  };

  const handlePayment = async (
    billId: string,
    mode: 'full' | 'minimum' | 'custom',
    amount?: number
  ) => {
    setBusyId(billId);
    setError(null);
    try {
      await api.recordBillPayment(billId, { mode, amount });
      setCustomPayId(null);
      setCustomPayAmount('');
      await loadBills();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (bill: CardBill) => {
    if (!window.confirm(`Delete statement for ${bill.cardName} (•••• ${bill.last4})?`)) return;
    setBusyId(bill.id);
    try {
      await api.deleteBill(bill.id);
      await loadBills();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete bill');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Credit cards</h1>
          <span className="text-xs font-medium text-slate-400">Last 4 digits only</span>
        </div>
        <button
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors self-start sm:self-auto"
        >
          <Plus className="h-3.5 w-3.5" />
          Add card bill
        </button>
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
              {editingId ? 'Edit card bill' : 'New credit card bill'}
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
              <label className="block text-xs font-medium text-slate-600 mb-1">Card name</label>
              <input
                required
                value={form.cardName}
                onChange={(e) => setForm({ ...form, cardName: e.target.value })}
                placeholder="Everyday Card"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Issuer</label>
              <input
                required
                value={form.issuer}
                onChange={(e) => setForm({ ...form, issuer: e.target.value })}
                placeholder="Merlion Bank"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Last 4 digits</label>
              <input
                required
                pattern="\d{4}"
                maxLength={4}
                value={form.last4}
                onChange={(e) =>
                  setForm({ ...form, last4: e.target.value.replace(/\D/g, '').slice(0, 4) })
                }
                placeholder="4417"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Statement month
              </label>
              <input
                required
                type="month"
                value={form.statementMonth}
                onChange={(e) => setForm({ ...form, statementMonth: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Statement balance (SGD)
              </label>
              <input
                required
                type="number"
                step="0.01"
                min="0"
                value={form.statementBalance}
                onChange={(e) => setForm({ ...form, statementBalance: e.target.value })}
                placeholder="684.20"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Minimum payment (SGD)
              </label>
              <input
                required
                type="number"
                step="0.01"
                min="0"
                value={form.minimumPayment}
                onChange={(e) => setForm({ ...form, minimumPayment: e.target.value })}
                placeholder="50.00"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Due date</label>
              <input
                required
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Credit limit (optional)
              </label>
              <input
                type="number"
                step="1"
                min="0"
                value={form.creditLimit}
                onChange={(e) => setForm({ ...form, creditLimit: e.target.value })}
                placeholder="5000"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                APR % (optional)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={form.aprPercent}
                onChange={(e) => setForm({ ...form, aprPercent: e.target.value })}
                placeholder="27.9"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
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
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Save bill'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="h-36 rounded-xl border border-slate-200/80 bg-white animate-pulse" />
      ) : bills.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <CreditCard className="h-6 w-6 text-slate-300 mx-auto" />
          <div className="text-sm font-semibold text-slate-800">No credit card bills</div>
          <p className="text-xs text-slate-500">Add a statement manually or upload a screenshot.</p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {bills.map((bill) => {
            const rem = remainingCardAmounts(bill);
            const carriedIfMin = Math.max(0, roundCents(bill.statementBalance - bill.minimumPayment));
            const monthlyInterestEstimate =
              bill.aprPercent !== null && bill.aprPercent > 0 && rem.full > 0
                ? roundCents((carriedIfMin * (bill.aprPercent / 100)) / 12)
                : null;

            return (
              <div
                key={bill.id}
                className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-slate-900">
                        {bill.cardName}{' '}
                        <span className="font-normal text-slate-400 tabular-nums">
                          •••• {bill.last4}
                        </span>
                      </h2>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          bill.status === 'paid_full'
                            ? 'bg-emerald-50 text-emerald-700'
                            : bill.status === 'paid_minimum'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {bill.status === 'paid_full'
                          ? 'Paid in full'
                          : bill.status === 'paid_minimum'
                            ? 'Min paid'
                            : 'Unpaid'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {bill.issuer} · {formatMonthSG(bill.statementMonth)} · Due{' '}
                      <strong className="text-slate-700">{formatDateSG(bill.dueDate)}</strong>
                    </p>
                  </div>

                  <div className="text-left sm:text-right">
                    <div className="text-2xl font-semibold text-slate-900 tabular-nums">
                      {formatSGD(rem.full)}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      Balance {formatSGD(bill.statementBalance)} · Min {formatSGD(bill.minimumPayment)}
                    </div>
                  </div>
                </div>

                {rem.full > 0 && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 border border-amber-200/80 px-2.5 py-1 text-[11px] font-medium text-amber-800">
                      <AlertTriangle className="h-3 w-3" />
                      Pay in full to avoid interest
                    </span>
                    {monthlyInterestEstimate !== null && (
                      <span className="text-xs text-slate-500">
                        Est. 1-mo interest if minimum only ({bill.aprPercent}% APR):{' '}
                        <strong className="tabular-nums text-slate-800">
                          {formatSGD(monthlyInterestEstimate)}
                        </strong>
                      </span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                  {rem.full > 0 && (
                    <>
                      <button
                        onClick={() => void handlePayment(bill.id, 'full')}
                        disabled={busyId === bill.id}
                        className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Pay full ({formatSGD(rem.full)})
                      </button>
                      {bill.status === 'unpaid' && rem.minimum > 0 && (
                        <button
                          onClick={() => void handlePayment(bill.id, 'minimum')}
                          disabled={busyId === bill.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                        >
                          Pay min ({formatSGD(rem.minimum)})
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setCustomPayId(customPayId === bill.id ? null : bill.id);
                          setCustomPayAmount('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        Custom
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => openEdit(bill)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    onClick={() => void handleDelete(bill)}
                    disabled={busyId === bill.id}
                    className="ml-auto inline-flex items-center rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                    title="Delete bill"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {customPayId === bill.id && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={rem.full}
                      value={customPayAmount}
                      onChange={(e) => setCustomPayAmount(e.target.value)}
                      placeholder="Amount (SGD)"
                      className="w-40 rounded-lg border border-slate-300 px-3 py-1.5 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
                    />
                    <button
                      onClick={() =>
                        void handlePayment(bill.id, 'custom', Number(customPayAmount))
                      }
                      disabled={
                        !customPayAmount || Number(customPayAmount) <= 0 || busyId === bill.id
                      }
                      className="rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      Record
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
