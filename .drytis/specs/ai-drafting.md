# Task: ai-drafting

## Goal
Phase 3 core feature per PRD: engineer-triggered AI draft generation for a ticket, stored
as a PENDING draft requiring explicit approval. Approval as-is vs. with-edit is logged
into analytics_snapshots (approval rate = core PRD success metric). Never auto-send.

## PRD requirements mapped
1. Inputs to the LLM: ticket category, description, prior comments (context)
2. Structured output: category_confirmation, priority_suggestion, summary,
   draft_reply (customer-facing)
3. Malformed/incomplete AI output → graceful failure: 502-style AppError, nothing saved,
   retryable. Never crash, never persist garbage.
4. Draft lifecycle: pending → approved / approved_with_edit / rejected. Draft approval is
   SEPARATE from sending; sending requires a later explicit action on an approved draft.
5. Metrics: ai_drafts_generated on generate; ai_drafts_approved / ai_drafts_edited on
   approve; ai_drafts_rejected on reject. Bumped via analytics.service.bumpSnapshot.

## New endpoint surface (all requireAuth; engineers/admins)
- POST /api/tickets/:id/drafts        → generate + store pending draft
- GET  /api/tickets/:id/drafts        → list ticket's drafts (newest first)
- GET  /api/drafts/:draftId           → single draft
- POST /api/drafts/:draftId/approve   → approve as-is OR approve-with-edit (body:
                                        { edited: bool, edited_reply?: string, edited_fields? })
- POST /api/drafts/:draftId/reject    → reject with reason
- POST /api/drafts/:draftId/send      → mark sent (only from approved states) + create
                                        public ticket_comment + bump tickets status

## DB: ticket_drafts migration (20260820_000003)
id, ticket_id FK CASCADE, requested_by FK users RESTRICT, status ENUM(pending, approved,
approved_with_edit, rejected, sent), category_confirmation VARCHAR(32), priority_suggestion
VARCHAR(16), summary TEXT, draft_reply TEXT, edited_reply TEXT NULL, rejection_reason TEXT
NULL, ai_model VARCHAR(64), generated_at, decided_at NULL, sent_at NULL, decided_by NULL,
created_at, updated_at. Indexes: (ticket_id), (status).

## Validation rules
- Generation requires auth; ticket must exist (404).
- At most ONE pending draft per ticket (409 if another exists; regenerate requires
  rejecting the old one first).
- approve: only from pending; `edited: true` requires edited_reply; edited_reply must
  differ from draft_reply to count as an edit; identical text = approved as-is.
- reject: only from pending; reason required.
- send: only from approved/approved_with_edit; sets sent_at, creates PUBLIC comment
  (author = decided_by || requested_by), and does NOT auto-resolve the ticket — status
  change remains a manual PATCH by the engineer.

## Frontend (minimal)
Ticket rows get a "Draft" link → panel: Generate button, draft display (structured fields),
Approve as-is / Approve with edit (textarea) / Reject (reason) / Send buttons. All calls
authenticated via cookie session. No fancy UI — functional panel.

## Acceptance criteria
- [ ] POST drafts generates via LLM, stores pending draft, returns structured JSON
- [ ] Draft reply NEVER auto-sent: no comment creation, no ticket status change on generate
      or approve; only the explicit /send does that
- [ ] Malformed LLM JSON → 502 {error} nothing persisted; valid-but-incomplete → 502
- [ ] One pending draft per ticket enforced (409)
- [ ] approve as-is → status approved, ai_drafts_approved +1
- [ ] approve with edit → approved_with_edit, ai_drafts_edited +1
- [ ] reject with reason → rejected, ai_drafts_rejected +1
- [ ] send from approved → sent + public comment added + no auto status change
- [ ] send from pending/rejected → 400
- [ ] Engineer with no access to ticket (not assignee, not unassigned, not admin) → 403
- [ ] Analytics snapshot counters correct after generate/approve/reject sequence
- [ ] Jest: mocked provider unit + full API integration incl. malformed JSON path
- [ ] Service-layer purity: no db/knex imports in routes
- [ ] Manual smoke test against live LLM endpoint succeeds once
- [ ] Frontend panel renders draft, allows approve/edit/reject/send

## Out of scope
Three-pane UI polish, streaming, draft regeneration history UI, Zendesk.
