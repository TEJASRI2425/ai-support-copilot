// DraftWorkspace.jsx — right pane: AI draft lifecycle controls.
// Same API as Phase 3 DraftPanel; restyled for the three-pane workspace.
import React, { useEffect, useState } from 'react';
import {
  generateDraft, fetchDrafts, approveDraft, rejectDraft, sendDraft,
} from './api.js';

const STATUS_BADGE = {
  pending: 'pending',
  approved: 'resolved',
  approved_with_edit: 'resolved',
  rejected: 'open',
  sent: 'resolved',
};

export default function DraftWorkspace({ ticketId, onActivity }) {
  const [drafts, setDrafts] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [editText, setEditText] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [mode, setMode] = useState(null);

  async function load() {
    if (!ticketId) return;
    try {
      const res = await fetchDrafts(ticketId);
      setDrafts(res.data);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => { setDrafts([]); setError(null); setMode(null); load(); }, [ticketId]); // eslint-disable-line react-hooks/exhaustive-deps

  const active = drafts.find((d) => d.status === 'pending')
    || drafts.find((d) => d.status === 'approved' || d.status === 'approved_with_edit')
    || drafts[0];

  async function run(fn) {
    setBusy(true); setError(null);
    try {
      await fn();
      await load();
      if (onActivity) onActivity();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!ticketId) {
    return <div className="pane-empty" data-testid="draft-empty">Select a ticket to draft a reply.</div>;
  }

  return (
    <div className="draftws" data-testid="draftws">
      <header className="draftws-head">
        <h3>AI Draft</h3>
        {active && <span className={`pill ${STATUS_BADGE[active.status] || 'pending'}`}>{active.status}</span>}
      </header>

      {error && <div className="error">{error}</div>}

      {!active && (
        <div className="pane-empty">
          <p>No draft for this ticket yet.</p>
          <button
            type="button"
            className="primary block"
            data-testid="generate-draft"
            onClick={() => run(() => generateDraft(ticketId))}
            disabled={busy}
          >
            {busy ? 'Generating…' : 'Generate draft'}
          </button>
          <p className="muted small">Takes the ticket context + prior replies. Nothing is sent automatically.</p>
        </div>
      )}

      {active && (
        <div className="draftws-body">
          <dl className="ai-fields">
            <div><dt>Category</dt><dd>{active.category_confirmation}</dd></div>
            <div><dt>Priority</dt><dd>{active.priority_suggestion}</dd></div>
          </dl>
          <div className="ai-summary">
            <dt>Summary</dt>
            <dd>{active.summary}</dd>
          </div>
          <p className="draft-reply">{active.draft_reply}</p>

          {active.edited_reply && (
            <p className="draft-reply edited"><strong>Final:</strong> {active.edited_reply}</p>
          )}
        </div>
      )}

      {active && active.status === 'pending' && (
        <div className="draft-actions">
          <button
            type="button"
            className="primary"
            data-testid="approve-as-is"
            disabled={busy}
            onClick={() => run(() => approveDraft(active.id, { edited: false }))}
          >
            Approve as-is
          </button>
          <button
            type="button"
            data-testid="approve-with-edit"
            disabled={busy}
            onClick={() => setMode(mode === 'edit' ? null : 'edit')}
          >
            Approve with edit
          </button>
          <button
            type="button"
            className="danger ghost-danger"
            data-testid="reject-draft"
            disabled={busy}
            onClick={() => setMode(mode === 'reject' ? null : 'reject')}
          >
            Reject
          </button>

          {mode === 'edit' && (
            <div className="edit-box">
              <textarea
                rows={6}
                value={editText}
                data-testid="edit-textarea"
                placeholder="Adjust the reply…"
                onChange={(e) => setEditText(e.target.value)}
              />
              <button
                type="button"
                className="primary"
                data-testid="save-edit"
                disabled={busy || !editText.trim()}
                onClick={() => run(() => approveDraft(active.id, { edited: true, edited_reply: editText }))}
              >
                Save edit &amp; approve
              </button>
            </div>
          )}

          {mode === 'reject' && (
            <div className="edit-box">
              <input
                value={rejectReason}
                data-testid="reject-reason"
                placeholder="Reason for rejection…"
                onChange={(e) => setRejectReason(e.target.value)}
              />
              <button
                type="button"
                className="danger"
                data-testid="confirm-reject"
                disabled={busy || !rejectReason.trim()}
                onClick={() => run(() => rejectDraft(active.id, rejectReason))}
              >
                Confirm rejection
              </button>
            </div>
          )}
        </div>
      )}

      {active && (active.status === 'approved' || active.status === 'approved_with_edit') && (
        <div className="draft-actions">
          <button
            type="button"
            className="primary"
            data-testid="send-draft"
            disabled={busy}
            onClick={() => run(() => sendDraft(active.id))}
          >
            Send to customer
          </button>
          <p className="muted small">Adds a public reply to the ticket. Status stays unchanged.</p>
        </div>
      )}

      {active && active.status === 'sent' && (
        <p className="sent-note">✓ Sent {String(active.sent_at).slice(0, 16).replace('T', ' ')}</p>
      )}
    </div>
  );
}
