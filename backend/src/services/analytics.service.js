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

// Counter columns bumpSnapshot may touch — allowlist guards the identifier
// interpolation below (MySQL cannot bind identifiers). Request-derived keys
// must never reach this function.
const BUMPABLE_COLUMNS = new Set([
  'tickets_created', 'tickets_resolved',
  'ai_drafts_generated', 'ai_drafts_approved', 'ai_drafts_edited', 'ai_drafts_rejected',
]);

// Upsert today's counters by delta — used later by the AI copilot service.
async function bumpSnapshot(date, deltas) {
  const snapshotDate = date || new Date().toISOString().slice(0, 10);
  // Upsert with atomic increments. INSERT ... ON DUPLICATE KEY UPDATE closes
  // the first-event-of-day race (two concurrent inserts → ER_DUP_ENTRY and a
  // lost metric under the old select-then-insert). Values are injected via
  // bound parameters only.
  const columns = Object.keys(deltas).filter((c) => BUMPABLE_COLUMNS.has(c));
  if (columns.length === 0) {
    return db('analytics_snapshots').where('snapshot_date', snapshotDate).first();
  }
  const insertValues = columns.map((c) => Number(deltas[c]) || 0); // fresh row: seed with the delta itself
  const updateExpr = columns
    .map((c) => `\`${c}\` = \`${c}\` + ?`)
    .join(', '); // existing row: increment atomically on conflict
  const params = [snapshotDate, ...insertValues, ...columns.map((c) => Number(deltas[c]) || 0)];
  await db.raw(
    `INSERT INTO analytics_snapshots (snapshot_date, ${columns.map((c) => `\`${c}\``).join(', ')})
     VALUES (?, ${columns.map(() => '?').join(', ')})
     ON DUPLICATE KEY UPDATE ${updateExpr}`,
    params,
  );
  // Re-read AFTER the upsert so the returned row includes the increment just
  // applied (the raw upsert returns no updated row).
  return db('analytics_snapshots').where('snapshot_date', snapshotDate).first();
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
