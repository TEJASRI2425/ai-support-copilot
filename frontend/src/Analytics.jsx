// Analytics.jsx — admin dashboard: approval rate, category volume, avg resolution.
// Charts are inline SVG — no chart library, keeps the bundle lean.
import React, { useEffect, useState } from 'react';
import { fetchDashboard } from './api.js';

const CATEGORY_COLORS = {
  billing: '#3556c7',
  technical: '#7c3aed',
  account: '#0e7490',
  subscription: '#b45309',
  refund: '#be185d',
  other: '#6b7280',
};

function BarChart({ data }) {
  const max = Math.max(...data.map((d) => d.count), 1);
  return (
    <div className="bars" data-testid="category-bars">
      {data.map((d) => (
        <div className="bar-row" key={d.category}>
          <span className="bar-label">{d.category}</span>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{ width: `${(d.count / max) * 100}%`, background: CATEGORY_COLORS[d.category] || '#6b7280' }}
            />
          </div>
          <span className="bar-value">{d.count}</span>
        </div>
      ))}
    </div>
  );
}

export default function Analytics() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchDashboard()
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

  if (error) return <div className="error">{error}</div>;
  if (!data) return <div className="pane-empty">Loading analytics…</div>;

  const { ai_drafts: ai, ticket_counts: counts } = data;
  const approval = ai.approval_rate === null ? '—' : `${ai.approval_rate}%`;

  return (
    <div className="analytics" data-testid="analytics">
      <header className="analytics-head">
        <h2>Analytics</h2>
        <span className="muted small">from analytics_snapshots + tickets</span>
      </header>

      <div className="metric-cards">
        <div className="metric-card" data-testid="metric-approval">
          <div className="metric-value">{approval}</div>
          <div className="metric-label">AI draft approval rate</div>
          <div className="metric-sub">
            {ai.approved + ai.edited} approved of {ai.approved + ai.edited + ai.rejected} decided
            {ai.rejected > 0 && <span className="muted"> · {ai.rejected} rejected</span>}
          </div>
        </div>
        <div className="metric-card" data-testid="metric-resolution">
          <div className="metric-value">{data.avg_resolution_hours}h</div>
          <div className="metric-label">Avg resolution time</div>
          <div className="metric-sub">{counts.resolved} resolved of {counts.total}</div>
        </div>
        <div className="metric-card" data-testid="metric-volume">
          <div className="metric-value">{counts.total}</div>
          <div className="metric-label">Total tickets</div>
          <div className="metric-sub">{counts.open} open · {counts.pending} pending</div>
        </div>
        <div className="metric-card" data-testid="metric-drafts">
          <div className="metric-value">{ai.generated}</div>
          <div className="metric-label">AI drafts generated</div>
          <div className="metric-sub">{ai.edited} edited on approval</div>
        </div>
      </div>

      <div className="chart-card">
        <h3>Ticket volume by category</h3>
        <BarChart data={data.ticket_volume_by_category} />
      </div>
    </div>
  );
}
