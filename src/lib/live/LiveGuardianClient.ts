import {
  GoogleGenAI,
  Modality,
  type FunctionDeclaration,
  type LiveServerMessage,
  type Session,
} from '@google/genai';
import {
  executeGuardianTool,
  GUARDIAN_FUNCTION_DECLARATIONS,
  GUARDIAN_SYSTEM_INSTRUCTION,
} from '../../../shared/guardianTools';
import type { FinancialSnapshot, GuardianToolExecution } from '../../../shared/types';
import { api } from '../api';
import { MicCapture, PcmPlayer } from './audio';
import { TabCapture } from './screenShare';

export interface LiveGuardianCallbacks {
  onStatusChange: (status: 'connecting' | 'connected' | 'disconnected') => void;
  onUserTranscript: (text: string) => void;
  onGuardianTranscript: (text: string) => void;
  onToolExecution: (exec: GuardianToolExecution) => void;
  onScreenStream: (stream: MediaStream | null) => void;
  onError: (message: string) => void;
}

export class LiveGuardianClient {
  private session: Session | null = null;
  private mic = new MicCapture();
  private player = new PcmPlayer();
  private tabCapture = new TabCapture();
  private snapshot: FinancialSnapshot | null = null;
  private callbacks: LiveGuardianCallbacks;
  private closedByUser = false;

  constructor(callbacks: LiveGuardianCallbacks) {
    this.callbacks = callbacks;
  }

  async connect(options?: { proactive?: boolean }): Promise<void> {
    this.closedByUser = false;
    this.callbacks.onStatusChange('connecting');

    try {
      // Load fresh Firestore snapshot + mint short-lived ephemeral token (API key stays on server)
      const [snapshot, tokenInfo] = await Promise.all([
        api.getSnapshot(),
        api.mintLiveToken(Boolean(options?.proactive)),
      ]);
      this.snapshot = snapshot;

      const ai = new GoogleGenAI({
        apiKey: tokenInfo.token,
        httpOptions: { apiVersion: 'v1alpha' },
      });

      const declarations = GUARDIAN_FUNCTION_DECLARATIONS as unknown as FunctionDeclaration[];

      this.session = await ai.live.connect({
        model: tokenInfo.model,
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: {
            parts: [{ text: GUARDIAN_SYSTEM_INSTRUCTION }],
          },
          tools: [{ functionDeclarations: declarations }],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          ...(options?.proactive ? { proactivity: { proactiveAudio: true } } : {}),
        },
        callbacks: {
          onopen: () => {
            this.callbacks.onStatusChange('connected');
          },
          onmessage: (msg: LiveServerMessage) => {
            this.handleServerMessage(msg);
          },
          onerror: (err: ErrorEvent) => {
            console.error('Live WebSocket error:', err);
            if (!this.closedByUser) {
              this.callbacks.onError(
                'Live voice connection encountered an error — switched to Text mode.'
              );
              this.disconnect();
            }
          },
          onclose: (ev: CloseEvent) => {
            if (!this.closedByUser && ev.code !== 1000) {
              this.callbacks.onError(
                `Live session closed (${ev.reason || `code ${ev.code}`}) — switched to Text mode.`
              );
            }
            this.cleanupMedia();
            this.callbacks.onStatusChange('disconnected');
          },
        },
      });

      // Start microphone stream into Live session
      await this.mic.start((pcmBase64) => {
        if (!this.session) return;
        try {
          this.session.sendRealtimeInput({
            audio: {
              data: pcmBase64,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } catch {
          // ignore send errors during teardown
        }
      });
    } catch (err) {
      this.cleanupMedia();
      this.callbacks.onStatusChange('disconnected');
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not start Live voice mode — switched to Text mode.';
      this.callbacks.onError(msg);
      throw err;
    }
  }

  private handleServerMessage(msg: LiveServerMessage) {
    if (msg.serverContent?.interrupted) {
      this.player.interrupt();
    }

    // Play incoming 24kHz PCM audio chunks
    const parts = msg.serverContent?.modelTurn?.parts;
    if (parts) {
      for (const part of parts) {
        const inline = part.inlineData;
        if (inline?.data && inline.mimeType?.startsWith('audio/pcm')) {
          this.player.enqueuePcm24k(inline.data);
        }
      }
    }

    // Live transcriptions
    const userTx = msg.serverContent?.inputTranscription?.text;
    if (userTx) {
      this.callbacks.onUserTranscript(userTx);
    }

    const modelTx = msg.serverContent?.outputTranscription?.text;
    if (modelTx) {
      this.callbacks.onGuardianTranscript(modelTx);
    }

    // Tool calls -> run shared/calc.ts locally on snapshot -> render card + sendToolResponse
    const calls = msg.toolCall?.functionCalls;
    if (calls && calls.length > 0 && this.session && this.snapshot) {
      const functionResponses = calls.map((fc) => {
        const toolName = fc.name || 'unknown';
        const toolArgs = (fc.args ?? {}) as Record<string, unknown>;
        const result = executeGuardianTool(toolName, toolArgs, this.snapshot!);
        this.callbacks.onToolExecution({
          tool: toolName,
          args: toolArgs,
          result,
        });
        return {
          id: fc.id,
          name: toolName,
          response: { result },
        };
      });

      try {
        this.session.sendToolResponse({ functionResponses });
      } catch (err) {
        console.error('Failed to send Live tool response:', err);
      }
    }
  }

  setMicMuted(muted: boolean) {
    this.mic.setMuted(muted);
  }

  sendTextPrompt(text: string) {
    if (!this.session) return;
    this.session.sendClientContent({
      turns: [{ role: 'user', parts: [{ text }] }],
      turnComplete: true,
    });
  }

  async startTabShare(proactiveSpeakUp = false): Promise<void> {
    const stream = await this.tabCapture.start({
      fps: 1,
      onFrame: (jpegBase64) => {
        if (!this.session) return;
        try {
          this.session.sendRealtimeInput({
            video: {
              data: jpegBase64,
              mimeType: 'image/jpeg',
            },
          });
        } catch {
          // ignore send errors during teardown
        }
      },
      onEnded: () => {
        this.callbacks.onScreenStream(null);
      },
    });
    this.callbacks.onScreenStream(stream);

    if (proactiveSpeakUp && this.session) {
      this.session.sendClientContent({
        turns: [
          {
            role: 'user',
            parts: [
              {
                text: 'I just shared my browser tab. If it is a checkout page with a price and BNPL options, proactively call simulatePurchase and give me a quick 2-sentence heads-up on my monthly total.',
              },
            ],
          },
        ],
        turnComplete: true,
      });
    }
  }

  stopTabShare() {
    this.tabCapture.stop();
    this.callbacks.onScreenStream(null);
  }

  private cleanupMedia() {
    this.mic.stop();
    this.tabCapture.stop();
    this.player.close();
    this.callbacks.onScreenStream(null);
    this.session = null;
  }

  disconnect() {
    this.closedByUser = true;
    try {
      this.session?.close();
    } catch {
      // ignore
    }
    this.cleanupMedia();
    this.callbacks.onStatusChange('disconnected');
  }
}
