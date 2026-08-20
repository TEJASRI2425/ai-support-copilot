// App.jsx — foundation skeleton: health banner + seeded ticket table (read-only).
import React, { useEffect, useState } from 'react';
import { fetchHealth, fetchTickets, fetchMeta } from './api.js';

const STATUS_LABELS = { open: 'Open', pending: 'Pending', resolved: 'Resolved' };

export default function App() {
  const [health, setHealth] = useState(null);
  const [meta, setMeta] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [error, setError] = useState(null);

  async function load() {
    try {
      const [h, m, t] = await Promise.all([
        fetchHealth(),
        fetchMeta(),
        fetchTickets({ status: statusFilter || undefined, category: categoryFilter || undefined, per_page: 100 }),
      ]);
      setHealth(h);
      setMeta(m);
      setTickets(t.data);
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function applyFilters() {
    try {
      const t = await fetchTickets({
        status: statusFilter || undefined,
        category: categoryFilter || undefined,
        per_page: 100,
      });
      setTickets(t.data);
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="page">
      <header className="banner">
        <div>
          <h1>AI Support Copilot</h1>
          <p className="subtitle">Foundation skeleton — schema, service layer &amp; seeded data</p>
        </div>
        <div className={`health ${health ? 'ok' : 'bad'}`}>
          {health
            ? <>API: <strong>{health.status}</strong> · DB: <strong>{health.database}</strong></>
            : 'checking API…'}
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      {meta && (
        <section className="stats">
          <div><span>{meta.counts.tickets}</span>tickets</div>
          <div><span>{meta.counts.users}</span>users</div>
          <div><span>{meta.counts.customers}</span>customers</div>
          <div><span>{meta.counts.ticket_comments}</span>comments</div>
        </section>
      )}

      <section className="filters">
        <label>
          Status
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All</option>
            {meta && meta.enums.ticket_statuses.map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s] || s}</option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="">All</option>
            {meta && meta.enums.ticket_categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>
        <button type="button" onClick={applyFilters}>Apply</button>
      </section>

      <table className="tickets">
        <thead>
          <tr>
            <th>#</th><th>Subject</th><th>Category</th><th>Status</th>
            <th>Priority</th><th>Customer</th><th>Assignee</th><th>External</th>
          </tr>
        </thead>
        <tbody>
          {tickets.map((t) => (
            <tr key={t.id}>
              <td>{t.id}</td>
              <td className="subject">{t.subject}</td>
              <td>{t.category}</td>
              <td><span className={`pill ${t.status}`}>{t.status}</span></td>
              <td>{t.priority}</td>
              <td>{t.customer_name}</td>
              <td>{t.assignee_name || '—'}</td>
              <td className="muted">{t.external_source ? `${t.external_source}:${t.external_id}` : '—'}</td>
            </tr>
          ))}
          {tickets.length === 0 && !error && (
            <tr><td colSpan={8} className="empty">No tickets match the current filters.</td></tr>
          )}
        </tbody>
      </table>

      <footer className="muted small">
        Phase 1 foundation. AI drafting, auth, and the full UI arrive in later phases.
      </footer>
    </main>
  );
}
