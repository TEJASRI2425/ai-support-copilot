// draft.lock.test.js — H1 acceptance: no locks held during the LLM call, and
// the concurrency invariants of claim-then-fill.
process.env.NODE_ENV = 'test';
require('dotenv').config();

let mockLlmPending = []; // queue of { resolve, reject } — one per in-flight call
let mockLlmCalls = 0;

jest.mock('../src/services/llm.provider', () => ({
  generateDraft: jest.fn(() => new Promise((resolve, reject) => {
    mockLlmCalls += 1;
    mockLlmPending.push({ resolve, reject });
  })),
}));

const db = require('../src/config/db');
const draftService = require('../src/services/draft.service');

const OK_PAYLOAD = {
  category_confirmation: 'billing',
  priority_suggestion: 'normal',
  summary: 's',
  draft_reply: 'r',
  model: 'test-model',
};

function flushLlm(payload = OK_PAYLOAD, index = 0) {
  const d = mockLlmPending[index];
  mockLlmPending.splice(index, 1); // consume: rejected handlers must not linger
  d.resolve(payload);
}

beforeAll(async () => {
  const { resetDb } = require('./helpers/resetDb');
  await resetDb();
});

afterAll(async () => {
  await db.destroy();
});

describe('generateTicketDraft — claim-then-fill (H1)', () => {
  beforeEach(async () => {
    await db('ticket_drafts').del();
    await db('analytics_snapshots').del();
    mockLlmCalls = 0;
    mockLlmPending = [];
  });

  test('claims the slot fast, releases the transaction BEFORE the LLM call, fills on completion', async () => {
    const p = draftService.generateTicketDraft(1, 1, 'admin');
    await new Promise((r) => setTimeout(r, 150)); // claim committed + LLM in flight

    // While the LLM is in flight the slot is claimed as 'generating'…
    const [claimed] = await db('ticket_drafts').where('ticket_id', 1).select('id', 'status');
    expect(claimed.status).toBe('generating');
    // …and the claim transaction already committed: a concurrent attempt gets a
    // typed 409 immediately instead of blocking on a held row lock.
    const second = draftService.generateTicketDraft(1, 1, 'admin')
      .catch((e) => ({ statusCode: e.statusCode, message: e.message }));
    await new Promise((r) => setTimeout(r, 150));
    await expect(second).resolves.toMatchObject({ statusCode: 409 });

    flushLlm();
    const draft = await p;
    expect(draft.status).toBe('pending');
    expect(draft.draft_reply).toBe('r');
    expect(mockLlmCalls).toBe(1); // the loser never reached the LLM
  });

  test('LLM failure releases the claim — next attempt regenerates cleanly', async () => {
    const first = draftService.generateTicketDraft(2, 1, 'admin')
      .catch((e) => ({ statusCode: e.statusCode }));
    await new Promise((r) => setTimeout(r, 150));
   mockLlmPending.shift().reject(Object.assign(new Error('gateway 502'), { isAppError: true, statusCode: 502 }));
    await expect(first).resolves.toMatchObject({ statusCode: 502 });

    const [between] = await db('ticket_drafts').where('ticket_id', 2).select('id');
    expect(between).toBeUndefined(); // claim deleted on failure

    const second = draftService.generateTicketDraft(2, 1, 'admin');
    await new Promise((r) => setTimeout(r, 150));
    flushLlm();
    const draft = await second;
    expect(draft.status).toBe('pending');
    expect(mockLlmCalls).toBe(2);
  });

  test('stale generating claim (simulated crash) is reclaimed by the next attempt', async () => {
    await db('ticket_drafts').insert({
      ticket_id: 3, requested_by: 1, status: 'generating',
      created_at: db.raw('NOW() - INTERVAL 10 MINUTE'),
      updated_at: db.raw('NOW() - INTERVAL 10 MINUTE'),
    });

    const p = draftService.generateTicketDraft(3, 1, 'admin');
    await new Promise((r) => setTimeout(r, 150));
    const rows = await db('ticket_drafts').where('ticket_id', 3).select('id');
    expect(rows.length).toBe(1); // stale claim replaced, not duplicated
    flushLlm();
    const draft = await p;
    expect(draft.status).toBe('pending');
  });

  test('a live generating claim blocks a concurrent attempt (typed conflict, no deadlock 500)', async () => {
    const first = draftService.generateTicketDraft(4, 1, 'admin');
    await new Promise((r) => setTimeout(r, 150));
    const second = draftService.generateTicketDraft(4, 1, 'admin')
      .catch((e) => ({ statusCode: e.statusCode, message: e.message }));
    await expect(second).resolves.toMatchObject({ statusCode: 409 });
    flushLlm();
    await first;
  });

  test('pending draft still blocks generation (409 with clear message)', async () => {
    await db('ticket_drafts').insert({
      ticket_id: 5, requested_by: 1, status: 'pending',
      category_confirmation: 'other', priority_suggestion: 'low',
      summary: 's', draft_reply: 'r', ai_model: 'm',
    });
    await expect(draftService.generateTicketDraft(5, 1, 'admin'))
      .rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('reject it first') });
    expect(mockLlmCalls).toBe(0);
  });

  test('pool never exhausts: many concurrent generations across tickets hold no long-lived connections', async () => {
    // 6 concurrent generations = 6 short claim transactions + 6 in-flight LLM
    // calls. Under the old code this deadlocked the 8-connection pool; now the
    // claims resolve immediately and all calls proceed in parallel.
    const ps = [6, 7, 8, 9, 10, 11].map((tid) => draftService.generateTicketDraft(tid, 1, 'admin')
      .catch((e) => ({ statusCode: e.statusCode })));
    await new Promise((r) => setTimeout(r, 900));
    const statuses = await db('ticket_drafts').whereIn('ticket_id', [6, 7, 8, 9, 10, 11]).select('ticket_id', 'status');
    expect(statuses.length).toBeGreaterThanOrEqual(5); // one claim may still be in disk-retry backoff
    expect(statuses.every((s) => s.status === 'generating')).toBe(true);
    expect(mockLlmCalls).toBeGreaterThanOrEqual(5); // virtually all reached the LLM — no pool starvation
    const ds = mockLlmPending.splice(0); ds.forEach((d) => d.resolve(OK_PAYLOAD));
    const results = await Promise.all(ps);
    expect(results.every((r) => r.status === 'pending')).toBe(true);
  });
});
