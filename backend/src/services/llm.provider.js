// llm.provider.js — the ONLY module that talks to the LLM gateway.
// OpenAI-compatible chat completions at OPENAI_BASE_URL with OPENAI_API_KEY.
// Returns validated structured output or throws AppError; never returns partial data.

const https = require('https');
const { AppError } = require('../middleware/error');

const BASE_URL = process.env.OPENAI_BASE_URL || 'https://llm.drytis.ai';
const API_KEY = process.env.OPENAI_API_KEY;
const MODEL = process.env.AI_DRAFT_MODEL || 'gpt-4o-mini';
const TIMEOUT_MS = Number(process.env.AI_DRAFT_TIMEOUT_MS || 15000);

const REQUIRED_FIELDS = ['category_confirmation', 'priority_suggestion', 'summary', 'draft_reply'];
const VALID_CATEGORIES = ['billing', 'technical', 'account', 'subscription', 'refund', 'other'];
const VALID_PRIORITIES = ['low', 'normal', 'high', 'urgent'];

// Build the prompt from ticket context per spec: category, description, prior comments.
function buildDraftPrompt(ticket, comments) {
  const context = comments.length
    ? `\n\nPrior conversation (oldest first):\n${
      comments.map((c) => `- [${c.visibility}] ${c.author_name}: ${c.body}`).join('\n')}`
    : '';

  return {
    system: [
      'You are an assistant for a customer support team.',
      'Analyze the ticket and respond ONLY with a single JSON object, no markdown fences, no prose.',
      'Schema: {"category_confirmation": string, "priority_suggestion": string, "summary": string, "draft_reply": string}',
      `category_confirmation must be one of: ${VALID_CATEGORIES.join(', ')}.`,
      `priority_suggestion must be one of: ${VALID_PRIORITIES.join(', ')}.`,
      'summary: 1-2 sentences of what the ticket is about.',
      'draft_reply: a professional customer-facing reply the engineer can review and send.',
      'draft_reply must NOT contain placeholders like [name] or TODO.',
    ].join('\n'),
    user: `Ticket #${ticket.id}: ${ticket.subject}\nCategory: ${ticket.category}\nPriority: ${ticket.priority}\nDescription: ${ticket.description}${context}`,
  };
}

// Strict validation of the AI's output. Throws on anything malformed or incomplete.
function validateDraftPayload(payload) {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new AppError(502, 'AI returned an unexpected format (not an object)');
  }
  for (const field of REQUIRED_FIELDS) {
    if (typeof payload[field] !== 'string' || payload[field].trim().length === 0) {
      throw new AppError(502, `AI output missing or empty field: ${field}`);
    }
  }
  if (!VALID_CATEGORIES.includes(payload.category_confirmation)) {
    throw new AppError(
      502,
      `AI output category_confirmation "${payload.category_confirmation}" is not one of: ${VALID_CATEGORIES.join(', ')}`,
    );
  }
  if (!VALID_PRIORITIES.includes(payload.priority_suggestion)) {
    throw new AppError(
      502,
      `AI output priority_suggestion "${payload.priority_suggestion}" is not one of: ${VALID_PRIORITIES.join(', ')}`,
    );
  }
  if (payload.summary.length > 1000) {
    throw new AppError(502, 'AI summary too long (>1000 chars)');
  }
  if (payload.draft_reply.length > 8000) {
    throw new AppError(502, 'AI draft_reply too long (>8000 chars)');
  }
  return {
    category_confirmation: payload.category_confirmation,
    priority_suggestion: payload.priority_suggestion,
    summary: payload.summary.trim(),
    draft_reply: payload.draft_reply.trim(),
  };
}

// Tolerant JSON extraction: handles fences and leading/trailing prose.
function extractJson(text) {
  const trimmed = String(text || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  const candidate = fenced ? fenced[1] : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new AppError(502, 'AI response contained no JSON object');
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

// Low-level POST via https with timeout. Keeps dependencies at zero beyond express.
function postJson(url, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = https.request({
      hostname: parsed.hostname,
      port: parsed.port || 443,
      path: `${parsed.pathname}${parsed.search}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${API_KEY}`,
      },
      timeout: timeoutMs,
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('timeout', () => req.destroy(new AppError(504, 'AI request timed out')));
    req.on('error', (err) => reject(
      err.isAppError ? err : new AppError(502, `AI request failed: ${err.message}`),
    ));
    req.end(JSON.stringify(body));
  });
}

// generateDraft(ticket, comments) → validated { category_confirmation, priority_suggestion, summary, draft_reply, model }
async function generateDraft(ticket, comments) {
  if (!API_KEY) throw new AppError(503, 'AI feature not configured (missing API key)');

  const { system, user } = buildDraftPrompt(ticket, comments);
  const response = await postJson(
    `${BASE_URL}/v1/chat/completions`,
    {
      model: MODEL,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.3,
      response_format: { type: 'json_object' },
    },
    TIMEOUT_MS,
  );

  if (response.status !== 200) {
    throw new AppError(502, `AI gateway returned ${response.status}`);
  }

  let parsed;
  try {
    parsed = JSON.parse(response.body);
  } catch {
    throw new AppError(502, 'AI gateway response was not valid JSON');
  }
  const content = parsed && parsed.choices && parsed.choices[0]
    && parsed.choices[0].message && parsed.choices[0].message.content;
  if (!content) throw new AppError(502, 'AI gateway response missing message content');

  let payload;
  try {
    payload = extractJson(content);
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new AppError(502, 'AI returned malformed JSON');
    }
    throw err;
  }
  return { ...validateDraftPayload(payload), model: MODEL };
}

// Exposed for unit tests.
module.exports = { generateDraft, validateDraftPayload, extractJson, buildDraftPrompt };
