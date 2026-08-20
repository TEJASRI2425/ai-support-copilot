// App.jsx — Phase 3 shell: login gate + role-aware workspace + AI draft panel.
import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext.jsx';
import Login from './Login.jsx';
import DraftPanel from './DraftPanel.jsx';
import { fetchHealth, fetchTickets, fetchMeta, fetchUsers, fetchLatestSnapshot } from './api.js';

const STATUS_LABELS = { open: 'Open', pending: 'Pending', resolved: 'Resolved' };

function Workspace() {
  const { user, isAdmin, logout } = useAuth();
  const [health, setHealth] = useState(null);
  const [meta, setMeta] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [users, setUsers] = useState(null);          // admin only
  const [snapshot, setSnapshot] = useState(null);    // admin only
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('tickets');         // 'tickets' | 'users' | 'analytics'
  const [draftTicketId, setDraftTicketId] = useState(null);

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

  async function loadAdmin() {
    if (!isAdmin || users) return;
    try {
      const [u, s] = await Promise.all([fetchUsers(), fetchLatestSnapshot()]);
      setUsers(u.data);
      setSnapshot(s);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => { loadAdmin(); }, [isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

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
          <p className="subtitle">Ticket workspace — {user.name}</p>
        </div>
        <div className="banner-right">
          <div className={`health ${health ? 'ok' : 'bad'}`}>
            {health ? <>API: <strong>{health.status}</strong> · DB: <strong>{health.database}</strong></> : '…'}
          </div>
          <span className="pill role">{user.role === 'admin' ? 'Admin' : 'Support Engineer'}</span>
          <button type="button" className="ghost" onClick={logout}>Sign out</button>
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      <nav className="tabs">
        <button className={tab === 'tickets' ? 'on' : ''} onClick={() => setTab('tickets')}>Tickets</button>
        {isAdmin && <button className={tab === 'users' ? 'on' : ''} onClick={() => { setTab('users'); loadAdmin(); }}>Users</button>}
        {isAdmin && <button className={tab === 'analytics' ? 'on' : ''} onClick={() => { setTab('analytics'); loadAdmin(); }}>Analytics</button>}
      </nav>

      {tab === 'tickets' && (
        <>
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
                <th>Priority</th><th>Customer</th><th>Assignee</th><th>External</th><th>Draft</th>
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
              <td>
                <button
                  type="button"
                  className="ghost small"
                  data-testid={`draft-link-${t.id}`}
                  onClick={() => setDraftTicketId(t.id)}
                >
                  Draft
                </button>
              </td>
                </tr>
              ))}
              {tickets.length === 0 && !error && (
                <tr><td colSpan={8} className="empty">No tickets match the current filters.</td></tr>
              )}
            </tbody>
          </table>

          {draftTicketId && (
            <DraftPanel
              ticketId={draftTicketId}
              onClose={() => setDraftTicketId(null)}
              onDraftSent={() => load()}
            />
          )}
        </>
      )}

      {tab === 'users' && isAdmin && (
        <table className="tickets">
          <thead>
            <tr><th>#</th><th>Name</th><th>Email</th><th>Role</th><th>Created</th></tr>
          </thead>
          <tbody>
            {(users || []).map((u) => (
              <tr key={u.id}>
                <td>{u.id}</td>
                <td className="subject">{u.name}</td>
                <td>{u.email}</td>
                <td><span className="pill role">{u.role === 'admin' ? 'Admin' : 'Support Engineer'}</span></td>
                <td className="muted">{String(u.created_at).slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {tab === 'analytics' && isAdmin && snapshot && (
        <section className="stats">
          <div><span>{snapshot.snapshot_date}</span>latest snapshot</div>
          <div><span>{snapshot.tickets_created}</span>created</div>
          <div><span>{snapshot.tickets_resolved}</span>resolved</div>
          <div><span>{snapshot.ai_drafts_generated}</span>AI drafts</div>
          <div><span>{snapshot.ai_drafts_approved}</span>approved</div>
          <div><span>{snapshot.ai_drafts_edited}</span>edited</div>
          <div><span>{snapshot.ai_drafts_rejected}</span>rejected</div>
        </section>
      )}

      <footer className="muted small">
        Phase 3 — AI drafting (approve-before-send). Three-pane UI polish next phase.
      </footer>
    </main>
  );
}

function Shell() {
  const { ready, user, login } = useAuth();
  if (!ready) return <div className="loading">Loading…</div>;
  if (!user) return <Login onLogin={login} />;
  return <Workspace />;
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}

