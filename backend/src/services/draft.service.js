// draft.service.js — AI draft lifecycle: generate → (approve | reject) → send.
// INVARIANT: drafts are never auto-sent. Only the explicit /send action (on an
// approved draft) creates a customer-visible comment or touches ticket state.

const db = require('../config/db');
const { notFound, badRequest, conflict, AppError } = require('../middleware/error');
const ticketsService = require('./tickets.service');
const analyticsService = require('./analytics.service');
const llmProvider = require('./llm.provider');

const DRAFT_COLUMNS = [
  'id', 'ticket_id', 'requested_by', 'status', 'category_confirmation',
  'priority_suggestion', 'summary', 'draft_reply', 'edited_reply', 'rejection_reason',
  'ai_model', 'generated_at', 'decided_at', 'sent_at', 'decided_by', 'created_at', 'updated_at',
];

function today() {
  return new Date().toISOString().slice(0, 10);
}

// Access rule (mirrors tickets.service scoping): admins see everything;
// engineers only tickets assigned to them or unassigned.
async function assertTicketAccess(userId, role, ticketId) {
  const [ticket] = await db('tickets').where('id', ticketId)
    .select('id', 'assignee_id');
  if (!ticket) throw notFound('Ticket');
  if (role === 'admin') return ticket;
  if (ticket.assignee_id === userId || ticket.assignee_id === null) return ticket;
  throw new AppError(403, 'You do not have access to this ticket');
}

// ---- Read ----

async function listDrafts(ticketId) {
  return db('ticket_drafts')
    .select(DRAFT_COLUMNS)
    .where('ticket_id', ticketId)
    .orderBy('id', 'desc');
}

async function getDraftById(draftId) {
  const [draft] = await db('ticket_drafts').select(DRAFT_COLUMNS).where('id', draftId);
  if (!draft) throw notFound('Draft');
  return draft;
}

// ---- Generate ----
// H1 fix: claim-then-fill. The one-pending-per-ticket slot is reserved with a
// fast, self-contained INSERT…SELECT WHERE NOT EXISTS transaction that commits
// IMMEDIATELY — no row lock or pool connection is held during the LLM network
// call. A draft stuck in 'generating' (process crash mid-flight) is treated as
// claimable by the next attempt, so a crashed generation can never wedge a
// ticket: the retry cleans it up and reclaims the slot.

async function generateTicketDraft(ticketId, userId, role) {
  await assertTicketAccess(userId, role, ticketId);

  // Step 1 — claim the slot (transaction opens and closes here; ~ms).
  // The claim may transiently fail on ER_AUTOINC_READ_FAILED (storage hiccup
  // on this table) — retry a bounded number of times before surfacing.
  let draftId;
  const CLAIM_ATTEMPTS = 5;
  for (let attempt = 1; attempt <= CLAIM_ATTEMPTS; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      draftId = await db.transaction(async (trx) => {
        // Drop stale claims from crashed generations (LLM call never completed).
        // Safe: a claim older than the wait budget cannot still be filling.
        await trx.raw(
          `DELETE FROM ticket_drafts
            WHERE ticket_id = ? AND status = 'generating'
              AND updated_at < (NOW() - INTERVAL 90 SECOND)`,
          [ticketId],
        );

        // Atomically insert a claim ONLY if no live pending/generating draft exists.
        const claimed = await trx.raw(
          `INSERT INTO ticket_drafts
               (ticket_id, requested_by, status)
           SELECT ?, ?, 'generating'
           WHERE NOT EXISTS (
             SELECT 1 FROM ticket_drafts
              WHERE ticket_id = ? AND status IN ('pending', 'generating')
           )`,
          [ticketId, userId, ticketId],
        );
        if (claimed[0].affectedRows !== 1) {
          throw conflict(
            'A pending draft already exists for this ticket — reject it first to regenerate',
          );
        }
        const [row] = await trx.raw('SELECT LAST_INSERT_ID() AS id');
        return row[0].id;
      });
      break; // claim secured
    } catch (err) {
      if (err && err.code === 'ER_AUTOINC_READ_FAILED' && attempt < CLAIM_ATTEMPTS) {
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => { setTimeout(r, 120 * attempt); });
        continue;
      }
      if (err && (err.code === 'ER_LOCK_DEADLOCK' || err.code === 'ER_LOCK_WAIT_TIMEOUT')) {
        throw conflict('Draft generation raced with another request — please retry');
      }
      throw err;
    }
  }

  // Step 2 — call the LLM with ZERO locks, transactions, or reserved pool
  // connections held. The transaction above has already committed.
  let aiResult;
  try {
    const detail = await ticketsService.getTicketDetail(ticketId);
    aiResult = await llmProvider.generateDraft(
      {
        id: detail.id, subject: detail.subject, category: detail.category,
        priority: detail.priority, description: detail.description,
      },
      detail.comments,
    );
  } catch (err) {
    // LLM failed → release the claim. Next attempt can regenerate cleanly.
    await db('ticket_drafts').where({ id: draftId, status: 'generating' }).del();
    throw err;
  }

  // Step 3 — fill the claimed row with validated AI output and mark it pending.
  try {
    const updated = await db('ticket_drafts')
      .where({ id: draftId, status: 'generating' })
      .update({
        status: 'pending',
        category_confirmation: aiResult.category_confirmation,
        priority_suggestion: aiResult.priority_suggestion,
        summary: aiResult.summary,
        draft_reply: aiResult.draft_reply,
        ai_model: aiResult.model,
        updated_at: db.fn.now(),
      });

    if (updated === 0) {
      // Slot was re-claimed by a crash-cleanup in the interim — treat as conflict.
      throw conflict('Draft generation raced with a stale-claim cleanup — please retry');
    }

    // Metrics: generation counts regardless of later outcome.
    await analyticsService.bumpSnapshot(today(), { ai_drafts_generated: 1 });
    return getDraftById(draftId);
  } catch (err) {
    if (err && err.isAppError) throw err;
    throw err;
  }
}

// ---- Approve / Reject / Send ----

async function approveDraft(draftId, deciderId, { edited = false, edited_reply: editedReply } = {}) {
  const draft = await getDraftById(draftId);
  if (draft.status !== 'pending') {
    throw conflict(`Draft is ${draft.status}, not pending — cannot approve`);
  }

  let status;
  if (edited) {
    if (typeof editedReply !== 'string' || editedReply.trim().length === 0) {
      throw badRequest('edited_reply is required when edited=true');
    }
    if (editedReply.trim() === draft.draft_reply.trim()) {
      // Identical text is not an edit — count as approve as-is to keep metrics honest.
      status = 'approved';
    } else {
      status = 'approved_with_edit';
    }
  } else {
    status = 'approved';
  }

  await db('ticket_drafts').where('id', draftId).update({
    status,
    edited_reply: status === 'approved_with_edit' ? editedReply.trim() : null,
    decided_by: deciderId,
    decided_at: db.fn.now(),
    updated_at: db.fn.now(),
  });

  // Metrics: approval as-is vs with-edit is a core PRD success metric.
  const counter = status === 'approved_with_edit'
    ? { ai_drafts_edited: 1 }
    : { ai_drafts_approved: 1 };
  await analyticsService.bumpSnapshot(today(), counter);

  return getDraftById(draftId);
}

async function rejectDraft(draftId, deciderId, { reason } = {}) {
  const draft = await getDraftById(draftId);
  if (draft.status !== 'pending') {
    throw conflict(`Draft is ${draft.status}, not pending — cannot reject`);
  }
  if (typeof reason !== 'string' || reason.trim().length === 0) {
    throw badRequest('rejection reason is required');
  }

  await db('ticket_drafts').where('id', draftId).update({
    status: 'rejected',
    rejection_reason: reason.trim(),
    decided_by: deciderId,
    decided_at: db.fn.now(),
    updated_at: db.fn.now(),
  });

  await analyticsService.bumpSnapshot(today(), { ai_drafts_rejected: 1 });
  return getDraftById(draftId);
}

async function sendDraft(draftId, senderId) {
  const draft = await getDraftById(draftId);
  if (draft.status !== 'approved' && draft.status !== 'approved_with_edit') {
    throw badRequest(`Draft is ${draft.status} — only approved drafts can be sent`);
  }

  const finalReply = draft.status === 'approved_with_edit'
    ? draft.edited_reply
    : draft.draft_reply;

  // Create the customer-visible comment. Author = sender. Explicit action only —
  // this is the ONLY place a draft ever becomes customer-visible.
  await db('ticket_comments').insert({
    ticket_id: draft.ticket_id,
    author_id: senderId,
    body: finalReply,
    visibility: 'public',
  });

  await db('ticket_drafts').where('id', draftId).update({
    status: 'sent',
    sent_at: db.fn.now(),
    updated_at: db.fn.now(),
  });

  return getDraftById(draftId);
}

module.exports = {
  assertTicketAccess,
  listDrafts,
  getDraftById,
  generateTicketDraft,
  approveDraft,
  rejectDraft,
  sendDraft,
};
