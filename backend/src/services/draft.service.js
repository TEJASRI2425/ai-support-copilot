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

async function generateTicketDraft(ticketId, userId, role) {
  await assertTicketAccess(userId, role, ticketId);

  // One pending draft per ticket. Transaction + FOR UPDATE closes the race window
  // where two concurrent generates could both pass the check.
  try {
    return await db.transaction(async (trx) => {
    const [existing] = await trx('ticket_drafts')
      .where({ ticket_id: ticketId, status: 'pending' })
      .forUpdate()
      .select('id');
    if (existing) {
      throw conflict('A pending draft already exists for this ticket — reject it first to regenerate');
    }

    const detail = await ticketsService.getTicketDetail(ticketId);
    const aiResult = await llmProvider.generateDraft(
      {
        id: detail.id, subject: detail.subject, category: detail.category,
        priority: detail.priority, description: detail.description,
      },
      detail.comments,
    );

    const [id] = await trx('ticket_drafts').insert({
      ticket_id: ticketId,
      requested_by: userId,
      status: 'pending',
      category_confirmation: aiResult.category_confirmation,
      priority_suggestion: aiResult.priority_suggestion,
      summary: aiResult.summary,
      draft_reply: aiResult.draft_reply,
      ai_model: aiResult.model,
    });

    // Metrics: generation counts regardless of later outcome.
    await analyticsService.bumpSnapshot(today(), { ai_drafts_generated: 1 });

    // Read back through trx — the insert isn't committed yet, so the global
    // pool connection wouldn't see it.
    const [draft] = await trx('ticket_drafts').select(DRAFT_COLUMNS).where('id', id);
      return draft;
    });
  } catch (err) {
    // Concurrent-generate loser: MariaDB raises ER_LOCK_DEADLOCK under the
    // FOR UPDATE gap lock. Nothing was persisted — surface a typed, retryable
    // conflict instead of a 500.
    if (err && (err.code === 'ER_LOCK_DEADLOCK' || err.code === 'ER_LOCK_WAIT_TIMEOUT')) {
      throw conflict('Draft generation raced with another request — please retry');
    }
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
