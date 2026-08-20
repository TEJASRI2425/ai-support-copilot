// DraftPanel.jsx — minimal Phase 3 UI: generate + view + approve/edit/reject/send.
// Full three-pane workspace polish is Phase 4.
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

export default function DraftPanel({ ticketId, onClose, onDraftSent }) {
  const [drafts, setDrafts] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [editText, setEditText] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [mode, setMode] = useState(null); // 'edit' | 'reject'

  async function load() {
    try {
      const res = await fetchDrafts(ticketId);
      setDrafts(res.data);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => { load(); }, [ticketId]); // eslint-disable-line react-hooks/exhaustive-deps

  const active = drafts.find((d) => d.status === 'pending')
    || drafts.find((d) => d.status === 'approved' || d.status === 'approved_with_edit')
    || drafts[0];

  async function onGenerate() {
    setBusy(true); setError(null);
    try {
      await generateDraft(ticketId);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onApprove(edited, editedReply) {
    setBusy(true); setError(null);
    try {
      await approveDraft(active.id, edited ? { edited: true, edited_reply: editedReply } : { edited: false });
      setMode(null);
      setEditText('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onReject() {
    setBusy(true); setError(null);
    try {
      await rejectDraft(active.id, rejectReason);
      setMode(null);
      setRejectReason('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onSend() {
    setBusy(true); setError(null);
    try {
      await sendDraft(active.id);
      await load();
      if (onDraftSent) onDraftSent();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="draft-panel" data-testid="draft-panel">
      <header>
        <h3>AI Draft — Ticket #{ticketId}</h3>
        {onClose && (
          <button type="button" className="ghost small" onClick={onClose}>Close</button>
        )}
      </header>

      {error && <div className="error">{error}</div>}

      {!active && (
        <div className="empty">
          <p>No drafts yet.</p>
          <button type="button" className="primary" onClick={onGenerate} disabled={busy}>
            {busy ? 'Generating…' : 'Generate AI Draft'}
          </button>
        </div>
      )}

      {active && (
        <div className="draft-body">
          <div className="draft-fields">
            <div><strong>Category confirmation:</strong> {active.category_confirmation}</div>
            <div><strong>Priority suggestion:</strong> {active.priority_suggestion}</div>
            <div><strong>Summary:</strong> {active.summary}</div>
          </div>
          <p className="draft-reply">{active.draft_reply}</p>

          {active.edited_reply && (
            <p className="draft-reply edited">
              <strong>Final (edited):</strong> {active.edited_reply}
            </p>
          )}

          <div className="draft-meta">
            <span className={`pill ${STATUS_BADGE[active.status] || 'pending'}`}>{active.status}</span>
            <span className="muted small">model: {active.ai_model}</span>
          </div>
        </div>
      )}

      {active && active.status === 'pending' && (
        <div className="draft-actions">
          <button type="button" className="primary" disabled={busy} onClick={() => onApprove(false)}>
            Approve as-is
          </button>
          <button type="button" disabled={busy} onClick={() => setMode(mode === 'edit' ? null : 'edit')}>
            Approve with edit
          </button>
          <button type="button" className="danger" disabled={busy} onClick={() => setMode(mode === 'reject' ? null : 'reject')}>
            Reject
          </button>

          {mode === 'edit' && (
            <div className="edit-box">
              <textarea
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                placeholder="Edit the draft reply…"
                rows={5}
              />
              <button
                type="button"
                className="primary"
                disabled={busy || !editText.trim()}
                onClick={() => onApprove(true, editText)}
              >
                Save edit &amp; approve
              </button>
            </div>
          )}

          {mode === 'reject' && (
            <div className="edit-box">
              <input
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Why are you rejecting this draft?"
              />
              <button
                type="button"
                className="danger"
                disabled={busy || !rejectReason.trim()}
                onClick={onReject}
              >
                Confirm rejection
              </button>
            </div>
          )}
        </div>
      )}

      {active && (active.status === 'approved' || active.status === 'approved_with_edit') && (
        <div className="draft-actions">
          <button type="button" className="primary" disabled={busy} onClick={onSend}>
            Send to customer
          </button>
        </div>
      )}
    </section>
  );
}
