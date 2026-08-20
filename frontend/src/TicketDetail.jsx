// TicketDetail.jsx — middle pane: customer context card + conversation history.
import React from 'react';

export default function TicketDetail({ ticket, loading }) {
  if (loading) return <div className="pane-empty">Loading…</div>;
  if (!ticket) {
    return (
      <div className="pane-empty" data-testid="detail-empty">
        Select a ticket from the queue to see context and history.
      </div>
    );
  }

  return (
    <div className="detail" data-testid="detail-loaded">
      <header className="detail-head">
        <div>
          <h2 className="detail-subject">{ticket.subject}</h2>
          <div className="detail-sub muted">
            #{ticket.id} · {ticket.category} · priority {ticket.priority}
          </div>
        </div>
        <span className={`pill ${ticket.status}`}>{ticket.status}</span>
      </header>

      <div className="context-card" data-testid="context-card">
        <div className="context-row">
          <span className="context-label">Customer</span>
          <span>{ticket.customer_name || '—'}</span>
        </div>
        <div className="context-row">
          <span className="context-label">Assignee</span>
          <span>{ticket.assignee_name || 'Unassigned'}</span>
        </div>
        <div className="context-row">
          <span className="context-label">Opened</span>
          <span>{String(ticket.created_at).slice(0, 10)}</span>
        </div>
        {ticket.external_source && (
          <div className="context-row">
            <span className="context-label">External</span>
            <span className="muted">{ticket.external_source}:{ticket.external_id}</span>
          </div>
        )}
      </div>

      <div className="conversation" data-testid="conversation">
        <div className="bubble bubble-customer">
          <div className="bubble-meta">{ticket.customer_name || 'Customer'}</div>
          <p>{ticket.description}</p>
        </div>

        {(ticket.comments || []).map((c) => (
          <div
            key={c.id}
            className={`bubble ${c.author_role === 'admin' ? 'bubble-agent' : 'bubble-agent'} ${
              c.visibility === 'internal' ? 'bubble-internal' : ''
            }`}
          >
            <div className="bubble-meta">
              {c.author_name}
              {c.visibility === 'internal' && <span className="tag-internal">internal</span>}
            </div>
            <p>{c.body}</p>
          </div>
        ))}

        {(ticket.comments || []).length === 0 && (
          <div className="muted small no-comments">No replies yet.</div>
        )}
      </div>
    </div>
  );
}
