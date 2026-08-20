// analytics.service.js — snapshot read/write for approval/edit stats (Phase 3 populates AI counters).
const db = require('../config/db');
const { notFound } = require('../middleware/error');

async function getLatestSnapshot() {
  const [snapshot] = await db('analytics_snapshots')
    .select()
    .orderBy('snapshot_date', 'desc')
    .limit(1);
  if (!snapshot) throw notFound('Analytics snapshot');
  return snapshot;
}

async function listSnapshots({ limit = 30 } = {}) {
  return db('analytics_snapshots')
    .select()
    .orderBy('snapshot_date', 'desc')
    .limit(Math.min(365, Math.max(1, Number(limit) || 30)));
}

// Upsert today's counters by delta — used later by the AI copilot service.
async function bumpSnapshot(date, deltas) {
  const snapshotDate = date || new Date().toISOString().slice(0, 10);
  const rows = await db('analytics_snapshots')
    .where('snapshot_date', snapshotDate)
    .select('id');
  if (rows.length === 0) {
    const [id] = await db('analytics_snapshots').insert({
      snapshot_date: snapshotDate,
      ...deltas,
    });
    return db('analytics_snapshots').where('id', id).first();
  }
  const updates = {};
  for (const [column, delta] of Object.entries(deltas)) {
    updates[column] = db.raw('?? + ?', [column, Number(delta) || 0]);
  }
  await db('analytics_snapshots').where('id', rows[0].id).update(updates);
  return db('analytics_snapshots').where('id', rows[0].id).first();
}

// ---- Dashboard aggregates (Phase 4: data-only; charts render client-side) ----

async function getDashboard() {
  const [row] = await db('analytics_snapshots')
    .select(
      db.raw('COALESCE(SUM(ai_drafts_generated), 0) AS generated'),
      db.raw('COALESCE(SUM(ai_drafts_approved), 0) AS approved'),
      db.raw('COALESCE(SUM(ai_drafts_edited), 0) AS edited'),
      db.raw('COALESCE(SUM(ai_drafts_rejected), 0) AS rejected'),
    );

  const decided = Number(row.approved) + Number(row.edited) + Number(row.rejected);
  const approvalRate = decided > 0
    ? Math.round(((Number(row.approved) + Number(row.edited)) / decided) * 100)
    : null;

  const byCategory = await db('tickets')
    .select('category', db.raw('COUNT(*) AS n'))
    .groupBy('category');

  const [res] = await db('tickets')
    .whereNotNull('resolved_at')
    .select(db.raw(
      'COALESCE(AVG(TIMESTAMPDIFF(HOUR, created_at, resolved_at)), 0) AS avg_hours',
    ));

  const [counts] = await db('tickets')
    .select(
      db.raw('COUNT(*) AS total'),
      db.raw('SUM(CASE WHEN status = "open" THEN 1 ELSE 0 END) AS open'),
      db.raw('SUM(CASE WHEN status = "pending" THEN 1 ELSE 0 END) AS pending'),
      db.raw('SUM(CASE WHEN status = "resolved" THEN 1 ELSE 0 END) AS resolved'),
    );

  return {
    ai_drafts: {
      generated: Number(row.generated),
      approved: Number(row.approved),
      edited: Number(row.edited),
      rejected: Number(row.rejected),
      approval_rate: approvalRate, // null until a draft has been decided
    },
    ticket_volume_by_category: byCategory.map((c) => ({ category: c.category, count: Number(c.n) })),
    avg_resolution_hours: Math.round(Number(res.avg_hours) * 10) / 10,
    ticket_counts: {
      total: Number(counts.total || 0),
      open: Number(counts.open || 0),
      pending: Number(counts.pending || 0),
      resolved: Number(counts.resolved || 0),
    },
  };
}

module.exports = { getLatestSnapshot, listSnapshots, bumpSnapshot, getDashboard };
