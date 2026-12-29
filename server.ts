import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import { buildPrajaSetuSystemInstruction, type DistrictContext, type PromptLanguagePref } from './server/prompts.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.use(express.json({ limit: '2mb' }));
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err instanceof SyntaxError && 'body' in (err as object)) {
    res.status(400).json({ error: 'Invalid request body format.' });
    return;
  }
  next(err);
});

const apiKey = process.env.GEMINI_API_KEY;

// Shared server-side Gemini client for Interactions API (fast responses with minimal thinking)
const ai = new GoogleGenAI({
  apiKey: apiKey || 'MISSING_API_KEY',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const FAST_TEXT_MODEL = 'gemini-3.5-flash-lite';
let searchCooldownUntil = 0;

// Dedicated module-scope Live API client configured with apiVersion: "v1beta"
const liveAi = new GoogleGenAI({
  apiKey: apiKey || 'MISSING_API_KEY',
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const presentServiceGuideDecl: FunctionDeclaration = {
  name: 'present_service_guide',
  description:
    'Displays a structured Andhra Pradesh department routing and printable document checklist card beside the live voice conversation whenever the citizen asks about a certificate, welfare scheme, pension, ration card, land record, or public problem.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      serviceTitle: {
        type: Type.STRING,
        description: 'Clear name of the certificate, scheme, or civic issue in the active response language.',
      },
      department: {
        type: Type.STRING,
        description: 'Responsible Andhra Pradesh government department.',
      },
      whyThisDepartment: {
        type: Type.STRING,
        description: 'Plain-language reason why this department handles the request.',
      },
      officeToApproach: {
        type: Type.STRING,
        description: 'Exact office or official designation to visit (e.g., Grama/Ward Sachivalayam, Tahsildar/MRO, AE Electricity).',
      },
      documents: {
        type: Type.ARRAY,
        description: 'List of required supporting documents.',
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            whyNeeded: { type: Type.STRING },
            whereToObtain: { type: Type.STRING },
          },
          required: ['name', 'whyNeeded', 'whereToObtain'],
        },
      },
      steps: {
        type: Type.ARRAY,
        description: 'Clear ordered step-by-step application or complaint instructions.',
        items: { type: Type.STRING },
      },
      onlineAvailable: {
        type: Type.BOOLEAN,
        description: 'Whether an official online portal exists for this service.',
      },
      portalName: {
        type: Type.STRING,
        description: 'Name of the official AP portal (e.g., AP MeeSeva, Meebhoomi AP, PGRS AP).',
      },
      portalUrl: {
        type: Type.STRING,
        description: 'Verified official https:// URL for Andhra Pradesh portal.',
      },
      portalNotes: {
        type: Type.STRING,
        description: 'Helpful note on whether citizens can apply directly or via Sachivalayam/MeeSeva.',
      },
      helpline: {
        type: Type.STRING,
        description: 'Official toll-free helpline number if applicable (e.g., 1100, 1912, 1967).',
      },
      language: {
        type: Type.STRING,
        description: 'Language code used in this guide: "te" for Telugu script or "en" for English.',
      },
    },
    required: [
      'serviceTitle',
      'department',
      'whyThisDepartment',
      'officeToApproach',
      'documents',
      'steps',
      'onlineAvailable',
      'portalName',
      'portalUrl',
      'language',
    ],
  },
};

function sanitizeDistrict(input: unknown): DistrictContext | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const d = input as Record<string, unknown>;
  const name = typeof d.name === 'string' ? d.name.slice(0, 80) : undefined;
  if (!name) return undefined;
  return {
    name,
    teluguName: typeof d.teluguName === 'string' ? d.teluguName.slice(0, 120) : undefined,
    discom: typeof d.discom === 'string' ? d.discom.slice(0, 20) : undefined,
    discomUrl: typeof d.discomUrl === 'string' ? d.discomUrl.slice(0, 120) : undefined,
    discomHelpline: typeof d.discomHelpline === 'string' ? d.discomHelpline.slice(0, 20) : undefined,
  };
}

function sanitizeLanguage(input: unknown): PromptLanguagePref {
  if (input === 'te' || input === 'en' || input === 'auto') return input;
  return 'auto';
}

const TELUGU_SCRIPT_RE = /[\u0C00-\u0C7F]/;
const ROMAN_TELUGU_RE =
  /\b(naaku|naku|maaku|maku|nenu|memu|ela|ekkada|epudu|eppudu|emiti|enti|enduku|kavali|kaavali|kavala|cheyali|chesukovalo|cheppandi|theesukovali|teesukovali|teeyali|peru|lo|undi|undhi|unna|unnayi|chudali|pampali|kattali|marchali|pettali|vastundi|raaledu|raledu|avuthundi|avutundi|panicheyatledu|panicheyyatledu|ledhu|ledu|meeru|manam|kotha|chinna|pedda|illu|bhoomi|neellu|vachindi)\b/i;

function resolveEffectiveLanguage(
  preference: PromptLanguagePref,
  inputText: string
): 'te' | 'en' {
  if (preference === 'te') return 'te';
  if (preference === 'en') return 'en';
  if (TELUGU_SCRIPT_RE.test(inputText) || ROMAN_TELUGU_RE.test(inputText)) {
    return 'te';
  }
  return 'en';
}

function normalizeHttpsUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let trimmed = raw.trim().replace(/[.,;>)\]"'*`]+$/, '');
  if (!trimmed || /^(javascript|data|vbscript|file):/i.test(trimmed)) return '';
  if (!/^https?:\/\//i.test(trimmed)) {
    if (/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/.*)?$/i.test(trimmed)) {
      trimmed = `https://${trimmed}`;
    } else {
      return '';
    }
  }
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'vertexaisearch.cloud.google.com') return '';
    if (host === 'apepdcl.in') return 'https://www.apeasternpower.com/';
    if (
      host === 'ap.meeseva.gov.in' ||
      host === 'meeseva.ap.gov.in' ||
      host === 'onlineap.meeseva.gov.in'
    ) {
      return 'https://apseva.ap.gov.in/';
    }
    if (
      host === 'epds2.ap.gov.in' ||
      host === 'epds1.ap.gov.in' ||
      host === 'epds.ap.gov.in' ||
      host === 'epdsap.ap.gov.in' ||
      host === 'aepds.ap.gov.in' ||
      host === 'epos.ap.gov.in' ||
      host === 'civilsupplies.ap.gov.in'
    ) {
      return 'https://aepos.ap.gov.in/';
    }
    if (host === 'aepos.ap.gov.in' && /\/src_trans_int/i.test(u.pathname)) {
      return 'https://aepos.ap.gov.in/';
    }
    if (host === 'swarnapanchayat.ap.gov.in') {
      return 'https://swarnapanchayat.apcfss.in/';
    }
    if (host === 'gsws.ap.gov.in' || host === 'sgsw.ap.gov.in') {
      return 'https://bm-sgsw.ap.gov.in/BM/';
    }
    if (host === 'pgrs.ap.gov.in') {
      return 'https://meekosam.ap.gov.in/';
    }
    if (
      host.endsWith('.gov.in') ||
      host.endsWith('.nic.in') ||
      host === 'apcpdcl.in' ||
      host === 'apspdcl.in' ||
      host === 'apeasternpower.com' ||
      host === 'apcfss.in'
    ) {
      u.protocol = 'https:';
    }
    return u.toString();
  } catch {
    return '';
  }
}

function dedupeDocuments(
  rawDocs: unknown
): Array<{ name: string; whyNeeded: string; whereToObtain: string; checked: boolean }> {
  if (!Array.isArray(rawDocs)) return [];
  const seen = new Set<string>();
  const out: Array<{ name: string; whyNeeded: string; whereToObtain: string; checked: boolean }> = [];
  for (const item of rawDocs) {
    const d = item as Record<string, unknown>;
    const name = String(d?.name ?? '').trim();
    if (!name) continue;
    const key = name.toLowerCase().replace(/\s+/g, ' ');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      name,
      whyNeeded: String(d?.whyNeeded ?? '').trim(),
      whereToObtain: String(d?.whereToObtain ?? '').trim(),
      checked: false,
    });
  }
  return out;
}

function dedupeSteps(rawSteps: unknown): string[] {
  if (!Array.isArray(rawSteps)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawSteps) {
    const step = String(item ?? '').trim();
    if (!step) continue;
    const key = step.toLowerCase().replace(/\s+/g, ' ');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(step);
  }
  return out;
}

function extractErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(raw)) {
    return {
      status: 403,
      message: 'The Gemini API key could not be verified. Please check your key in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return {
      status: 429,
      message: 'Usage limit reached temporarily. Please wait a moment and try again.',
    };
  }
  if (/NOT_FOUND|404/i.test(raw)) {
    return {
      status: 404,
      message: 'The requested assistant model is unavailable right now. Please try again shortly.',
    };
  }
  if (isTimeoutError(err)) {
    return {
      status: 504,
      message: 'That took longer than expected. Please try asking again with a shorter question.',
    };
  }
  const safeRaw = raw.length > 220 ? `${raw.slice(0, 220)}...` : raw;
  return {
    status: 500,
    message: safeRaw || 'Unable to reach PrajaSetu right now. Please try again.',
  };
}

function ensureKey(res: express.Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured yet. Add it in Settings > Secrets to enable PrajaSetu.',
    });
    return false;
  }
  return true;
}

// Strict latency budgets so every question completes well under 1 minute (typically 1–6s)
const CHAT_TOTAL_TIMEOUT_MS = 40_000;
const CHAT_SEARCH_FIRST_TOKEN_MS = 8_000;
const CHAT_FIRST_TOKEN_TIMEOUT_MS = 18_000;
const GUIDE_TOTAL_TIMEOUT_MS = 25_000;
const LIVE_CONNECT_TIMEOUT_MS = 12_000;
const SEARCH_COOLDOWN_MS = 5 * 60_000;

function isTimeoutError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /timed?\s*out|aborted|deadline/i.test(msg);
}

function createTimeoutError(label: string, ms: number): Error {
  const err = new Error(`${label} timed out after ${Math.round(ms / 1000)}s`);
  err.name = 'TimeoutError';
  return err;
}

async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
  onTimeout?: () => void
): Promise<T> {
  if (ms <= 0) {
    onTimeout?.();
    throw createTimeoutError(label, 0);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          onTimeout?.();
          reject(createTimeoutError(label, ms));
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Fast-path routing: only trigger live web search for genuinely time-sensitive/dynamic queries.
// Common AP civic terms like "current" (electricity), "fee" (reimbursement), or "amount" stay on the fast path.
const LIVE_SEARCH_TRIGGER_RE =
  /\b(latest|today|yesterday|news|update|updates|2026|2027|deadline|last date|new scheme|announcement|recent|near me|nearby|timing|timings|open now|holiday|today's|this week|this month)\b|తాజా|ఈరోజు|నిన్న|కొత్త పథకం|చివరి తేదీ|వార్త|సమయం|దగ్గర|ప్రకటన/i;

function needsLiveWebSearch(text: string): boolean {
  return LIVE_SEARCH_TRIGGER_RE.test(text);
}

// Bounded in-memory cache for repeated structured checklist lookups
const guideCache = new Map<string, Record<string, unknown>>();
const MAX_GUIDE_CACHE = 60;

function setCachedGuide(key: string, value: Record<string, unknown>) {
  if (guideCache.size >= MAX_GUIDE_CACHE) {
    const oldest = guideCache.keys().next().value;
    if (oldest) guideCache.delete(oldest);
  }
  guideCache.set(key, value);
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, configured: Boolean(process.env.GEMINI_API_KEY) });
});

// Grounded streaming text chat via Gemini Interactions API
app.post('/api/chat', async (req, res) => {
  if (!ensureKey(res)) return;

  const {
    message,
    history,
    language,
    district,
  } = (req.body ?? {}) as {
    message?: string;
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
    language?: PromptLanguagePref;
    district?: DistrictContext;
  };

  const trimmed = typeof message === 'string' ? message.trim() : '';
  if (!trimmed) {
    res.status(400).json({ error: 'Please type a question before sending.' });
    return;
  }

  const safeLang = sanitizeLanguage(language);
  const effectiveLang = resolveEffectiveLanguage(safeLang, trimmed);
  const safeDistrict = sanitizeDistrict(district);
  const systemInstruction = buildPrajaSetuSystemInstruction({
    language: effectiveLang,
    district: safeDistrict,
    mode: 'text',
  });

  // Reinforce resolved language at the end of the turn so fast models never drift
  const languageDirective =
    effectiveLang === 'te'
      ? '\n\n[Reply strictly in pure Telugu script (తెలుగు లిపి Unicode U+0C00–U+0C7F only — NEVER mix Tamil, Gujarati, Kannada, Malayalam, or Hindi characters). Keep official English names in parentheses.]'
      : '\n\n[Reply strictly in clear, simple English only. Do not write prose in Telugu script.]';
  const userTurnText = `${trimmed}${languageDirective}`;

  // Build clean, alternating prior turns starting with a user turn to prevent 400 errors
  const rawPriorTurns = Array.isArray(history) ? history.slice(-6) : [];
  const normalizedTurns: Array<{ role: 'user' | 'assistant'; text: string }> = [];
  for (const t of rawPriorTurns) {
    if (!t || (t.role !== 'user' && t.role !== 'assistant') || typeof t.text !== 'string') continue;
    const text = t.text.trim().slice(0, t.role === 'user' ? 500 : 700);
    if (!text) continue;
    if (normalizedTurns.length === 0 && t.role !== 'user') continue;
    const prev = normalizedTurns[normalizedTurns.length - 1];
    if (prev && prev.role === t.role) {
      prev.text = `${prev.text}\n${text}`.slice(0, 800);
    } else {
      normalizedTurns.push({ role: t.role, text });
    }
  }
  // Ensure the final entry before our new user_input is assistant (if any prior turns remain)
  while (normalizedTurns.length > 0 && normalizedTurns[normalizedTurns.length - 1].role === 'user') {
    normalizedTurns.pop();
  }

  const input =
    normalizedTurns.length > 0
      ? [
          ...normalizedTurns.map((t) =>
            t.role === 'user'
              ? {
                  type: 'user_input' as const,
                  content: [{ type: 'text' as const, text: t.text }],
                }
              : {
                  type: 'model_output' as const,
                  content: [{ type: 'text' as const, text: t.text }],
                }
          ),
          { type: 'user_input' as const, content: [{ type: 'text' as const, text: userTurnText }] },
        ]
      : userTurnText;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  // Flush an immediate SSE comment so proxies/clients know the stream is open
  res.write(': connected\n\n');

  let clientDisconnected = false;
  let activeController: AbortController | null = null;
  const deadlineAt = Date.now() + CHAT_TOTAL_TIMEOUT_MS;
  const remainingMs = () => Math.max(0, deadlineAt - Date.now());

  res.on('close', () => {
    if (!res.writableEnded) {
      clientDisconnected = true;
      activeController?.abort();
    }
  });

  const sendEvent = (payload: Record<string, unknown>) => {
    if (clientDisconnected || res.writableEnded) return;
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  const runStreamAttempt = async (withSearch: boolean, firstTokenLimitMs: number) => {
    const controller = new AbortController();
    activeController = controller;
    const citationsByUrl = new Map<string, { url: string; title?: string }>();
    let emittedText = false;

    const stream = await withTimeout(
      ai.interactions.create(
        {
          model: FAST_TEXT_MODEL,
          input,
          system_instruction: systemInstruction,
          ...(withSearch ? { tools: [{ type: 'google_search' as const }] } : {}),
          stream: true,
          store: false,
        },
        { signal: controller.signal }
      ),
      Math.min(firstTokenLimitMs, remainingMs()),
      withSearch ? 'Grounded search stream' : 'Chat stream',
      () => controller.abort()
    );

    const iterator = stream[Symbol.asyncIterator]();
    try {
      while (!clientDisconnected) {
        const left = remainingMs();
        if (left <= 0) {
          controller.abort();
          throw createTimeoutError('Chat stream', CHAT_TOTAL_TIMEOUT_MS);
        }

        const stepLimit = emittedText ? left : Math.min(firstTokenLimitMs, left);
        const result = await withTimeout(
          iterator.next(),
          stepLimit,
          emittedText ? 'Chat response' : 'First token',
          () => controller.abort()
        );

        if (result.done) break;
        const event = result.value;

        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          emittedText = true;
          sendEvent({ type: 'delta', text: event.delta.text });
        }
        if (event.event_type === 'interaction.completed') {
          for (const step of event.interaction?.steps ?? []) {
            if (step.type === 'model_output') {
              for (const block of step.content ?? []) {
                if (block.type === 'text') {
                  for (const ann of block.annotations ?? []) {
                    if (ann.type === 'url_citation' && ann.url && !citationsByUrl.has(ann.url)) {
                      citationsByUrl.set(ann.url, { url: ann.url, title: ann.title });
                    }
                  }
                }
              }
            }
          }
        }
      }
    } finally {
      if (activeController === controller) {
        activeController = null;
      }
      iterator.return?.().catch(() => undefined);
    }

    return { emittedText, citations: Array.from(citationsByUrl.values()).slice(0, 6) };
  };

  const useWebSearch = needsLiveWebSearch(trimmed) && Date.now() >= searchCooldownUntil;

  try {
    let outcome: { emittedText: boolean; citations: Array<{ url: string; title?: string }> };

    if (useWebSearch) {
      try {
        outcome = await runStreamAttempt(true, CHAT_SEARCH_FIRST_TOKEN_MS);
      } catch (searchErr) {
        if (clientDisconnected) {
          res.end();
          return;
        }
        const rawErr = searchErr instanceof Error ? searchErr.message : String(searchErr);
        if (isTimeoutError(searchErr) || /429|RESOURCE_EXHAUSTED|quota|RateLimit|abort/i.test(rawErr)) {
          searchCooldownUntil = Date.now() + SEARCH_COOLDOWN_MS;
        }
        // If live web search is rate-limited, errored, or stalled before emitting text, fall back immediately to fast direct answer
        console.warn('[api/chat] search attempt fell back to fast path:', rawErr);
        if (remainingMs() < 3_000) {
          throw searchErr;
        }
        outcome = await runStreamAttempt(false, Math.min(CHAT_FIRST_TOKEN_TIMEOUT_MS, remainingMs()));
      }
    } else {
      outcome = await runStreamAttempt(false, CHAT_FIRST_TOKEN_TIMEOUT_MS);
    }

    if (clientDisconnected) {
      res.end();
      return;
    }

    if (!outcome.emittedText) {
      sendEvent({
        type: 'delta',
        text:
          effectiveLang === 'en'
            ? 'Please ask your question again with a bit more detail about the Andhra Pradesh certificate, scheme, or issue.'
            : 'దయచేసి మీ ఆంధ్రప్రదేశ్ సర్టిఫికెట్, పథకం లేదా సమస్య గురించి కొంచెం వివరంగా మళ్లీ అడగండి.',
      });
    }

    sendEvent({
      type: 'done',
      citations: outcome.citations,
    });
    res.end();
  } catch (err) {
    if (clientDisconnected) {
      if (!res.writableEnded) res.end();
      return;
    }
    console.error('[api/chat] error:', err);
    const { message: friendly } = extractErrorMessage(err);
    sendEvent({ type: 'error', message: friendly });
    if (!res.writableEnded) res.end();
  }
});

// Structured JSON Document Checklist & Department Routing generator
app.post('/api/guide', async (req, res) => {
  if (!ensureKey(res)) return;

  const { topic, language, district } = (req.body ?? {}) as {
    topic?: string;
    language?: PromptLanguagePref;
    district?: DistrictContext;
  };

  const trimmed = typeof topic === 'string' ? topic.trim() : '';
  if (!trimmed) {
    res.status(400).json({ error: 'Please specify a certificate, scheme, or civic issue.' });
    return;
  }

  const safeLang = sanitizeLanguage(language);
  const effectiveLang = resolveEffectiveLanguage(safeLang, trimmed);
  const safeDistrict = sanitizeDistrict(district);
  const cacheKey = `${trimmed.toLowerCase()}::${effectiveLang}::${safeDistrict?.name ?? 'AP'}`;
  const cachedGuide = guideCache.get(cacheKey);
  if (cachedGuide) {
    res.json({
      guide: {
        ...cachedGuide,
        id: `guide-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        districtName: safeDistrict?.name,
        createdAt: new Date().toISOString(),
      },
    });
    return;
  }

  const systemInstruction = buildPrajaSetuSystemInstruction({
    language: effectiveLang,
    district: safeDistrict,
    mode: 'guide',
  });

  const guideController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      guideController.abort();
    }
  });

  try {
    const interaction = await withTimeout(
      ai.interactions.create(
        {
          model: FAST_TEXT_MODEL,
          input: `Generate a concise, accurate Andhra Pradesh citizen guidance checklist for: "${trimmed}". Keep documents and steps focused (top 4–6 key items). Output strictly in ${effectiveLang === 'te' ? 'pure Telugu script (తెలుగు లిపి U+0C00–U+0C7F only — NO Tamil, Gujarati, Kannada, Malayalam, or Hindi characters; keep official English names in parentheses) and set language to "te"' : 'clear English only and set language to "en"'}.`,
          system_instruction: systemInstruction,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                serviceTitle: { type: 'string' },
                department: { type: 'string' },
                whyThisDepartment: { type: 'string' },
                officeToApproach: { type: 'string' },
                documents: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      name: { type: 'string' },
                      whyNeeded: { type: 'string' },
                      whereToObtain: { type: 'string' },
                    },
                    required: ['name', 'whyNeeded', 'whereToObtain'],
                  },
                },
                steps: {
                  type: 'array',
                  items: { type: 'string' },
                },
                onlinePortal: {
                  type: 'object',
                  properties: {
                    available: { type: 'boolean' },
                    name: { type: 'string' },
                    url: { type: 'string' },
                    notes: { type: 'string' },
                  },
                  required: ['available', 'name', 'url', 'notes'],
                },
                helpline: { type: 'string' },
                disclaimer: { type: 'string' },
                language: { type: 'string', enum: ['te', 'en'] },
              },
              required: [
                'serviceTitle',
                'department',
                'whyThisDepartment',
                'officeToApproach',
                'documents',
                'steps',
                'onlinePortal',
                'helpline',
                'disclaimer',
                'language',
              ],
            },
          },
        },
        { signal: guideController.signal }
      ),
      GUIDE_TOTAL_TIMEOUT_MS,
      'Checklist generation',
      () => guideController.abort()
    );

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) {
      res.status(502).json({ error: 'Unable to generate checklist data. Please try again.' });
      return;
    }

    const cleanedJson = rawJson
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(cleanedJson) as Record<string, unknown>;
    } catch {
      res.status(502).json({ error: 'Could not format the checklist. Please try again.' });
      return;
    }

    const rawPortal = (parsed.onlinePortal ?? {}) as Record<string, unknown>;
    const normalizedPortalUrl = normalizeHttpsUrl(rawPortal.url);
    const guidePayload = {
      serviceTitle: String(parsed.serviceTitle ?? '').trim() || trimmed,
      department: String(parsed.department ?? '').trim(),
      whyThisDepartment: String(parsed.whyThisDepartment ?? '').trim(),
      officeToApproach: String(parsed.officeToApproach ?? '').trim(),
      documents: dedupeDocuments(parsed.documents),
      steps: dedupeSteps(parsed.steps),
      onlinePortal: {
        available: Boolean(rawPortal.available && normalizedPortalUrl),
        name: String(rawPortal.name ?? '').trim(),
        url: normalizedPortalUrl,
        notes: String(rawPortal.notes ?? '').trim(),
      },
      helpline: String(parsed.helpline ?? '').trim() || '1100',
      disclaimer: String(parsed.disclaimer ?? '').trim(),
      language: parsed.language === 'te' || parsed.language === 'en' ? parsed.language : effectiveLang,
    };

    setCachedGuide(cacheKey, guidePayload);

    res.json({
      guide: {
        id: `guide-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        ...guidePayload,
        districtName: safeDistrict?.name,
        createdAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    if (res.writableEnded) return;
    console.error('[api/guide] error:', err);
    const { status, message } = extractErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// Create HTTP server so we can attach WebSocket upgrade handler cleanly alongside Vite
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  try {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname === '/ws/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, reqUrl);
      });
    }
  } catch {
    socket.destroy();
  }
});

const ALLOWED_VOICES = new Set(['Zephyr', 'Kore', 'Puck', 'Charon']);

wss.on('connection', async (clientWs: WebSocket, _req: http.IncomingMessage, reqUrl: URL) => {
  if (!process.env.GEMINI_API_KEY) {
    clientWs.send(
      JSON.stringify({
        type: 'error',
        message: 'GEMINI_API_KEY is not configured yet. Please add it in Settings > Secrets.',
      })
    );
    clientWs.close();
    return;
  }

  const language = sanitizeLanguage(reqUrl.searchParams.get('language'));
  const voiceParam = reqUrl.searchParams.get('voice') || 'Kore';
  const voiceName = ALLOWED_VOICES.has(voiceParam) ? voiceParam : 'Kore';
  const district = sanitizeDistrict(
    reqUrl.searchParams.get('districtName')
      ? {
          name: reqUrl.searchParams.get('districtName') || undefined,
          teluguName: reqUrl.searchParams.get('districtTe') || undefined,
          discom: reqUrl.searchParams.get('discom') || undefined,
          discomUrl: reqUrl.searchParams.get('discomUrl') || undefined,
          discomHelpline: reqUrl.searchParams.get('discomHelpline') || '1912',
        }
      : undefined
  );

  let currentLanguage = language;
  let currentDistrict = district;
  let activeSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
  let closed = false;
  let pendingReady = false;
  let readySent = false;

  const safeSend = (data: Record<string, unknown>) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify(data));
    }
  };

  const handleClientClose = () => {
    closed = true;
    try {
      activeSession?.close();
    } catch {
      // ignore close race
    }
    activeSession = null;
  };

  clientWs.once('close', handleClientClose);
  clientWs.once('error', handleClientClose);

  try {
    const systemInstruction = buildPrajaSetuSystemInstruction({
      language,
      district,
      mode: 'voice',
    });

    const session = await withTimeout(
      liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.MINIMAL,
          },
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction,
        tools: [{ functionDeclarations: [presentServiceGuideDecl] }],
      },
      callbacks: {
        onopen: () => {
          // Wait until activeSession is assigned before signaling ready so immediate text_turn messages are never dropped
          if (activeSession) {
            if (!readySent) {
              readySent = true;
              safeSend({ type: 'ready', voiceName, language: currentLanguage });
            }
          } else {
            pendingReady = true;
          }
        },
        onmessage: (message: LiveServerMessage) => {
          if (closed) return;

          const serverContent = message.serverContent;
          if (serverContent?.inputTranscription?.text) {
            safeSend({
              type: 'input_transcript',
              text: serverContent.inputTranscription.text,
            });
          }
          if (serverContent?.outputTranscription?.text) {
            safeSend({
              type: 'output_transcript',
              text: serverContent.outputTranscription.text,
            });
          }

          for (const part of serverContent?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              safeSend({ type: 'audio', audio: part.inlineData.data });
            }
          }

          if (serverContent?.interrupted) {
            safeSend({ type: 'interrupted' });
          }

          if (serverContent?.turnComplete) {
            safeSend({ type: 'turn_complete' });
          }

          for (const call of message.toolCall?.functionCalls ?? []) {
            if (call.name === 'present_service_guide' && call.args) {
              const args = call.args as Record<string, unknown>;
              const guideUrl = normalizeHttpsUrl(args.portalUrl);
              const guide = {
                id: `live-guide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                serviceTitle: String(args.serviceTitle ?? '').trim() || 'Citizen Service Guide',
                department: String(args.department ?? '').trim(),
                whyThisDepartment: String(args.whyThisDepartment ?? '').trim(),
                officeToApproach: String(args.officeToApproach ?? '').trim(),
                documents: dedupeDocuments(args.documents),
                steps: dedupeSteps(args.steps),
                onlinePortal: {
                  available: Boolean(args.onlineAvailable && guideUrl),
                  name: String(args.portalName ?? '').trim(),
                  url: guideUrl,
                  notes: String(args.portalNotes ?? '').trim(),
                },
                helpline: String(args.helpline ?? '').trim() || '1100',
                language: args.language === 'te' ? 'te' : 'en',
                districtName: currentDistrict?.name,
                createdAt: new Date().toISOString(),
              };

              safeSend({ type: 'service_guide', guide });

              try {
                activeSession?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: {
                        result: `Displayed document checklist for "${guide.serviceTitle}" on the citizen's screen. Continue speaking concisely.`,
                      },
                    },
                  ],
                });
              } catch (toolErr) {
                console.warn('[ws/live] sendToolResponse skipped:', toolErr);
              }
            }
          }
        },
        onerror: (err: unknown) => {
          console.error('[ws/live] gemini error:', err);
          const { message: msg } = extractErrorMessage(err);
          safeSend({ type: 'error', message: msg });
        },
        onclose: () => {
          if (!closed) {
            safeSend({ type: 'closed' });
            clientWs.close();
          }
        },
      },
      }),
      LIVE_CONNECT_TIMEOUT_MS,
      'Live voice connection'
    );

    if (closed) {
      try {
        session.close();
      } catch {
        // ignore close race
      }
      return;
    }
    activeSession = session;
    if (!readySent && (pendingReady || clientWs.readyState === WebSocket.OPEN)) {
      pendingReady = false;
      readySent = true;
      safeSend({ type: 'ready', voiceName, language: currentLanguage });
    }
  } catch (err) {
    console.error('[ws/live] connect error:', err);
    const { message } = extractErrorMessage(err);
    safeSend({ type: 'error', message });
    clientWs.close();
    return;
  }

  clientWs.on('message', (raw) => {
    if (!activeSession || closed) return;
    try {
      const msg = JSON.parse(raw.toString()) as {
        type?: string;
        audio?: string;
        text?: string;
        language?: PromptLanguagePref;
        district?: DistrictContext;
      };

      if (msg.type === 'audio' && typeof msg.audio === 'string' && msg.audio) {
        activeSession.sendRealtimeInput({
          audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      } else if (msg.type === 'text_turn' && typeof msg.text === 'string' && msg.text.trim()) {
        activeSession.sendRealtimeInput({
          text: msg.text.trim(),
        });
      } else if (msg.type === 'context_update') {
        currentLanguage = sanitizeLanguage(msg.language ?? currentLanguage);
        if ('district' in msg) {
          currentDistrict = sanitizeDistrict(msg.district);
        }
        const updatedPrompt = buildPrajaSetuSystemInstruction({
          language: currentLanguage,
          district: currentDistrict,
          mode: 'voice',
        });
        if (typeof activeSession.sendContextUpdate === 'function') {
          activeSession.sendContextUpdate({ systemInstruction: updatedPrompt });
        }
      }
    } catch (err) {
      console.error('[ws/live] message parse error:', err);
    }
  });

});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server },
        hmr: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`PrajaSetu server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PrajaSetu server:', err);
  process.exit(1);
});
