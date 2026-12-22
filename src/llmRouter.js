import axios from 'axios';
import { GoogleGenAI } from '@google/genai';

const VALID_INTENTS = new Set(['book', 'cancel', 'reschedule', 'inquiry', 'other']);

const INTAKE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    intent: {
      type: 'string',
      description: 'One of: book, cancel, reschedule, inquiry, other',
    },
    service_id: {
      type: ['string', 'null'],
      description: 'Matching service id from the business config, or null',
    },
    slot: {
      type: ['string', 'null'],
      description: 'Exact matching slot string in YYYY-MM-DD HH:mm format, or null',
    },
    booking_id: {
      type: ['string', 'null'],
      description: 'Booking ID such as BK-XXXXXX if cancelling/rescheduling, or null',
    },
    client_name: {
      type: ['string', 'null'],
      description: 'Client name if mentioned in the message, or null',
    },
    notes: {
      type: ['string', 'null'],
      description: 'Brief summary of extra clinical/appointment notes, or null',
    },
  },
  required: ['intent', 'service_id', 'slot', 'booking_id', 'client_name', 'notes'],
};

export function extractJsonObject(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  let cleaned = rawText.trim();

  // Strip optional markdown code fences
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  // Extract first JSON object if surrounding prose is present
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  try {
    const parsed = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }

    const intent = VALID_INTENTS.has(parsed.intent) ? parsed.intent : 'other';
    return {
      intent,
      service_id: typeof parsed.service_id === 'string' && parsed.service_id.trim() ? parsed.service_id.trim() : null,
      slot: typeof parsed.slot === 'string' && parsed.slot.trim() ? parsed.slot.trim() : null,
      booking_id: typeof parsed.booking_id === 'string' && parsed.booking_id.trim() ? parsed.booking_id.trim() : null,
      client_name: typeof parsed.client_name === 'string' && parsed.client_name.trim() ? parsed.client_name.trim() : null,
      notes: typeof parsed.notes === 'string' && parsed.notes.trim() ? parsed.notes.trim() : null,
    };
  } catch {
    return null;
  }
}

export function buildIntakeSystemPrompt(config, availableSlots = [], referenceNow = new Date()) {
  const timezone = config.timezone || 'Africa/Kampala';
  const localDateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(referenceNow);

  const servicesSummary = (config.services || [])
    .map((s) => `- ${s.id}: "${s.name}" (${s.duration_min} min, ${config.currency || 'UGX'} ${s.fee_ugx})`)
    .join('\n');

  const slotsSummary = availableSlots.length
    ? availableSlots.map((slot) => `- ${slot}`).join('\n')
    : '(No open slots available)';

  return [
    `You are a strict JSON intake parser for ${config.business_name} (${timezone}).`,
    `Current local date & time in ${timezone}: ${localDateStr}.`,
    `Return ONLY a valid JSON object matching this schema: {"intent":"book|cancel|reschedule|inquiry|other","service_id":string|null,"slot":"YYYY-MM-DD HH:mm"|null,"booking_id":string|null,"client_name":string|null,"notes":string|null}.`,
    `Rules:`,
    `1. Map any service request to the exact service_id below, or null if unclear.`,
    `2. Resolve relative dates like "tomorrow at 10am" against current local time (${localDateStr}) and pick the exact matching slot string from the open slots list when available.`,
    `3. If the client wants a time not in the open slots list, still output the requested date/time in "YYYY-MM-DD HH:mm" format so deterministic validation can inform them and suggest alternatives.`,
    `4. Never include markdown, comments, or extra keys.`,
    `\nServices:\n${servicesSummary}`,
    `\nOpen Slots:\n${slotsSummary}`,
  ].join('\n');
}

function hasRealKey(val) {
  const s = typeof val === 'string' ? val.trim() : '';
  return Boolean(s && !['none', 'null', 'undefined'].includes(s.toLowerCase()));
}

function isRateLimitError(error) {
  const status = error?.status || error?.response?.status || error?.code;
  return status === 429 || String(error?.message || '').includes('429');
}

export function createLlmRouter({
  geminiApiKey = process.env.GEMINI_API_KEY,
  groqApiKey = process.env.GROQ_API_KEY,
  openrouterApiKey = process.env.OPENROUTER_API_KEY,
  httpClient = axios,
  geminiClientFactory = null,
  logger = console,
} = {}) {
  async function callGemini({ message, systemPrompt }) {
    if (!hasRealKey(geminiApiKey)) {
      return { skipped: true, reason: 'GEMINI_API_KEY missing' };
    }

    const ai = geminiClientFactory
      ? geminiClientFactory(String(geminiApiKey).trim())
      : new GoogleGenAI({
          apiKey: String(geminiApiKey).trim(),
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: message,
      system_instruction: systemPrompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: INTAKE_JSON_SCHEMA,
      },
    });

    const parsed = extractJsonObject(interaction?.output_text || '');
    if (!parsed) {
      throw new Error('Gemini returned non-JSON output');
    }

    return { ok: true, provider: 'gemini-3.5-flash-lite', data: parsed };
  }

  async function callGroq({ message, systemPrompt }) {
    if (!hasRealKey(groqApiKey)) {
      return { skipped: true, reason: 'GROQ_API_KEY missing' };
    }

    const response = await httpClient.post(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        model: 'openai/gpt-oss-20b',
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: message },
        ],
      },
      {
        headers: {
          Authorization: `Bearer ${String(groqApiKey).trim()}`,
          'Content-Type': 'application/json',
        },
        timeout: 10000,
      }
    );

    const content = response?.data?.choices?.[0]?.message?.content || '';
    const parsed = extractJsonObject(content);
    if (!parsed) {
      throw new Error('Groq returned non-JSON output');
    }

    return { ok: true, provider: 'groq:openai/gpt-oss-20b', data: parsed };
  }

  async function callOpenRouter({ message, systemPrompt }) {
    if (!hasRealKey(openrouterApiKey)) {
      return { skipped: true, reason: 'OPENROUTER_API_KEY missing' };
    }

    const response = await httpClient.post(
      'https://openrouter.ai/api/v1/chat/completions',
      {
        model: 'openrouter/free',
        temperature: 0,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: message },
        ],
      },
      {
        headers: {
          Authorization: `Bearer ${String(openrouterApiKey).trim()}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
          'X-Title': 'client-intake-bot',
        },
        timeout: 12000,
      }
    );

    const content = response?.data?.choices?.[0]?.message?.content || '';
    const parsed = extractJsonObject(content);
    if (!parsed) {
      throw new Error('OpenRouter returned non-JSON output');
    }

    return { ok: true, provider: 'openrouter:openrouter/free', data: parsed };
  }

  /**
   * Parse a free-form booking/intake message across the fallback chain:
   * Gemini 3.5 Flash-Lite -> Groq openai/gpt-oss-20b -> OpenRouter openrouter/free.
   * Returns { ...parsedFields, _provider } or null if all providers fail or hit 429.
   */
  async function parseIntake(message, config, { availableSlots = [], now = new Date() } = {}) {
    const cleanMessage = String(message || '').trim();
    if (!cleanMessage) return null;

    const systemPrompt = buildIntakeSystemPrompt(config, availableSlots, now);
    const providers = [
      { name: 'gemini-3.5-flash-lite', fn: callGemini },
      { name: 'groq:openai/gpt-oss-20b', fn: callGroq },
      { name: 'openrouter:openrouter/free', fn: callOpenRouter },
    ];

    for (const provider of providers) {
      try {
        const result = await provider.fn({ message: cleanMessage, systemPrompt });
        if (result?.skipped) {
          continue;
        }
        if (result?.ok && result.data) {
          return {
            ...result.data,
            _provider: result.provider,
          };
        }
      } catch (error) {
        const rateLimited = isRateLimitError(error);
        logger.warn(
          `[LLM ROUTER] Provider "${provider.name}" failed${rateLimited ? ' (429 rate-limited)' : ''}: ${error?.message || 'unknown error'}`
        );
      }
    }

    return null;
  }

  function getConfiguredProviders() {
    return {
      gemini: hasRealKey(geminiApiKey),
      groq: hasRealKey(groqApiKey),
      openrouter: hasRealKey(openrouterApiKey),
    };
  }

  return {
    parseIntake,
    getConfiguredProviders,
  };
}

export const defaultLlmRouter = createLlmRouter();
