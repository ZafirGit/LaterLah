import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  ClipboardPaste,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Radio,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { GUARDIAN_SUGGESTED_QUESTIONS } from '../../shared/guardianTools';
import { formatSGD } from '../../shared/format';
import type { ExtractedCheckoutPage, GuardianToolExecution } from '../../shared/types';
import GuardianResultCard from '../components/GuardianResultCard';
import { api } from '../lib/api';
import { LiveGuardianClient } from '../lib/live/LiveGuardianClient';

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

  const isMobileLikely =
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  const [mode, setMode] = useState<'live' | 'text'>(
    state?.checkoutFile || state?.checkoutPage || isMobileLikely ? 'text' : 'live'
  );
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  // --- Live Mode State ---
  const liveClientRef = useRef<LiveGuardianClient | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const [liveStatus, setLiveStatus] = useState<'disconnected' | 'connecting' | 'connected'>(
    'disconnected'
  );
  const [micMuted, setMicMuted] = useState(false);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [proactivePreview, setProactivePreview] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState<
    Array<{ id: string; speaker: 'You' | 'Guardian'; text: string }>
  >([]);
  const [liveToolCards, setLiveToolCards] = useState<GuardianToolExecution[]>([]);

  // --- Text Mode State ---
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

  // Cleanup Live session on unmount
  useEffect(() => {
    return () => {
      liveClientRef.current?.disconnect();
    };
  }, []);

  // Attach shared tab stream to preview video
  useEffect(() => {
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = screenStream;
    }
  }, [screenStream]);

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
            setMode('text');
            setError(null);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const appendLiveTranscript = (speaker: 'You' | 'Guardian', chunk: string) => {
    if (!chunk.trim()) return;
    setLiveTranscript((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        return [...prev.slice(0, -1), { ...last, text: `${last.text}${chunk}` }];
      }
      return [...prev, { id: crypto.randomUUID(), speaker, text: chunk.trimStart() }];
    });
  };

  const handleStartLive = async () => {
    setError(null);
    setFallbackNotice(null);
    setMicMuted(false);

    const client = new LiveGuardianClient({
      onStatusChange: (status) => setLiveStatus(status),
      onUserTranscript: (text) => appendLiveTranscript('You', text),
      onGuardianTranscript: (text) => appendLiveTranscript('Guardian', text),
      onToolExecution: (exec) => {
        setLiveToolCards((prev) => [exec, ...prev]);
      },
      onScreenStream: (stream) => setScreenStream(stream),
      onError: (msg) => {
        setFallbackNotice(msg);
        setMode('text');
      },
    });
    liveClientRef.current = client;

    try {
      await client.connect({ proactive: proactivePreview });
    } catch {
      // onError already triggered friendly fallback to Text mode
    }
  };

  const handleStopLive = () => {
    liveClientRef.current?.disconnect();
    liveClientRef.current = null;
    setLiveStatus('disconnected');
    setScreenStream(null);
  };

  const handleToggleMute = () => {
    const next = !micMuted;
    setMicMuted(next);
    liveClientRef.current?.setMicMuted(next);
  };

  const handleToggleShareTab = async () => {
    if (!liveClientRef.current) return;
    if (screenStream) {
      liveClientRef.current.stopTabShare();
      return;
    }
    try {
      await liveClientRef.current.startTabShare(proactivePreview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not share checkout tab.');
    }
  };

  const handleAskText = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || asking) return;

    setError(null);
    setQuestion('');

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

  const handleChipClick = (chip: string) => {
    if (mode === 'live' && liveStatus === 'connected' && liveClientRef.current) {
      appendLiveTranscript('You', chip);
      liveClientRef.current.sendTextPrompt(chip);
      return;
    }
    if (mode === 'live' && liveStatus !== 'connected') {
      setMode('text');
    }
    void handleAskText(chip);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Checkout Guardian</h1>
          <p className="text-sm text-slate-500">
            Ask “what happens if I buy this?” before tapping checkout. Every number is computed by{' '}
            <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">calc.ts</code>.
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

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setMode('live')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors ${
              mode === 'live' ? 'bg-teal-600 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Radio className="h-4 w-4" />
            Live Voice + Tab (Desktop Chrome)
          </button>
          <button
            type="button"
            onClick={() => {
              if (liveStatus !== 'disconnected') handleStopLive();
              setMode('text');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors ${
              mode === 'text' ? 'bg-teal-600 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            Text + Screenshot Mode
          </button>
        </div>

        {mode === 'live' && liveStatus === 'disconnected' && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={proactivePreview}
              onChange={(e) => setProactivePreview(e.target.checked)}
              className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
            />
            <span>
              Speak up when I reach checkout{' '}
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                Preview
              </span>
            </span>
          </label>
        )}
      </div>

      {fallbackNotice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{fallbackNotice}</span>
          </div>
          <button onClick={() => setFallbackNotice(null)} className="text-amber-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* LIVE VOICE + TAB SHARE MODE */}
      {mode === 'live' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                    liveStatus === 'connected'
                      ? 'bg-emerald-100 text-emerald-700'
                      : liveStatus === 'connecting'
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-teal-50 text-teal-700'
                  }`}
                >
                  {liveStatus === 'connecting' ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : (
                    <Mic className="h-6 w-6" />
                  )}
                </div>
                <div>
                  <div className="font-bold text-slate-900">
                    {liveStatus === 'connected'
                      ? 'Checkout Guardian is listening'
                      : liveStatus === 'connecting'
                        ? 'Connecting to Gemini 4 Live...'
                        : 'Start real-time voice Checkout Guardian'}
                  </div>
                  <p className="text-xs text-slate-500">
                    {liveStatus === 'connected'
                      ? 'Speak naturally or share your checkout tab so Guardian can read prices directly.'
                      : 'Uses a single-use ephemeral token — your API key never touches the browser.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {liveStatus === 'disconnected' ? (
                  <button
                    type="button"
                    onClick={() => void handleStartLive()}
                    className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-teal-700"
                  >
                    <Sparkles className="h-4 w-4" />
                    Start Guardian
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleMute}
                      disabled={liveStatus !== 'connected'}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                        micMuted
                          ? 'border-amber-300 bg-amber-50 text-amber-800'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {micMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      {micMuted ? 'Unmute mic' : 'Mute mic'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleShareTab()}
                      disabled={liveStatus !== 'connected'}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                        screenStream
                          ? 'border-teal-300 bg-teal-50 text-teal-800'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {screenStream ? (
                        <MonitorOff className="h-4 w-4" />
                      ) : (
                        <Monitor className="h-4 w-4" />
                      )}
                      {screenStream ? 'Stop sharing' : 'Share checkout tab'}
                    </button>
                    <button
                      type="button"
                      onClick={handleStopLive}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                      <PhoneOff className="h-4 w-4" />
                      End
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Shared checkout tab preview */}
            {screenStream && (
              <div className="rounded-xl border border-teal-200 bg-slate-900 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs text-teal-200">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                    Sharing checkout tab (1 fps JPEG)
                  </span>
                  <button
                    type="button"
                    onClick={() => liveClientRef.current?.stopTabShare()}
                    className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
                  >
                    Stop sharing
                  </button>
                </div>
                <video
                  ref={previewVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="max-h-48 w-full object-contain rounded-lg bg-black"
                />
              </div>
            )}

            {/* Live Result Cards (rendered immediately on tool calls) */}
            {liveToolCards.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Verified calculations from calc.ts
                </div>
                <div className="space-y-2">
                  {liveToolCards.map((tr, idx) => (
                    <GuardianResultCard key={idx} item={tr} />
                  ))}
                </div>
              </div>
            )}

            {/* Live Transcript */}
            {liveTranscript.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Live transcript
                </div>
                <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                  {liveTranscript.map((entry) => (
                    <div
                      key={entry.id}
                      className={`text-sm rounded-xl px-3.5 py-2 ${
                        entry.speaker === 'You'
                          ? 'bg-teal-50 text-teal-950 ml-8'
                          : 'bg-slate-100 text-slate-900 mr-8'
                      }`}
                    >
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                        {entry.speaker}
                      </span>
                      {entry.text}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TEXT + SCREENSHOT MODE */}
      {mode === 'text' && (
        <div className="space-y-5">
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
                    Paste a screenshot of any checkout page (like the $99.90 mock earbuds) or tap a
                    question chip below.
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
                        <div className="text-[11px] opacity-85 mb-1">
                          With attached checkout screenshot
                        </div>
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

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAskText(question);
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
      )}

      {/* Suggested Question Chips (work in both Live and Text mode!) */}
      <div className="space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Suggested questions
        </div>
        <div className="flex flex-wrap gap-2">
          {GUARDIAN_SUGGESTED_QUESTIONS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={asking}
              onClick={() => handleChipClick(chip)}
              className="rounded-full border border-teal-200 bg-white px-3.5 py-1.5 text-xs font-medium text-teal-900 shadow-2xs hover:bg-teal-50 transition-colors disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
