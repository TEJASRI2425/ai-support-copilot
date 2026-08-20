// App.jsx — Phase 4 shell: login gate → role-aware workspace.
// Workspace = three-pane (queue | detail | draft). Admin also gets Analytics + Import.
import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext.jsx';
import Login from './Login.jsx';
import WorkspaceLayout from './WorkspaceLayout.jsx';
import TicketQueue from './TicketQueue.jsx';
import TicketDetail from './TicketDetail.jsx';
import DraftWorkspace from './DraftWorkspace.jsx';
import Analytics from './Analytics.jsx';
import CsvImport from './CsvImport.jsx';
import { fetchHealth, fetchTickets, fetchMeta, fetchTicket } from './api.js';

function ThreePaneWorkspace() {
  const { user, isAdmin, logout } = useAuth();
  const [health, setHealth] = useState(null);
  const [meta, setMeta] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [tab, setTab] = useState('workspace'); // 'workspace' | 'analytics' | 'import'
  const [error, setError] = useState(null);

  async function loadTickets() {
    try {
      const [h, m, t] = await Promise.all([
        fetchHealth(),
        fetchMeta(),
        fetchTickets({ per_page: 100 }),
      ]);
      setHealth(h);
      setMeta(m);
      setTickets(t.data);
      setError(null);
      return t.data;
    } catch (err) {
      setError(err.message);
      return [];
    }
  }

  useEffect(() => { loadTickets(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function selectTicket(id) {
    setSelectedId(id);
    setDetailLoading(true);
    try {
      const d = await fetchTicket(id);
      setDetail(d);
    } catch (err) {
      setError(err.message);
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }

  // After draft sent / ticket activity: refresh detail + queue.
  async function onActivity() {
    if (selectedId) {
      try { setDetail(await fetchTicket(selectedId)); } catch (_) { /* handled by panel */ }
    }
    await loadTickets();
  }

  async function onImported() {
    // Refresh queue data silently — stay on the Import tab so the result
    // summary (imported/skipped + reasons) stays visible.
    await loadTickets();
  }

  function onGoToWorkspace() {
    setTab('workspace');
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">◈</span>
          <span className="brand-name">Support Copilot</span>
        </div>

        <nav className="tabs">
          <button
            type="button"
            className={`tab ${tab === 'workspace' ? 'tab-active' : ''}`}
            onClick={() => setTab('workspace')}
          >
            Workspace
          </button>
          {isAdmin && (
            <button
              type="button"
              className={`tab ${tab === 'analytics' ? 'tab-active' : ''}`}
              onClick={() => setTab('analytics')}
              data-testid="tab-analytics"
            >
              Analytics
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              className={`tab ${tab === 'import' ? 'tab-active' : ''}`}
              onClick={() => setTab('import')}
              data-testid="tab-import"
            >
              Import
            </button>
          )}
        </nav>

        <div className="topbar-right">
          {health && (
            <span className={`health ${health.status === 'ok' ? 'ok' : 'bad'}`} title="API status">
              {health.status === 'ok' ? '● online' : '● offline'}
            </span>
          )}
          <span className="user-chip">
            {user.name}
            <span className="user-role">{isAdmin ? 'Admin' : 'Engineer'}</span>
          </span>
          <button type="button" className="ghost small" onClick={logout}>Sign out</button>
        </div>
      </header>

      {error && <div className="banner-error" role="alert">{error}</div>}

      <main className="content">
        {tab === 'workspace' && (
          <WorkspaceLayout
            queue={(
              <TicketQueue
                tickets={tickets}
                selectedId={selectedId}
                onSelect={selectTicket}
                categories={meta ? meta.enums.ticket_categories : []}
                onRefresh={loadTickets}
                busy={detailLoading}
              />
            )}
            detail={(
              <TicketDetail ticket={detail} loading={detailLoading} />
            )}
            draft={(
              <DraftWorkspace ticketId={selectedId} onActivity={onActivity} />
            )}
          />
        )}

        {tab === 'analytics' && isAdmin && <Analytics />}

        {tab === 'import' && isAdmin && (
          <CsvImport onImported={onImported} onGoToWorkspace={onGoToWorkspace} />
        )}
      </main>

      <footer className="muted small app-footer">
        AI drafts always require explicit approval before sending.
      </footer>
    </div>
  );
}

function Shell() {
  const { user, ready, login } = useAuth();
  if (!ready) return <div className="boot">Loading…</div>;
  if (!user) return <Login onLogin={login} />;
  return <ThreePaneWorkspace />;
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
