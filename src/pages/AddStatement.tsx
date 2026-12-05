import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  Loader2,
  Plus,
  ScanLine,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { currentMonthSG, formatSGD, roundCents, todaySG } from '../../shared/format';
import type {
  BnplFrequency,
  BnplProvider,
  ConfidenceLevel,
  ExtractionResult,
} from '../../shared/types';
import { api } from '../lib/api';

const PROVIDERS: BnplProvider[] = ['Atome', 'Grab PayLater', 'SPayLater', 'Other'];

interface EditableBnplRow {
  provider: BnplProvider;
  merchant: string;
  totalAmount: string;
  instalmentAmount: string;
  instalmentsTotal: string;
  instalmentsPaid: string;
  frequency: BnplFrequency;
  nextDueDate: string;
  confidence: ConfidenceLevel;
  missingFields: Set<string>;
}

interface EditableCardBill {
  cardName: string;
  issuer: string;
  last4: string;
  statementMonth: string;
  statementBalance: string;
  minimumPayment: string;
  dueDate: string;
  creditLimit: string;
  confidence: ConfidenceLevel;
  missingFields: Set<string>;
}

export default function AddStatement() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<'screenshot' | 'manual_bnpl' | 'manual_card'>('screenshot');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [extraction, setExtraction] = useState<ExtractionResult | null>(null);
  const [bnplRows, setBnplRows] = useState<EditableBnplRow[]>([]);
  const [cardDraft, setCardDraft] = useState<EditableCardBill | null>(null);

  // Manual quick-add states
  const [manualPlan, setManualPlan] = useState({
    provider: 'Atome' as BnplProvider,
    merchant: '',
    totalAmount: '',
    instalmentAmount: '',
    instalmentsTotal: '3',
    instalmentsPaid: '0',
    frequency: 'monthly' as BnplFrequency,
    nextDueDate: todaySG(),
    notes: '',
  });
  const [manualCard, setManualCard] = useState({
    cardName: '',
    issuer: '',
    last4: '',
    statementMonth: currentMonthSG(),
    statementBalance: '',
    minimumPayment: '50',
    dueDate: todaySG(),
    creditLimit: '',
    aprPercent: '',
  });

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const runExtraction = useCallback(async (file: File) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Only PNG, JPEG, or WebP screenshots are supported.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('Image is larger than 8 MB. Please crop or compress it first.');
      return;
    }

    setError(null);
    setSuccessMsg(null);
    setExtraction(null);
    setBnplRows([]);
    setCardDraft(null);
    setSelectedFile(file);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });

    setExtracting(true);
    try {
      const res = await api.extractStatement(file);
      setExtraction(res);

      if (res.kind === 'bnpl_statement' && res.bnplPlans) {
        setBnplRows(
          res.bnplPlans.map((p) => {
            const missing = new Set<string>();
            if (!p.provider) missing.add('provider');
            if (!p.merchant) missing.add('merchant');
            if (p.totalAmount === null) missing.add('totalAmount');
            if (p.instalmentAmount === null) missing.add('instalmentAmount');
            if (p.instalmentsTotal === null) missing.add('instalmentsTotal');
            if (p.instalmentsPaid === null) missing.add('instalmentsPaid');
            if (!p.nextDueDate) missing.add('nextDueDate');

            const total = p.totalAmount ?? (p.instalmentAmount && p.instalmentsTotal ? roundCents(p.instalmentAmount * p.instalmentsTotal) : null);
            const per = p.instalmentAmount ?? (total && p.instalmentsTotal ? roundCents(total / p.instalmentsTotal) : null);

            return {
              provider: p.provider ?? 'Other',
              merchant: p.merchant ?? '',
              totalAmount: total !== null ? String(total) : '',
              instalmentAmount: per !== null ? String(per) : '',
              instalmentsTotal: p.instalmentsTotal !== null ? String(p.instalmentsTotal) : '3',
              instalmentsPaid: p.instalmentsPaid !== null ? String(p.instalmentsPaid) : '0',
              frequency: p.frequency ?? 'monthly',
              nextDueDate: p.nextDueDate ?? todaySG(),
              confidence: p.confidence,
              missingFields: missing,
            };
          })
        );
      }

      if (res.kind === 'credit_card_statement' && res.cardStatement) {
        const c = res.cardStatement;
        const missing = new Set<string>();
        if (!c.cardName) missing.add('cardName');
        if (!c.issuer) missing.add('issuer');
        if (!c.last4) missing.add('last4');
        if (!c.statementMonth) missing.add('statementMonth');
        if (c.statementBalance === null) missing.add('statementBalance');
        if (c.minimumPayment === null) missing.add('minimumPayment');
        if (!c.dueDate) missing.add('dueDate');

        setCardDraft({
          cardName: c.cardName ?? '',
          issuer: c.issuer ?? '',
          last4: c.last4 ?? '',
          statementMonth: c.statementMonth ?? currentMonthSG(),
          statementBalance: c.statementBalance !== null ? String(c.statementBalance) : '',
          minimumPayment: c.minimumPayment !== null ? String(c.minimumPayment) : '',
          dueDate: c.dueDate ?? todaySG(),
          creditLimit: c.creditLimit !== null ? String(c.creditLimit) : '',
          confidence: c.confidence,
          missingFields: missing,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that screenshot – try a sharper one");
    } finally {
      setExtracting(false);
    }
  }, []);

  // Global Ctrl+V / Cmd+V paste listener when on screenshot tab
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (tab !== 'screenshot') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void runExtraction(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [tab, runExtraction]);

  const handleSaveConfirmedBnpl = async () => {
    if (bnplRows.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      for (const row of bnplRows) {
        await api.createPlan({
          provider: row.provider,
          merchant: row.merchant.trim(),
          totalAmount: Number(row.totalAmount),
          instalmentAmount: Number(row.instalmentAmount),
          instalmentsTotal: Number(row.instalmentsTotal),
          instalmentsPaid: Number(row.instalmentsPaid),
          frequency: row.frequency,
          nextDueDate: row.nextDueDate,
        });
      }
      setSuccessMsg(`Saved ${bnplRows.length} BNPL ${bnplRows.length === 1 ? 'plan' : 'plans'}. Screenshot was discarded.`);
      setExtraction(null);
      setBnplRows([]);
      setSelectedFile(null);
      setPreviewUrl(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save plans — check all highlighted fields');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveConfirmedCard = async () => {
    if (!cardDraft) return;
    setSaving(true);
    setError(null);
    try {
      await api.createBill({
        cardName: cardDraft.cardName.trim(),
        issuer: cardDraft.issuer.trim() || 'Bank',
        last4: cardDraft.last4.trim(),
        statementMonth: cardDraft.statementMonth,
        statementBalance: Number(cardDraft.statementBalance),
        minimumPayment: Number(cardDraft.minimumPayment),
        dueDate: cardDraft.dueDate,
        creditLimit: cardDraft.creditLimit.trim() === '' ? null : Number(cardDraft.creditLimit),
      });
      setSuccessMsg('Saved credit card bill. Screenshot was discarded.');
      setExtraction(null);
      setCardDraft(null);
      setSelectedFile(null);
      setPreviewUrl(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save credit card bill — check all fields');
    } finally {
      setSaving(false);
    }
  };

  const handleManualPlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await api.createPlan({
        provider: manualPlan.provider,
        merchant: manualPlan.merchant.trim(),
        totalAmount: Number(manualPlan.totalAmount),
        instalmentAmount: Number(manualPlan.instalmentAmount),
        instalmentsTotal: Number(manualPlan.instalmentsTotal),
        instalmentsPaid: Number(manualPlan.instalmentsPaid),
        frequency: manualPlan.frequency,
        nextDueDate: manualPlan.nextDueDate,
        notes: manualPlan.notes.trim(),
      });
      setSuccessMsg('BNPL plan added.');
      setManualPlan({
        provider: 'Atome',
        merchant: '',
        totalAmount: '',
        instalmentAmount: '',
        instalmentsTotal: '3',
        instalmentsPaid: '0',
        frequency: 'monthly',
        nextDueDate: todaySG(),
        notes: '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add plan');
    } finally {
      setSaving(false);
    }
  };

  const handleManualCardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await api.createBill({
        cardName: manualCard.cardName.trim(),
        issuer: manualCard.issuer.trim() || 'Bank',
        last4: manualCard.last4.trim(),
        statementMonth: manualCard.statementMonth,
        statementBalance: Number(manualCard.statementBalance),
        minimumPayment: Number(manualCard.minimumPayment),
        dueDate: manualCard.dueDate,
        creditLimit: manualCard.creditLimit.trim() === '' ? null : Number(manualCard.creditLimit),
        aprPercent: manualCard.aprPercent.trim() === '' ? null : Number(manualCard.aprPercent),
      });
      setSuccessMsg('Credit card bill added.');
      setManualCard({
        cardName: '',
        issuer: '',
        last4: '',
        statementMonth: currentMonthSG(),
        statementBalance: '',
        minimumPayment: '50',
        dueDate: todaySG(),
        creditLimit: '',
        aprPercent: '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add credit card bill');
    } finally {
      setSaving(false);
    }
  };

  const highlightClass = (confidence: ConfidenceLevel, missing: Set<string>, field: string) =>
    confidence === 'low' || missing.has(field)
      ? 'border-amber-400 bg-amber-50/70 focus:border-amber-500'
      : 'border-slate-300 bg-white';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Add statement</h1>
        <p className="text-sm text-slate-500">
          Paste or upload a BNPL or credit card screenshot — Gemini extracts the numbers, you
          confirm before saving. Screenshots are never stored.
        </p>
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
        {[
          { id: 'screenshot', label: 'Screenshot reader' },
          { id: 'manual_bnpl', label: 'Add BNPL manually' },
          { id: 'manual_card', label: 'Add Card manually' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setTab(t.id as typeof tab);
              setError(null);
            }}
            className={`rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors ${
              tab === t.id ? 'bg-teal-600 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {successMsg}
          </span>
          <div className="flex gap-3 text-xs font-semibold">
            <Link to="/" className="underline">
              View Dashboard
            </Link>
            <Link to="/plans" className="underline">
              BNPL Plans
            </Link>
            <Link to="/cards" className="underline">
              Credit Cards
            </Link>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {tab === 'screenshot' && (
        <div className="space-y-6">
          {/* Upload / Paste Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void runExtraction(file);
            }}
            className={`rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
              dragActive
                ? 'border-teal-500 bg-teal-50/70'
                : 'border-slate-300 bg-white hover:border-teal-400'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void runExtraction(f);
                e.target.value = '';
              }}
            />

            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
              {extracting ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <ScanLine className="h-6 w-6" />
              )}
            </div>

            <h2 className="mt-3 text-base font-semibold text-slate-900">
              {extracting
                ? 'Reading screenshot with Gemini...'
                : 'Paste screenshot (Ctrl+V / Cmd+V), drag & drop, or choose an image'}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Supports Atome, Grab PayLater, SPayLater, bank card e-statements, or checkout pages
              (PNG/JPEG/WebP, max 8 MB).
            </p>

            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                disabled={extracting}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
              >
                <Upload className="h-4 w-4" />
                Choose image
              </button>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                <ClipboardPaste className="h-3.5 w-3.5" />
                Press Ctrl+V / Cmd+V anywhere
              </span>
            </div>
          </div>

          {/* Preview + Extraction Results */}
          {(previewUrl || extraction) && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {previewUrl && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2">
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Screenshot preview (not saved)
                  </div>
                  <img
                    src={previewUrl}
                    alt="Uploaded statement preview"
                    className="w-full max-h-80 object-contain rounded-xl bg-slate-50 border border-slate-100"
                  />
                </div>
              )}

              {extraction && (
                <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900">
                      {extraction.kind === 'bnpl_statement'
                        ? 'Confirm extracted BNPL plans'
                        : extraction.kind === 'credit_card_statement'
                          ? 'Confirm extracted credit card bill'
                          : extraction.kind === 'checkout_page'
                            ? 'Checkout page detected'
                            : 'Could not recognise statement type'}
                    </h3>
                    <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800">
                      {extraction.kind.replace(/_/g, ' ')}
                    </span>
                  </div>

                  {extraction.warnings.length > 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
                      <div className="font-semibold">Please double-check:</div>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {extraction.warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* BNPL Confirm Table */}
                  {extraction.kind === 'bnpl_statement' && (
                    <div className="space-y-4">
                      <p className="text-xs text-slate-500">
                        Amber cells indicate low-confidence or missing values. Edit any cell before
                        saving.
                      </p>
                      <div className="space-y-3">
                        {bnplRows.map((row, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3"
                          >
                            <div className="flex items-center justify-between">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                  row.confidence === 'high'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : row.confidence === 'medium'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                Confidence: {row.confidence}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setBnplRows((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="text-slate-400 hover:text-rose-600 text-xs inline-flex items-center gap-1"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Remove
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">Provider</label>
                                <select
                                  value={row.provider}
                                  onChange={(e) =>
                                    setBnplRows((prev) =>
                                      prev.map((r, i) =>
                                        i === idx ? { ...r, provider: e.target.value as BnplProvider } : r
                                      )
                                    )
                                  }
                                  className={`w-full rounded-lg border px-2.5 py-1.5 text-sm ${highlightClass(row.confidence, row.missingFields, 'provider')}`}
                                >
                                  {PROVIDERS.map((p) => (
                                    <option key={p} value={p}>
                                      {p}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">Merchant</label>
                                <input
                                  value={row.merchant}
                                  onChange={(e) =>
                                    setBnplRows((prev) =>
                                      prev.map((r, i) =>
                                        i === idx ? { ...r, merchant: e.target.value } : r
                                      )
                                    )
                                  }
                                  className={`w-full rounded-lg border px-2.5 py-1.5 text-sm ${highlightClass(row.confidence, row.missingFields, 'merchant')}`}
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">Total ($)</label>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={row.totalAmount}
                                  onChange={(e) =>
                                    setBnplRows((prev) =>
                                      prev.map((r, i) =>
                                        i === idx ? { ...r, totalAmount: e.target.value } : r
                                      )
                                    )
                                  }
                                  className={`w-full rounded-lg border px-2.5 py-1.5 text-sm ${highlightClass(row.confidence, row.missingFields, 'totalAmount')}`}
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">Per inst ($)</label>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={row.instalmentAmount}
                                  onChange={(e) =>
                                    setBnplRows((prev) =>
                                      prev.map((r, i) =>
                                        i === idx ? { ...r, instalmentAmount: e.target.value } : r
                                      )
                                    )
                                  }
                                  className={`w-full rounded-lg border px-2.5 py-1.5 text-sm ${highlightClass(row.confidence, row.missingFields, 'instalmentAmount')}`}
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">Total inst</label>
                                <input
                                  type="number"
                                  min="1"
                                  value={row.instalmentsTotal}
                                  onChange={(e) =>
                                    setBnplRows((prev) =>
                                      prev.map((r, i) =>
                                        i === idx ? { ...r, instalmentsTotal: e.target.value } : r
                                      )
                                    )
                                  }
                                  className={`w-full rounded-lg border px-2.5 py-1.5 text-sm ${highlightClass(row.confidence, row.missingFields, 'instalmentsTotal')}`}
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">Paid inst</label>
                                <input
                                  type="number"
                                  min="0"
                                  value={row.instalmentsPaid}
                                  onChange={(e) =>
                                    setBnplRows((prev) =>
                                      prev.map((r, i) =>
                                        i === idx ? { ...r, instalmentsPaid: e.target.value } : r
                                      )
                                    )
                                  }
                                  className={`w-full rounded-lg border px-2.5 py-1.5 text-sm ${highlightClass(row.confidence, row.missingFields, 'instalmentsPaid')}`}
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">Frequency</label>
                                <select
                                  value={row.frequency}
                                  onChange={(e) =>
                                    setBnplRows((prev) =>
                                      prev.map((r, i) =>
                                        i === idx ? { ...r, frequency: e.target.value as BnplFrequency } : r
                                      )
                                    )
                                  }
                                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                                >
                                  <option value="monthly">Monthly</option>
                                  <option value="biweekly">Biweekly</option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">Next due</label>
                                <input
                                  type="date"
                                  value={row.nextDueDate}
                                  onChange={(e) =>
                                    setBnplRows((prev) =>
                                      prev.map((r, i) =>
                                        i === idx ? { ...r, nextDueDate: e.target.value } : r
                                      )
                                    )
                                  }
                                  className={`w-full rounded-lg border px-2.5 py-1.5 text-sm ${highlightClass(row.confidence, row.missingFields, 'nextDueDate')}`}
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                        <button
                          type="button"
                          onClick={() =>
                            setBnplRows((prev) => [
                              ...prev,
                              {
                                provider: 'Other',
                                merchant: '',
                                totalAmount: '',
                                instalmentAmount: '',
                                instalmentsTotal: '3',
                                instalmentsPaid: '0',
                                frequency: 'monthly',
                                nextDueDate: todaySG(),
                                confidence: 'medium',
                                missingFields: new Set(['merchant', 'totalAmount']),
                              },
                            ])
                          }
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Plus className="h-3.5 w-3.5" /> Add row
                        </button>
                        <button
                          type="button"
                          disabled={saving || bnplRows.length === 0}
                          onClick={() => void handleSaveConfirmedBnpl()}
                          className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          {saving ? 'Saving...' : `Confirm & save (${bnplRows.length})`}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Credit Card Confirm Form */}
                  {extraction.kind === 'credit_card_statement' && cardDraft && (
                    <div className="space-y-4">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            cardDraft.confidence === 'high'
                              ? 'bg-emerald-100 text-emerald-800'
                              : cardDraft.confidence === 'medium'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          Confidence: {cardDraft.confidence}
                        </span>
                        <span className="text-xs text-slate-500">
                          Only last 4 card digits are saved.
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">Card name</label>
                          <input
                            value={cardDraft.cardName}
                            onChange={(e) => setCardDraft({ ...cardDraft, cardName: e.target.value })}
                            className={`w-full rounded-lg border px-3 py-2 text-sm ${highlightClass(cardDraft.confidence, cardDraft.missingFields, 'cardName')}`}
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">Issuer</label>
                          <input
                            value={cardDraft.issuer}
                            onChange={(e) => setCardDraft({ ...cardDraft, issuer: e.target.value })}
                            className={`w-full rounded-lg border px-3 py-2 text-sm ${highlightClass(cardDraft.confidence, cardDraft.missingFields, 'issuer')}`}
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">Last 4 digits</label>
                          <input
                            maxLength={4}
                            value={cardDraft.last4}
                            onChange={(e) =>
                              setCardDraft({
                                ...cardDraft,
                                last4: e.target.value.replace(/\D/g, '').slice(0, 4),
                              })
                            }
                            className={`w-full rounded-lg border px-3 py-2 text-sm tabular-nums ${highlightClass(cardDraft.confidence, cardDraft.missingFields, 'last4')}`}
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">Statement month</label>
                          <input
                            type="month"
                            value={cardDraft.statementMonth}
                            onChange={(e) =>
                              setCardDraft({ ...cardDraft, statementMonth: e.target.value })
                            }
                            className={`w-full rounded-lg border px-3 py-2 text-sm ${highlightClass(cardDraft.confidence, cardDraft.missingFields, 'statementMonth')}`}
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">
                            Statement balance ($)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={cardDraft.statementBalance}
                            onChange={(e) =>
                              setCardDraft({ ...cardDraft, statementBalance: e.target.value })
                            }
                            className={`w-full rounded-lg border px-3 py-2 text-sm ${highlightClass(cardDraft.confidence, cardDraft.missingFields, 'statementBalance')}`}
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">
                            Minimum payment ($)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={cardDraft.minimumPayment}
                            onChange={(e) =>
                              setCardDraft({ ...cardDraft, minimumPayment: e.target.value })
                            }
                            className={`w-full rounded-lg border px-3 py-2 text-sm ${highlightClass(cardDraft.confidence, cardDraft.missingFields, 'minimumPayment')}`}
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">Due date</label>
                          <input
                            type="date"
                            value={cardDraft.dueDate}
                            onChange={(e) => setCardDraft({ ...cardDraft, dueDate: e.target.value })}
                            className={`w-full rounded-lg border px-3 py-2 text-sm ${highlightClass(cardDraft.confidence, cardDraft.missingFields, 'dueDate')}`}
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">
                            Credit limit (optional)
                          </label>
                          <input
                            type="number"
                            step="1"
                            value={cardDraft.creditLimit}
                            onChange={(e) =>
                              setCardDraft({ ...cardDraft, creditLimit: e.target.value })
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end pt-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveConfirmedCard()}
                          className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          {saving ? 'Saving...' : 'Confirm & save card bill'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Checkout Page -> Handoff to Checkout Guardian */}
                  {extraction.kind === 'checkout_page' && extraction.checkoutPage && (
                    <div className="space-y-4">
                      <p className="text-sm text-slate-600">
                        This looks like a shopping checkout screen, so we won’t save it as a debt
                        yet. Ask <strong>Checkout Guardian</strong> how it affects your monthly
                        total first!
                      </p>
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-sm">
                        <div>
                          <span className="text-slate-500">Item:</span>{' '}
                          <strong>{extraction.checkoutPage.itemSummary || 'Detected item'}</strong>
                          {extraction.checkoutPage.merchant ? ` · ${extraction.checkoutPage.merchant}` : ''}
                        </div>
                        <div>
                          <span className="text-slate-500">Price:</span>{' '}
                          <strong className="tabular-nums">
                            {extraction.checkoutPage.price !== null
                              ? formatSGD(extraction.checkoutPage.price)
                              : 'Not detected'}
                          </strong>
                        </div>
                        {extraction.checkoutPage.paymentOptions.length > 0 && (
                          <div>
                            <span className="text-slate-500">Payment options:</span>
                            <ul className="list-disc pl-5 mt-1 text-xs text-slate-700">
                              {extraction.checkoutPage.paymentOptions.map((opt, idx) => (
                                <li key={idx}>
                                  {opt.label}
                                  {opt.instalments ? ` (${opt.instalments} instalments)` : ''}
                                  {opt.fee ? ` · Fee ${formatSGD(opt.fee)}` : ''}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          navigate('/guardian', {
                            state: {
                              checkoutPage: extraction.checkoutPage,
                              checkoutFile: selectedFile,
                            },
                          })
                        }
                        className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        Ask Checkout Guardian about this
                      </button>
                    </div>
                  )}

                  {extraction.kind === 'unknown' && (
                    <p className="text-sm text-slate-600">
                      This screenshot doesn’t look like a BNPL statement, credit card bill, or
                      checkout page. Try cropping closer to the amounts and due dates, or add it
                      manually using the tabs above.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Sample mock pages */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <div className="text-sm font-semibold text-slate-900">
              Try with sample demo screenshots
            </div>
            <p className="text-xs text-slate-500">
              Open any synthetic mock page below in a new tab, take a quick screenshot (Win+Shift+S
              or Cmd+Shift+4), then press Ctrl+V / Cmd+V here!
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                { href: '/demo/mock-bnpl-1.html', label: 'Mock BNPL 1 (Atome)' },
                { href: '/demo/mock-bnpl-2.html', label: 'Mock BNPL 2 (Grab PayLater)' },
                { href: '/demo/mock-bnpl-3.html', label: 'Mock BNPL 3 (SPayLater)' },
                { href: '/demo/mock-credit-card.html', label: 'Mock Credit Card' },
                { href: '/demo/mock-checkout.html', label: 'Mock Checkout ($99.90)' },
              ].map((m) => (
                <a
                  key={m.href}
                  href={m.href}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-800 hover:border-teal-200"
                >
                  {m.label}
                  <ExternalLink className="h-3 w-3" />
                </a>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'manual_bnpl' && (
        <form
          onSubmit={(e) => void handleManualPlanSubmit(e)}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4 max-w-2xl"
        >
          <h2 className="font-semibold text-slate-900">Add BNPL plan manually</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Provider</label>
              <select
                value={manualPlan.provider}
                onChange={(e) =>
                  setManualPlan({ ...manualPlan, provider: e.target.value as BnplProvider })
                }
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
                value={manualPlan.merchant}
                onChange={(e) => setManualPlan({ ...manualPlan, merchant: e.target.value })}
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
                value={manualPlan.totalAmount}
                onChange={(e) => {
                  const t = Number(e.target.value);
                  const c = Number(manualPlan.instalmentsTotal);
                  setManualPlan({
                    ...manualPlan,
                    totalAmount: e.target.value,
                    instalmentAmount:
                      !Number.isNaN(t) && t > 0 && c >= 1 ? String(roundCents(t / c)) : manualPlan.instalmentAmount,
                  });
                }}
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
                value={manualPlan.instalmentAmount}
                onChange={(e) => setManualPlan({ ...manualPlan, instalmentAmount: e.target.value })}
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
                value={manualPlan.instalmentsTotal}
                onChange={(e) => {
                  const t = Number(manualPlan.totalAmount);
                  const c = Number(e.target.value);
                  setManualPlan({
                    ...manualPlan,
                    instalmentsTotal: e.target.value,
                    instalmentAmount:
                      !Number.isNaN(t) && t > 0 && c >= 1 ? String(roundCents(t / c)) : manualPlan.instalmentAmount,
                  });
                }}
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
                value={manualPlan.instalmentsPaid}
                onChange={(e) => setManualPlan({ ...manualPlan, instalmentsPaid: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Frequency</label>
              <select
                value={manualPlan.frequency}
                onChange={(e) =>
                  setManualPlan({ ...manualPlan, frequency: e.target.value as BnplFrequency })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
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
                value={manualPlan.nextDueDate}
                onChange={(e) => setManualPlan({ ...manualPlan, nextDueDate: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save BNPL plan'}
          </button>
        </form>
      )}

      {tab === 'manual_card' && (
        <form
          onSubmit={(e) => void handleManualCardSubmit(e)}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4 max-w-2xl"
        >
          <h2 className="font-semibold text-slate-900">Add credit card bill manually</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Card name</label>
              <input
                required
                value={manualCard.cardName}
                onChange={(e) => setManualCard({ ...manualCard, cardName: e.target.value })}
                placeholder="Everyday Card"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Issuer</label>
              <input
                required
                value={manualCard.issuer}
                onChange={(e) => setManualCard({ ...manualCard, issuer: e.target.value })}
                placeholder="Merlion Bank"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Last 4 digits</label>
              <input
                required
                pattern="\d{4}"
                maxLength={4}
                value={manualCard.last4}
                onChange={(e) =>
                  setManualCard({
                    ...manualCard,
                    last4: e.target.value.replace(/\D/g, '').slice(0, 4),
                  })
                }
                placeholder="4417"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Statement month
              </label>
              <input
                required
                type="month"
                value={manualCard.statementMonth}
                onChange={(e) => setManualCard({ ...manualCard, statementMonth: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Statement balance ($)
              </label>
              <input
                required
                type="number"
                step="0.01"
                min="0"
                value={manualCard.statementBalance}
                onChange={(e) => setManualCard({ ...manualCard, statementBalance: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Minimum payment ($)
              </label>
              <input
                required
                type="number"
                step="0.01"
                min="0"
                value={manualCard.minimumPayment}
                onChange={(e) => setManualCard({ ...manualCard, minimumPayment: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Due date</label>
              <input
                required
                type="date"
                value={manualCard.dueDate}
                onChange={(e) => setManualCard({ ...manualCard, dueDate: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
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
                value={manualCard.aprPercent}
                onChange={(e) => setManualCard({ ...manualCard, aprPercent: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save credit card bill'}
          </button>
        </form>
      )}
    </div>
  );
}
