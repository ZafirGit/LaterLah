import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  ClipboardPaste,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { GUARDIAN_SUGGESTED_QUESTIONS } from '../../shared/guardianTools';
import { formatSGD } from '../../shared/format';
import type { ExtractedCheckoutPage, GuardianToolExecution } from '../../shared/types';
import GuardianResultCard from '../components/GuardianResultCard';
import { api } from '../lib/api';

interface ChatTurn {
  id: string;
  role: 'user' | 'guardian';
  text: string;
  toolResults?: GuardianToolExecution[];
  hadImage?: boolean;
}

interface LocationState {
  checkoutPage?: ExtractedCheckoutPage;
  checkoutFile?: File | null;
}

export default function Guardian() {
  const location = useLocation();
  const state = (location.state as LocationState | null) ?? null;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [question, setQuestion] = useState('');
  const [checkoutFile, setCheckoutFile] = useState<File | null>(state?.checkoutFile ?? null);
  const [checkoutPreview, setCheckoutPreview] = useState<string | null>(null);
  const [checkoutSummary, setCheckoutSummary] = useState<ExtractedCheckoutPage | null>(
    state?.checkoutPage ?? null
  );
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!checkoutFile) {
      setCheckoutPreview(null);
      return;
    }
    const url = URL.createObjectURL(checkoutFile);
    setCheckoutPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [checkoutFile]);

  // Support Ctrl+V / Cmd+V checkout screenshot paste anywhere on Guardian page
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            setCheckoutFile(file);
            setError(null);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const handleAsk = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || asking) return;

    setError(null);
    setQuestion('');

    // Enrich prompt with checkout summary if we came from Add Statement without an image
    let fullPrompt = trimmed;
    if (!checkoutFile && checkoutSummary && checkoutSummary.price !== null) {
      const opts = checkoutSummary.paymentOptions.map((o) => o.label).join(', ');
      fullPrompt = `${trimmed} (Context from checkout screen: ${checkoutSummary.itemSummary || 'Item'} at ${checkoutSummary.merchant || 'merchant'}, price ${formatSGD(checkoutSummary.price)}${opts ? `, options: ${opts}` : ''})`;
    }

    const userTurn: ChatTurn = {
      id: crypto.randomUUID(),
      role: 'user',
      text: trimmed,
      hadImage: Boolean(checkoutFile),
    };
    setTurns((prev) => [...prev, userTurn]);
    setAsking(true);

    try {
      const res = await api.askGuardian(fullPrompt, checkoutFile);
      setTurns((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'guardian',
          text: res.answer,
          toolResults: res.toolResults,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout Guardian could not answer right now.');
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Checkout Guardian</h1>
            <span className="rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
              Text Mode
            </span>
          </div>
          <p className="text-sm text-slate-500">
            Paste a checkout screenshot or ask about any purchase — every number is calculated by{' '}
            <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">calc.ts</code> against your
            saved data.
          </p>
        </div>

        <a
          href="/demo/mock-checkout.html"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-teal-800 hover:border-teal-200 self-start sm:self-auto"
        >
          Open Mock Checkout ($99.90)
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      {/* Checkout Screenshot Attachment Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <ImageIcon className="h-4 w-4 text-teal-600" />
            Checkout screenshot (optional)
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setCheckoutFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {checkoutFile ? 'Change screenshot' : 'Attach screenshot'}
            </button>
            <span className="hidden sm:inline-flex items-center gap-1 text-xs text-slate-400">
              <ClipboardPaste className="h-3.5 w-3.5" /> or Ctrl+V / Cmd+V
            </span>
          </div>
        </div>

        {checkoutPreview && (
          <div className="relative inline-block">
            <img
              src={checkoutPreview}
              alt="Checkout preview"
              className="max-h-40 rounded-xl border border-slate-200 object-contain bg-slate-50"
            />
            <button
              type="button"
              onClick={() => {
                setCheckoutFile(null);
                setCheckoutSummary(null);
              }}
              className="absolute -top-2 -right-2 rounded-full bg-slate-800 text-white p-1 hover:bg-rose-600"
              title="Remove screenshot"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {!checkoutPreview && checkoutSummary && (
          <div className="flex items-center justify-between rounded-xl bg-teal-50 border border-teal-200 px-3 py-2 text-xs text-teal-900">
            <span>
              Checkout item loaded: <strong>{checkoutSummary.itemSummary}</strong> (
              {formatSGD(checkoutSummary.price)})
            </span>
            <button
              type="button"
              onClick={() => setCheckoutSummary(null)}
              className="text-teal-700 hover:text-rose-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Suggested Question Chips */}
      <div className="space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Tap a quick question
        </div>
        <div className="flex flex-wrap gap-2">
          {GUARDIAN_SUGGESTED_QUESTIONS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={asking}
              onClick={() => void handleAsk(chip)}
              className="rounded-full border border-teal-200 bg-white px-3.5 py-1.5 text-xs font-medium text-teal-900 shadow-2xs hover:bg-teal-50 transition-colors disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Conversation + Result Cards */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4 min-h-[260px] flex flex-col justify-between">
        <div className="space-y-4">
          {turns.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div className="font-semibold text-slate-800">
                Ask before you tap “Pay Later”
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Paste a screenshot of any checkout page (like the $99.90 mock earbuds) or type a
                question like “What happens if I buy $99.90 earbuds in 3 instalments?”.
              </p>
            </div>
          ) : (
            turns.map((turn) => (
              <div
                key={turn.id}
                className={`space-y-2 ${turn.role === 'user' ? 'flex flex-col items-end' : ''}`}
              >
                <div
                  className={`rounded-2xl px-4 py-3 text-sm max-w-2xl ${
                    turn.role === 'user'
                      ? 'bg-teal-600 text-white'
                      : 'bg-slate-100 text-slate-900'
                  }`}
                >
                  {turn.hadImage && (
                    <div className="text-[11px] opacity-85 mb-1">With attached checkout screenshot</div>
                  )}
                  <p className="whitespace-pre-wrap leading-relaxed">{turn.text}</p>
                </div>

                {turn.toolResults && turn.toolResults.length > 0 && (
                  <div className="w-full max-w-2xl space-y-2">
                    {turn.toolResults.map((tr, idx) => (
                      <GuardianResultCard key={idx} item={tr} />
                    ))}
                  </div>
                )}
              </div>
            ))
          )}

          {asking && (
            <div className="inline-flex items-center gap-2 rounded-2xl bg-slate-100 px-4 py-2.5 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
              Running calculations with calc.ts...
            </div>
          )}
        </div>

        {/* Input bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAsk(question);
          }}
          className="flex items-center gap-2 pt-3 border-t border-slate-100"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. What's my monthly total if I buy $99.90 earbuds in 3 instalments?"
            className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            Ask
          </button>
        </form>
      </div>
    </div>
  );
}
