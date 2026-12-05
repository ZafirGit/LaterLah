import {
  GoogleGenAI,
  Modality,
  type Content,
  type FunctionDeclaration,
  type LiveConnectConfig,
  type Part,
} from '@google/genai';
import { roundCents, todaySG } from '../shared/format.js';
import {
  executeGuardianTool,
  GUARDIAN_FUNCTION_DECLARATIONS,
  GUARDIAN_SYSTEM_INSTRUCTION,
} from '../shared/guardianTools.js';
import type {
  BnplFrequency,
  BnplProvider,
  ConfidenceLevel,
  ExtractedBnplPlan,
  ExtractedCardStatement,
  ExtractedCheckoutPage,
  ExtractionKind,
  ExtractionResult,
  FinancialSnapshot,
  GuardianAskResponse,
  GuardianToolExecution,
} from '../shared/types.js';
import { EXTRACTION_RESPONSE_SCHEMA } from './schemas.js';

export class GeminiConfigError extends Error {
  status = 503;
  constructor(message: string) {
    super(message);
    this.name = 'GeminiConfigError';
  }
}

export class GeminiExtractionError extends Error {
  status = 422;
  constructor(message: string) {
    super(message);
    this.name = 'GeminiExtractionError';
  }
}

export function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key.startsWith('your_')) {
    throw new GeminiConfigError('Gemini key missing – check your .env file');
  }
  return key;
}

export function getExtractModel(): string {
  const model = process.env.GEMINI_EXTRACT_MODEL?.trim();
  if (!model || model.startsWith('paste_')) {
    throw new GeminiConfigError('GEMINI_EXTRACT_MODEL missing – set it in your .env file');
  }
  return model;
}

export function getLiveModel(): string {
  const model = process.env.GEMINI_LIVE_MODEL?.trim();
  if (!model || model.startsWith('paste_')) {
    throw new GeminiConfigError('GEMINI_LIVE_MODEL missing – set it in your .env file');
  }
  return model;
}

const VALID_PROVIDERS: BnplProvider[] = ['Atome', 'Grab PayLater', 'SPayLater', 'Other'];
const VALID_CONFIDENCE: ConfidenceLevel[] = ['high', 'medium', 'low'];
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_MONTH_RE = /^\d{4}-\d{2}$/;

function cleanConfidence(val: unknown): ConfidenceLevel {
  return VALID_CONFIDENCE.includes(val as ConfidenceLevel) ? (val as ConfidenceLevel) : 'low';
}

function cleanPositiveNumber(val: unknown): number | null {
  if (typeof val !== 'number' || Number.isNaN(val) || !Number.isFinite(val) || val < 0) {
    return null;
  }
  return roundCents(val);
}

function cleanPositiveInt(val: unknown, min = 0, max = 60): number | null {
  if (typeof val !== 'number' || !Number.isInteger(val) || val < min || val > max) {
    return null;
  }
  return val;
}

function cleanText(val: unknown, maxLen = 120): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function cleanProvider(val: unknown): BnplProvider | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (VALID_PROVIDERS.includes(trimmed as BnplProvider)) return trimmed as BnplProvider;
  const lower = trimmed.toLowerCase();
  if (lower.includes('atome')) return 'Atome';
  if (lower.includes('grab')) return 'Grab PayLater';
  if (lower.includes('spay') || lower.includes('shopee')) return 'SPayLater';
  return 'Other';
}

function cleanFrequency(val: unknown): BnplFrequency | null {
  if (val === 'monthly' || val === 'biweekly') return val;
  return null;
}

function cleanIsoDate(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const t = val.trim();
  return ISO_DATE_RE.test(t) ? t : null;
}

function cleanYearMonth(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const t = val.trim();
  return YEAR_MONTH_RE.test(t) ? t : null;
}

function sanitizeLast4(val: unknown, warnings: string[]): string | null {
  if (typeof val !== 'string') return null;
  const digits = val.replace(/\D/g, '');
  if (digits.length === 4) return digits;
  if (digits.length > 4) {
    warnings.push(
      'Card number longer than 4 digits was dropped for privacy. Please enter only the last 4 digits.'
    );
    return null;
  }
  return null;
}

export async function extractFromImage(
  buffer: Buffer,
  mimeType: string
): Promise<ExtractionResult> {
  const ai = new GoogleGenAI({ apiKey: getApiKey() });
  const model = getExtractModel();
  const today = todaySG();

  const prompt = [
    `You are reading a financial screenshot for LaterLah (Singapore, SGD, today's date is ${today}).`,
    'Classify the image as one of: bnpl_statement, credit_card_statement, checkout_page, or unknown.',
    'Extract only the fields visibly shown on the screenshot. If a field is missing or unclear, set it to null and add a short warning.',
    'Rules:',
    '- For BNPL statements, extract every visible instalment plan into bnplPlans.',
    '- For credit card statements, ONLY extract the last 4 digits of the card number into last4; NEVER return a full card number.',
    '- For checkout pages, extract merchant, itemSummary, price, currency, and any visible paymentOptions (with instalments and fee only if explicitly shown; do not invent fees).',
    '- Dates must be YYYY-MM-DD (infer year from today if only day+month are shown). Statement month must be YYYY-MM.',
    '- Set confidence to high, medium, or low honestly.',
  ].join('\n');

  let rawText: string | undefined;
  try {
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                data: buffer.toString('base64'),
                mimeType,
              },
            },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: EXTRACTION_RESPONSE_SCHEMA,
        temperature: 0.1,
      },
    });
    rawText = response.text;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('Gemini extract error:', msg);
    if (msg.includes('API key') || msg.includes('401') || msg.includes('403')) {
      throw new GeminiConfigError('Gemini API key was rejected – check GEMINI_API_KEY in .env');
    }
    if (msg.includes('not found') || msg.includes('404')) {
      throw new GeminiConfigError(
        `Gemini model "${model}" not found – check GEMINI_EXTRACT_MODEL in .env`
      );
    }
    throw new GeminiExtractionError("Couldn't read that screenshot – try a sharper one");
  }

  if (!rawText) {
    throw new GeminiExtractionError("Couldn't read that screenshot – try a sharper one");
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new GeminiExtractionError("Couldn't read that screenshot – try a sharper one");
  }

  const validKinds: ExtractionKind[] = [
    'bnpl_statement',
    'credit_card_statement',
    'checkout_page',
    'unknown',
  ];
  const kind: ExtractionKind = validKinds.includes(parsed.kind as ExtractionKind)
    ? (parsed.kind as ExtractionKind)
    : 'unknown';

  const warnings: string[] = Array.isArray(parsed.warnings)
    ? parsed.warnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
    : [];

  let bnplPlans: ExtractedBnplPlan[] | undefined;
  if (kind === 'bnpl_statement' && Array.isArray(parsed.bnplPlans)) {
    bnplPlans = parsed.bnplPlans.map((item) => {
      const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        provider: cleanProvider(obj.provider),
        merchant: cleanText(obj.merchant, 100),
        totalAmount: cleanPositiveNumber(obj.totalAmount),
        instalmentAmount: cleanPositiveNumber(obj.instalmentAmount),
        instalmentsTotal: cleanPositiveInt(obj.instalmentsTotal, 1, 60),
        instalmentsPaid: cleanPositiveInt(obj.instalmentsPaid, 0, 60),
        frequency: cleanFrequency(obj.frequency) ?? 'monthly',
        nextDueDate: cleanIsoDate(obj.nextDueDate),
        confidence: cleanConfidence(obj.confidence),
      };
    });
  }

  let cardStatement: ExtractedCardStatement | null = null;
  if (kind === 'credit_card_statement' && parsed.cardStatement && typeof parsed.cardStatement === 'object') {
    const obj = parsed.cardStatement as Record<string, unknown>;
    cardStatement = {
      cardName: cleanText(obj.cardName, 100),
      issuer: cleanText(obj.issuer, 80),
      last4: sanitizeLast4(obj.last4, warnings),
      statementMonth: cleanYearMonth(obj.statementMonth),
      statementBalance: cleanPositiveNumber(obj.statementBalance),
      minimumPayment: cleanPositiveNumber(obj.minimumPayment),
      dueDate: cleanIsoDate(obj.dueDate),
      creditLimit: cleanPositiveNumber(obj.creditLimit),
      confidence: cleanConfidence(obj.confidence),
    };
  }

  let checkoutPage: ExtractedCheckoutPage | null = null;
  if (kind === 'checkout_page' && parsed.checkoutPage && typeof parsed.checkoutPage === 'object') {
    const obj = parsed.checkoutPage as Record<string, unknown>;
    const rawOpts = Array.isArray(obj.paymentOptions) ? obj.paymentOptions : [];
    checkoutPage = {
      merchant: cleanText(obj.merchant, 100),
      itemSummary: cleanText(obj.itemSummary, 160),
      price: cleanPositiveNumber(obj.price),
      currency: cleanText(obj.currency, 10) ?? 'SGD',
      paymentOptions: rawOpts
        .map((opt) => {
          const o = (opt && typeof opt === 'object' ? opt : {}) as Record<string, unknown>;
          const label = cleanText(o.label, 120);
          if (!label) return null;
          return {
            label,
            instalments: cleanPositiveInt(o.instalments, 1, 60),
            fee: cleanPositiveNumber(o.fee),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
      confidence: cleanConfidence(obj.confidence),
    };
  }

  return {
    kind,
    bnplPlans,
    cardStatement,
    checkoutPage,
    warnings,
  };
}

export async function askGuardian(params: {
  question: string;
  snapshot: FinancialSnapshot;
  imageBuffer?: Buffer;
  mimeType?: string;
}): Promise<GuardianAskResponse> {
  const ai = new GoogleGenAI({ apiKey: getApiKey() });
  const model = getExtractModel();

  const userParts: Part[] = [
    {
      text: `Today is ${params.snapshot.today} (Asia/Singapore). User question: ${params.question}`,
    },
  ];
  if (params.imageBuffer && params.mimeType) {
    userParts.push({
      inlineData: {
        data: params.imageBuffer.toString('base64'),
        mimeType: params.mimeType,
      },
    });
  }

  const contents: Content[] = [{ role: 'user', parts: userParts }];
  const toolResults: GuardianToolExecution[] = [];
  const declarations = GUARDIAN_FUNCTION_DECLARATIONS as unknown as FunctionDeclaration[];

  let finalText = '';
  try {
    for (let turn = 0; turn < 5; turn++) {
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction: GUARDIAN_SYSTEM_INSTRUCTION,
          tools: [{ functionDeclarations: declarations }],
          temperature: 0.2,
        },
      });

      const functionCalls = response.functionCalls;
      if (functionCalls && functionCalls.length > 0) {
        const modelContent = response.candidates?.[0]?.content;
        if (modelContent) {
          contents.push(modelContent);
        }

        const responseParts: Part[] = [];
        for (const fc of functionCalls) {
          const toolName = fc.name || 'unknown';
          const toolArgs = (fc.args ?? {}) as Record<string, unknown>;
          const result = executeGuardianTool(toolName, toolArgs, params.snapshot);
          toolResults.push({ tool: toolName, args: toolArgs, result });
          responseParts.push({
            functionResponse: {
              name: toolName,
              id: fc.id,
              response: { result },
            },
          });
        }

        contents.push({ role: 'user', parts: responseParts });
        continue;
      }

      finalText = response.text?.trim() || '';
      break;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('Gemini askGuardian error:', msg);
    if (msg.includes('API key') || msg.includes('401') || msg.includes('403')) {
      throw new GeminiConfigError('Gemini API key was rejected – check GEMINI_API_KEY in .env');
    }
    if (msg.includes('not found') || msg.includes('404')) {
      throw new GeminiConfigError(
        `Gemini model "${model}" not found – check GEMINI_EXTRACT_MODEL in .env`
      );
    }
    throw new GeminiExtractionError(
      'Checkout Guardian had trouble answering that – please try again.'
    );
  }

  return {
    answer: finalText || 'Here are the numbers based on your saved LaterLah data.',
    toolResults,
  };
}

// --- Ephemeral token minting for Gemini 4 Live (in-memory rate limit: 10/hr per user) ---

const LIVE_TOKEN_WINDOW_MS = 60 * 60 * 1000;
const LIVE_TOKEN_MAX_PER_HOUR = 10;
const liveTokenHits = new Map<string, number[]>();

export class RateLimitError extends Error {
  status = 429;
  constructor(message: string) {
    super(message);
    this.name = 'RateLimitError';
  }
}

export async function mintLiveToken(
  userId: string,
  options?: { proactive?: boolean }
): Promise<{ token: string; model: string; expireTime: string }> {
  const now = Date.now();
  const recent = (liveTokenHits.get(userId) ?? []).filter((ts) => now - ts < LIVE_TOKEN_WINDOW_MS);
  if (recent.length >= LIVE_TOKEN_MAX_PER_HOUR) {
    throw new RateLimitError(
      'Too many Live sessions this hour (max 10/hour). You can keep using Text mode right away.'
    );
  }

  const liveModel = getLiveModel();
  // Ephemeral auth tokens are supported in v1alpha per @google/genai SDK
  const ai = new GoogleGenAI({
    apiKey: getApiKey(),
    httpOptions: { apiVersion: 'v1alpha' },
  });

  const expireTime = new Date(now + 10 * 60 * 1000).toISOString(); // 10 min session lifetime
  const newSessionExpireTime = new Date(now + 2 * 60 * 1000).toISOString(); // 2 min to connect
  const declarations = GUARDIAN_FUNCTION_DECLARATIONS as unknown as FunctionDeclaration[];

  const liveConfig: LiveConnectConfig = {
    responseModalities: [Modality.AUDIO],
    systemInstruction: {
      parts: [{ text: GUARDIAN_SYSTEM_INSTRUCTION }],
    },
    tools: [{ functionDeclarations: declarations }],
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    ...(options?.proactive ? { proactivity: { proactiveAudio: true } } : {}),
  };

  try {
    const authToken = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model: liveModel,
          config: liveConfig,
        },
      },
    });

    if (!authToken.name) {
      throw new Error('Empty ephemeral token returned');
    }

    recent.push(now);
    liveTokenHits.set(userId, recent);

    return {
      token: authToken.name,
      model: liveModel,
      expireTime,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('Gemini mintLiveToken error:', msg);
    if (msg.includes('API key') || msg.includes('401') || msg.includes('403')) {
      throw new GeminiConfigError('Gemini API key was rejected – check GEMINI_API_KEY in .env');
    }
    if (msg.includes('not found') || msg.includes('404')) {
      throw new GeminiConfigError(
        `Gemini Live model "${liveModel}" not found – check GEMINI_LIVE_MODEL in .env`
      );
    }
    throw new GeminiExtractionError(
      'Could not start a Gemini Live voice session right now – switched to Text mode.'
    );
  }
}
