// TicketQueue.jsx — left pane: search, status chips, ticket list.
import React, { useState } from 'react';

const STATUS_CHIPS = ['all', 'open', 'pending', 'resolved'];

export default function TicketQueue({
  tickets, selectedId, onSelect, categories, onRefresh, busy,
}) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('all');

  const filtered = tickets.filter((t) => {
    if (status !== 'all' && t.status !== status) return false;
    if (category !== 'all' && t.category !== category) return false;
    if (query) {
      const q = query.toLowerCase();
      const hay = `${t.subject} ${t.customer_name || ''} ${t.id}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="queue">
      <div className="queue-head">
        <input
          className="queue-search"
          type="search"
          placeholder="Search tickets…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search tickets"
        />
        <button
          type="button"
          className="ghost small"
          onClick={onRefresh}
          disabled={busy}
          title="Refresh"
        >
          ↻ Refresh
        </button>
      </div>

      <div className="chip-row" role="tablist" aria-label="Filter by status">
        {STATUS_CHIPS.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={status === s}
            className={`chip ${status === s ? 'chip-active' : ''}`}
            data-testid={`chip-${s}`}
            onClick={() => setStatus(s)}
          >
            {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
          </button>
        ))}
      </div>

      <div className="chip-row">
        <select
          className="queue-select"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter by category"
        >
          <option value="all">All categories</option>
          {(categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <ul className="queue-list" data-testid="queue-list">
        {filtered.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              className={`queue-item ${selectedId === t.id ? 'queue-item-active' : ''}`}
              data-testid={`queue-item-${t.id}`}
              onClick={() => onSelect(t.id)}
            >
              <div className="queue-item-top">
                <span className="queue-id">#{t.id}</span>
                <span className={`pill ${t.status}`}>{t.status}</span>
              </div>
              <div className="queue-subject">{t.subject}</div>
              <div className="queue-meta">
                <span>{t.customer_name || 'Unknown'}</span>
                <span className="muted">· {t.category}</span>
              </div>
            </button>
          </li>
        ))}
        {filtered.length === 0 && (
          <li className="queue-empty">No tickets match.</li>
        )}
      </ul>
    </div>
  );
}
