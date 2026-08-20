// drafts.test.js — AI drafting feature: mocked LLM provider + full API integration.
process.env.NODE_ENV = 'test';
require('dotenv').config();

const request = require('supertest');
const createApp = require('../src/server');
const db = require('../src/config/db');
const llmProvider = require('../src/services/llm.provider');
const analyticsService = require('../src/services/analytics.service');
const { AppError } = require('../src/middleware/error');

const app = createApp();

// ---- Fixtures ----

const validPayload = {
  category_confirmation: 'billing',
  priority_suggestion: 'high',
  summary: 'Customer was charged twice in August and requests a refund of one charge.',
  draft_reply: 'Hello Amelia, we reviewed the double charge on your August invoice and have issued a refund for the duplicate amount. It will reach your statement within 3-5 business days.',
};

// Controllable LLM stub so tests are deterministic and never hit the network.
let llmBehavior = 'ok';
beforeEach(() => { llmBehavior = 'ok'; });
beforeAll(() => {
  jest.spyOn(llmProvider, 'generateDraft').mockImplementation(async () => {
    if (llmBehavior === 'ok') return { ...validPayload, model: 'test-model' };
    if (llmBehavior === 'malformed') throw new AppError(502, 'AI returned malformed JSON');
    if (llmBehavior === 'incomplete') throw new AppError(502, 'AI output missing or empty field: summary');
    throw new Error(`unknown llmBehavior: ${llmBehavior}`);
  });
});
afterAll(() => {
  jest.restoreAllMocks();
});

// ---- Auth setup ----

let adminCookie;
let engineerCookie;
let outsiderCookie; // engineer NOT assigned to the target ticket

async function login(email) {
  const res = await request(app).post('/api/auth/login')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ email, password: 'Copilot#2026' });
  expect(res.status).toBe(200);
  return res.headers['set-cookie'][0].split(';')[0];
}

beforeAll(async () => {
  adminCookie = await login('priya.raman@copilot.example');
  engineerCookie = await login('marcus.chen@copilot.example');
  outsiderCookie = await login('leo.fontaine@copilot.example');
});

afterAll(async () => {
  await db.destroy();
});

// Use ticket 1 (assignee 2 = Marcus, billing) as the primary target.
// Outsider = Leo (id 4), not assigned to ticket 1.

// ---- Unit: provider validation ----

describe('llm.provider.validateDraftPayload', () => {
  it('accepts a valid payload', () => {
    expect(() => llmProvider.validateDraftPayload(validPayload)).not.toThrow();
  });

  it('rejects missing fields', () => {
    const { summary, ...incomplete } = validPayload;
    expect(() => llmProvider.validateDraftPayload(incomplete)).toThrow(AppError);
  });

  it('rejects bad category enum', () => {
    expect(() => llmProvider.validateDraftPayload({
      ...validPayload, category_confirmation: 'sales',
    })).toThrow(/category_confirmation/);
  });

  it('rejects bad priority enum', () => {
    expect(() => llmProvider.validateDraftPayload({
      ...validPayload, priority_suggestion: 'asap',
    })).toThrow(/priority_suggestion/);
  });
});

describe('llm.provider.extractJson', () => {
  it('parses plain JSON', () => {
    expect(llmProvider.extractJson('{"a":1}')).toEqual({ a: 1 });
  });

  it('parses fenced JSON', () => {
    expect(llmProvider.extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it('parses JSON surrounded by prose', () => {
    expect(llmProvider.extractJson('Sure! Here it is: {"a":1} hope that helps')).toEqual({ a: 1 });
  });

  it('throws on no JSON', () => {
    expect(() => llmProvider.extractJson('no json here')).toThrow();
  });
});

// ---- API: generate ----

describe('POST /api/tickets/:id/drafts', () => {
  const cleanup = async () => {
    // Remove drafts + any draft-sent comments so tests are order-independent.
    await db('ticket_drafts').where('ticket_id', 1).del();
    await db('ticket_comments')
      .where('ticket_id', 1)
      .where('body', 'like', 'Hello Amelia, we reviewed%')
      .del();
    await db('analytics_snapshots').where('snapshot_date', db.raw('CURDATE()')).del();
  };

  beforeEach(cleanup);
  afterEach(cleanup);

  it('requires auth', async () => {
    const res = await request(app).post('/api/tickets/1/drafts')
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(res.status).toBe(401);
  });

  it('requires the CSRF header', async () => {
    const res = await request(app).post('/api/tickets/1/drafts')
      .set('Cookie', engineerCookie);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('csrf');
  });

  it('blocks an engineer without ticket access (403)', async () => {
    const res = await request(app).post('/api/tickets/1/drafts')
      .set('Cookie', outsiderCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(res.status).toBe(403);
  });

  it('generates a pending draft with structured fields (201)', async () => {
    const res = await request(app).post('/api/tickets/1/drafts')
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('pending');
    expect(res.body.category_confirmation).toBe('billing');
    expect(res.body.priority_suggestion).toBe('high');
    expect(res.body.summary).toContain('charged twice');
    expect(res.body.draft_reply).toContain('Hello Amelia');
    expect(res.body.ai_model).toBe('test-model');
  });

  it('does NOT create a comment or change ticket status on generate', async () => {
    const before = await request(app).get('/api/tickets/1').set('Cookie', adminCookie);
    const commentsBefore = before.body.comments.length;
    const statusBefore = before.body.status;

    await request(app).post('/api/tickets/1/drafts')
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest');

    const after = await request(app).get('/api/tickets/1').set('Cookie', adminCookie);
    expect(after.body.comments.length).toBe(commentsBefore);
    expect(after.body.status).toBe(statusBefore);
  });

  it('rejects a second pending draft with 409', async () => {
    const first = await request(app).post('/api/tickets/1/drafts')
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(first.status).toBe(201);

    const second = await request(app).post('/api/tickets/1/drafts')
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(second.status).toBe(409);
  });

  it('bumps ai_drafts_generated', async () => {
    const res = await request(app).post('/api/tickets/1/drafts')
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(res.status).toBe(201);
    const [row] = await db('analytics_snapshots')
      .where('snapshot_date', db.raw('CURDATE()')).select();
    expect(Number(row.ai_drafts_generated)).toBeGreaterThanOrEqual(1);
  });

  it('malformed AI JSON → 502 and nothing persisted', async () => {
    llmBehavior = 'malformed';
    const res = await request(app).post('/api/tickets/1/drafts')
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/malformed/i);

    const drafts = await db('ticket_drafts').where('ticket_id', 1);
    expect(drafts).toHaveLength(0);
  });

  it('incomplete AI output → 502 and nothing persisted', async () => {
    llmBehavior = 'incomplete';
    const res = await request(app).post('/api/tickets/1/drafts')
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(res.status).toBe(502);
    const drafts = await db('ticket_drafts').where('ticket_id', 1);
    expect(drafts).toHaveLength(0);
  });

  it('404s for a missing ticket', async () => {
    const res = await request(app).post('/api/tickets/9999/drafts')
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(res.status).toBe(404);
  });
});

// ---- API: lifecycle ----

async function makePendingDraft() {
  const res = await request(app).post('/api/tickets/1/drafts')
    .set('Cookie', engineerCookie)
    .set('X-Requested-With', 'XMLHttpRequest');
  expect(res.status).toBe(201);
  return res.body;
}

describe('POST /api/drafts/:id/approve', () => {
  const cleanup = async () => {
    await db('ticket_drafts').where('ticket_id', 1).del();
    await db('analytics_snapshots').where('snapshot_date', db.raw('CURDATE()')).del();
  };
  beforeEach(cleanup);
  afterEach(cleanup);

  it('approve as-is → status approved, ai_drafts_approved +1', async () => {
    const draft = await makePendingDraft();
    const res = await request(app).post(`/api/drafts/${draft.id}/approve`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ edited: false });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('approved');
    expect(res.body.edited_reply).toBe(null);

    const [row] = await db('analytics_snapshots')
      .where('snapshot_date', db.raw('CURDATE()')).select();
    expect(Number(row.ai_drafts_approved)).toBeGreaterThanOrEqual(1);
    expect(Number(row.ai_drafts_edited)).toBe(0);
  });

  it('approve with edit → approved_with_edit, ai_drafts_edited +1', async () => {
    const draft = await makePendingDraft();
    const res = await request(app).post(`/api/drafts/${draft.id}/approve`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ edited: true, edited_reply: 'Revised greeting and clearer refund timeline.' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('approved_with_edit');
    expect(res.body.edited_reply).toBe('Revised greeting and clearer refund timeline.');

    const [row] = await db('analytics_snapshots')
      .where('snapshot_date', db.raw('CURDATE()')).select();
    expect(Number(row.ai_drafts_edited)).toBeGreaterThanOrEqual(1);
  });

  it('edited=true without edited_reply → 400', async () => {
    const draft = await makePendingDraft();
    const res = await request(app).post(`/api/drafts/${draft.id}/approve`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ edited: true });
    expect(res.status).toBe(400);
  });

  it('identical edited_reply counts as approve as-is', async () => {
    const draft = await makePendingDraft();
    const res = await request(app).post(`/api/drafts/${draft.id}/approve`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ edited: true, edited_reply: draft.draft_reply });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('approved');
  });

  it('cannot approve twice (409)', async () => {
    const draft = await makePendingDraft();
    const first = await request(app).post(`/api/drafts/${draft.id}/approve`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ edited: false });
    expect(first.status).toBe(200);
    const second = await request(app).post(`/api/drafts/${draft.id}/approve`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ edited: false });
    expect(second.status).toBe(409);
  });
});

describe('POST /api/drafts/:id/reject', () => {
  const cleanup = async () => {
    await db('ticket_drafts').where('ticket_id', 1).del();
    await db('analytics_snapshots').where('snapshot_date', db.raw('CURDATE()')).del();
  };
  beforeEach(cleanup);
  afterEach(cleanup);

  it('reject with reason → rejected, ai_drafts_rejected +1', async () => {
    const draft = await makePendingDraft();
    const res = await request(app).post(`/api/drafts/${draft.id}/reject`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ reason: 'Tone too formal for this customer.' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('rejected');
    expect(res.body.rejection_reason).toBe('Tone too formal for this customer.');

    const [row] = await db('analytics_snapshots')
      .where('snapshot_date', db.raw('CURDATE()')).select();
    expect(Number(row.ai_drafts_rejected)).toBeGreaterThanOrEqual(1);
  });

  it('reject without reason → 400', async () => {
    const draft = await makePendingDraft();
    const res = await request(app).post(`/api/drafts/${draft.id}/reject`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({});
    expect(res.status).toBe(400);
  });

  it('after reject, a new draft can be generated (no pending conflict)', async () => {
    const draft = await makePendingDraft();
    await request(app).post(`/api/drafts/${draft.id}/reject`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ reason: 'regenerate' });
    const fresh = await request(app).post('/api/tickets/1/drafts')
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(fresh.status).toBe(201);
  });
});

describe('POST /api/drafts/:id/send', () => {
  const cleanup = async () => {
    await db('ticket_drafts').where('ticket_id', 1).del();
    await db('ticket_comments')
      .where('ticket_id', 1)
      .where('body', 'like', 'Hello Amelia, we reviewed%')
      .del();
    await db('analytics_snapshots').where('snapshot_date', db.raw('CURDATE()')).del();
  };
  beforeEach(cleanup);
  afterEach(cleanup);

  it('send from approved → sent + public comment + NO auto status change', async () => {
    const draft = await makePendingDraft();
    await request(app).post(`/api/drafts/${draft.id}/approve`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ edited: false });

    const res = await request(app).post(`/api/drafts/${draft.id}/send`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('sent');
    expect(res.body.sent_at).toBeTruthy();

    const detail = await request(app).get('/api/tickets/1').set('Cookie', adminCookie);
    const sentComment = detail.body.comments.find(
      (c) => c.body === validPayload.draft_reply,
    );
    expect(sentComment).toBeDefined();
    expect(sentComment.visibility).toBe('public');
    expect(sentComment.author_name).toBe('Marcus Chen');
    // Status must not have auto-changed (ticket 1 is open; stays open).
    expect(detail.body.status).toBe('open');
  });

  it('send from approved_with_edit uses the edited text', async () => {
    const draft = await makePendingDraft();
    await request(app).post(`/api/drafts/${draft.id}/approve`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ edited: true, edited_reply: 'EDITED FINAL TEXT for send test.' });

    const res = await request(app).post(`/api/drafts/${draft.id}/send`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(res.status).toBe(200);

    const detail = await request(app).get('/api/tickets/1').set('Cookie', adminCookie);
    expect(detail.body.comments.some((c) => c.body === 'EDITED FINAL TEXT for send test.')).toBe(true);
  });

  it('send from pending → 400', async () => {
    const draft = await makePendingDraft();
    const res = await request(app).post(`/api/drafts/${draft.id}/send`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/only approved drafts/i);
  });

  it('send from rejected → 400', async () => {
    const draft = await makePendingDraft();
    await request(app).post(`/api/drafts/${draft.id}/reject`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ reason: 'no' });
    const res = await request(app).post(`/api/drafts/${draft.id}/send`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(res.status).toBe(400);
  });

  it('send twice → 400 (already sent)', async () => {
    const draft = await makePendingDraft();
    await request(app).post(`/api/drafts/${draft.id}/approve`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ edited: false });
    await request(app).post(`/api/drafts/${draft.id}/send`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    const again = await request(app).post(`/api/drafts/${draft.id}/send`)
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(again.status).toBe(400);
  });
});

describe('GET draft endpoints', () => {
  const cleanup = async () => { await db('ticket_drafts').where('ticket_id', 1).del(); };
  beforeEach(cleanup);
  afterEach(cleanup);

  it('lists drafts for a ticket (newest first)', async () => {
    await makePendingDraft();
    await makePendingDraft().catch(() => {}); // second generate 409s — ignore
    const res = await request(app).get('/api/tickets/1/drafts')
      .set('Cookie', engineerCookie);
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data[0].status).toBe('pending');
  });

  it('blocks listing for an outsider engineer (403)', async () => {
    await makePendingDraft();
    const res = await request(app).get('/api/tickets/1/drafts')
      .set('Cookie', outsiderCookie);
    expect(res.status).toBe(403);
  });

  it('GET /api/drafts/:draftId returns the draft', async () => {
    const draft = await makePendingDraft();
    const res = await request(app).get(`/api/drafts/${draft.id}`)
      .set('Cookie', engineerCookie);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(draft.id);
  });

  it('GET /api/drafts/:draftId 404s for missing draft', async () => {
    const res = await request(app).get('/api/drafts/99999')
      .set('Cookie', engineerCookie);
    expect(res.status).toBe(404);
  });
});
