import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Send,
  ShieldCheck,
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

  // Live mode state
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

  // Text mode state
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
    return () => {
      liveClientRef.current?.disconnect();
    };
  }, []);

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
      // onError triggers automatic fallback to Text mode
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
      setError(
        err instanceof Error ? err.message : 'Checkout Guardian could not answer right now.'
      );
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
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Checkout Guardian
          </h1>
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => setMode('live')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                mode === 'live' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              Live
            </button>
            <button
              type="button"
              onClick={() => {
                if (liveStatus !== 'disconnected') handleStopLive();
                setMode('text');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                mode === 'text' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Text
            </button>
          </div>
        </div>

        <a
          href="/demo/mock-checkout.html"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors self-start sm:self-auto"
        >
          Mock checkout ($99.90)
          <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
        </a>
      </div>

      {fallbackNotice && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{fallbackNotice}</span>
          </div>
          <button onClick={() => setFallbackNotice(null)} className="text-amber-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* LIVE VOICE + TAB SHARE */}
      {mode === 'live' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-2xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div
                  className={`relative flex h-11 w-11 items-center justify-center rounded-xl shrink-0 ${
                    liveStatus === 'connected'
                      ? 'bg-teal-700 text-white'
                      : liveStatus === 'connecting'
                        ? 'bg-amber-50 text-amber-700 border border-amber-200'
                        : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {liveStatus === 'connected' && (
                    <span className="absolute -top-1 -right-1 flex h-3 w-3">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500 border-2 border-white" />
                    </span>
                  )}
                  {liveStatus === 'connecting' ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Mic className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {liveStatus === 'connected'
                      ? 'Listening live'
                      : liveStatus === 'connecting'
                        ? 'Connecting…'
                        : 'Voice + checkout tab assistant'}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {liveStatus === 'connected'
                      ? screenStream
                        ? 'Mic active · Reading shared checkout tab'
                        : 'Mic active · Share a checkout tab to inspect prices'
                      : 'Speak and share your checkout tab on desktop Chrome'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {liveStatus === 'disconnected' ? (
                  <button
                    type="button"
                    onClick={() => void handleStartLive()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
                  >
                    <Mic className="h-3.5 w-3.5" />
                    Start Guardian
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleMute}
                      disabled={liveStatus !== 'connected'}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                        micMuted
                          ? 'border-amber-300 bg-amber-50 text-amber-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {micMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                      {micMuted ? 'Unmute' : 'Mute'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleShareTab()}
                      disabled={liveStatus !== 'connected'}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                        screenStream
                          ? 'border-teal-300 bg-teal-50 text-teal-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {screenStream ? (
                        <MonitorOff className="h-3.5 w-3.5" />
                      ) : (
                        <Monitor className="h-3.5 w-3.5" />
                      )}
                      {screenStream ? 'Stop sharing' : 'Share checkout tab'}
                    </button>
                    <button
                      type="button"
                      onClick={handleStopLive}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition-colors"
                    >
                      <PhoneOff className="h-3.5 w-3.5" />
                      End
                    </button>
                  </>
                )}
              </div>
            </div>

            {liveStatus === 'disconnected' && (
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-4">
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={proactivePreview}
                    onChange={(e) => setProactivePreview(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>Speak up when I reach checkout</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                    Preview
                  </span>
                </label>
              </div>
            )}

            {/* Shared checkout tab preview */}
            {screenStream && (
              <div className="rounded-lg border border-slate-200 bg-slate-950 overflow-hidden">
                <div className="flex items-center justify-between px-3 py-2 bg-slate-900 text-xs text-slate-200">
                  <span className="inline-flex items-center gap-2 font-medium">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                    Shared checkout tab
                  </span>
                  <button
                    type="button"
                    onClick={() => liveClientRef.current?.stopTabShare()}
                    className="text-[11px] font-semibold text-slate-300 hover:text-white"
                  >
                    Stop sharing
                  </button>
                </div>
                <video
                  ref={previewVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="max-h-56 w-full object-contain bg-black"
                />
              </div>
            )}

            {/* Live verified cards + transcript */}
            {(liveToolCards.length > 0 || liveTranscript.length > 0) && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
                <div className="space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Calculations
                  </div>
                  {liveToolCards.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-200 p-4 text-xs text-slate-400">
                      Numbers appear here when Guardian runs a check.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {liveToolCards.map((tr, idx) => (
                        <GuardianResultCard key={idx} item={tr} />
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Transcript
                  </div>
                  <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                    {liveTranscript.map((entry) => (
                      <div
                        key={entry.id}
                        className={`text-xs leading-relaxed rounded-lg px-3.5 py-2.5 ${
                          entry.speaker === 'You'
                            ? 'bg-teal-50/80 text-teal-950 ml-6'
                            : 'bg-slate-50 border border-slate-200/70 text-slate-800 mr-6'
                        }`}
                      >
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-0.5">
                          {entry.speaker}
                        </span>
                        {entry.text}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TEXT + SCREENSHOT MODE */}
      {mode === 'text' && (
        <div className="space-y-4">
          {/* Compact attachment strip */}
          <div className="rounded-xl border border-slate-200/90 bg-white px-4 py-3 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <ImageIcon className="h-4 w-4 text-slate-400" />
                <span>Checkout screenshot</span>
                <span className="hidden sm:inline text-slate-400">· Paste Ctrl+V / Cmd+V</span>
              </div>
              <div>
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
                  className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {checkoutFile ? 'Replace' : 'Attach'}
                </button>
              </div>
            </div>

            {checkoutPreview && (
              <div className="relative inline-block">
                <img
                  src={checkoutPreview}
                  alt="Checkout preview"
                  className="max-h-36 rounded-lg border border-slate-200 object-contain bg-slate-50"
                />
                <button
                  type="button"
                  onClick={() => {
                    setCheckoutFile(null);
                    setCheckoutSummary(null);
                  }}
                  className="absolute -top-2 -right-2 rounded-full bg-slate-900 text-white p-1 hover:bg-rose-600"
                  title="Remove screenshot"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            {!checkoutPreview && checkoutSummary && (
              <div className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700">
                <span>
                  Loaded: <strong>{checkoutSummary.itemSummary}</strong> (
                  {formatSGD(checkoutSummary.price)})
                </span>
                <button
                  type="button"
                  onClick={() => setCheckoutSummary(null)}
                  className="text-slate-400 hover:text-rose-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Chat surface */}
          <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4 min-h-[280px] flex flex-col justify-between">
            <div className="space-y-4">
              {turns.length === 0 ? (
                <div className="py-10 text-center space-y-1.5">
                  <ShieldCheck className="h-6 w-6 text-teal-700 mx-auto" />
                  <div className="text-sm font-semibold text-slate-800">
                    Check the numbers before checkout
                  </div>
                  <p className="text-xs text-slate-400">
                    Paste a checkout screenshot or tap a question below.
                  </p>
                </div>
              ) : (
                turns.map((turn) => (
                  <div
                    key={turn.id}
                    className={`space-y-2.5 ${turn.role === 'user' ? 'flex flex-col items-end' : ''}`}
                  >
                    <div
                      className={`rounded-xl px-4 py-2.5 text-sm max-w-2xl leading-relaxed ${
                        turn.role === 'user'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100/90 text-slate-900'
                      }`}
                    >
                      {turn.hadImage && (
                        <div className="text-[11px] opacity-70 mb-1">Checkout image attached</div>
                      )}
                      <p className="whitespace-pre-wrap">{turn.text}</p>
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
                <div className="inline-flex items-center gap-2 rounded-lg bg-slate-100 px-3.5 py-2 text-xs text-slate-600">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" />
                  Calculating…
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
                placeholder="Ask about a purchase (e.g. $99.90 earbuds in 3 instalments)…"
                className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={asking || !question.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
              >
                <Send className="h-3.5 w-3.5" />
                Ask
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Quick question chips */}
      <div className="flex flex-wrap gap-2">
        {GUARDIAN_SUGGESTED_QUESTIONS.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={asking}
            onClick={() => handleChipClick(chip)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-300 hover:bg-teal-50/60 hover:text-teal-900 transition-colors disabled:opacity-50"
          >
            {chip}
          </button>
        ))}
      </div>
    </div>
  );
}
