// WorkspaceLayout.jsx — three-pane shell: queue | detail | draft.
// Linear/Intercom-minimal aesthetic: light borders, generous padding, no clutter.
import React from 'react';

export default function WorkspaceLayout({ queue, detail, draft }) {
  return (
    <div className="workspace-grid" data-testid="workspace-grid">
      <aside className="pane pane-queue" data-testid="pane-queue">{queue}</aside>
      <section className="pane pane-detail" data-testid="pane-detail">{detail}</section>
      <aside className="pane pane-draft" data-testid="pane-draft">{draft}</aside>
    </div>
  );
}
