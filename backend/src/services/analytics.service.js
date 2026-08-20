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

module.exports = { getLatestSnapshot, listSnapshots, bumpSnapshot };
