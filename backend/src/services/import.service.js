// import.service.js — admin-only CSV import of historical tickets.
// Parses a header row, upserts customers by email, inserts tickets with
// external ids. Invalid rows are skipped with reasons; valid rows import.

const db = require('../config/db');
const { badRequest } = require('../middleware/error');
const {
  TICKET_CATEGORIES, TICKET_STATUSES, TICKET_PRIORITIES,
} = require('../constants');

const REQUIRED_HEADERS = ['subject', 'description', 'customer_email'];

// Minimal RFC4180-ish CSV parser: handles quoted fields with commas/newlines.
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const src = String(text || '');

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 1; } // escaped quote
        else inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row); // skip blank lines
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  return rows;
}

function toIsoOrNull(value) {
  if (!value || !value.trim()) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return undefined; // signal invalid date
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

async function importTicketsFromCsv(csvText) {
  const rows = parseCsv(csvText);
  if (rows.length < 2) throw badRequest('CSV must contain a header row and at least one data row');

  const header = rows[0].map((h) => h.trim().toLowerCase());
  for (const required of REQUIRED_HEADERS) {
    if (!header.includes(required)) {
      throw badRequest(`CSV is missing required column: ${required}`);
    }
  }

  const col = (row, name) => {
    const idx = header.indexOf(name);
    return idx === -1 ? undefined : (row[idx] !== undefined ? String(row[idx]).trim() : '');
  };

  const imported = [];
  const skipped = [];

  await db.transaction(async (trx) => {
    // Cache customer lookups by email within this import.
    const customerCache = new Map();

    for (let i = 1; i < rows.length; i += 1) {
      const rowNo = i + 1; // 1-based, +1 for header
      try {
        const subject = col(rows[i], 'subject');
        const description = col(rows[i], 'description');
        const customerEmail = (col(rows[i], 'customer_email') || '').toLowerCase();
        const customerName = col(rows[i], 'customer_name');
        const category = (col(rows[i], 'category') || 'other').toLowerCase();
        const status = (col(rows[i], 'status') || 'open').toLowerCase();
        const priority = (col(rows[i], 'priority') || 'normal').toLowerCase();
        const externalSource = col(rows[i], 'external_source');
        const externalId = col(rows[i], 'external_id');
        const createdAt = toIsoOrNull(col(rows[i], 'created_at'));
        const resolvedAt = toIsoOrNull(col(rows[i], 'resolved_at'));

        if (!subject) throw new Error('subject is empty');
        if (!description) throw new Error('description is empty');
        if (!customerEmail || !customerEmail.includes('@')) throw new Error('customer_email is missing or invalid');
        if (!TICKET_CATEGORIES.includes(category)) throw new Error(`unknown category "${category}"`);
        if (!TICKET_STATUSES.includes(status)) throw new Error(`unknown status "${status}"`);
        if (!TICKET_PRIORITIES.includes(priority)) throw new Error(`unknown priority "${priority}"`);
        if (createdAt === undefined) throw new Error('created_at is not a valid date');
        if (resolvedAt === undefined) throw new Error('resolved_at is not a valid date');
        if (status === 'resolved' && !resolvedAt) throw new Error('resolved status requires resolved_at');
        if ((externalSource && !externalId) || (!externalSource && externalId)) {
          throw new Error('external_source and external_id must be provided together');
        }

        // Customer upsert by email.
        let customerId = customerCache.get(customerEmail);
        if (!customerId) {
          const [existing] = await trx('customers').where('email', customerEmail).select('id');
          if (existing) {
            customerId = existing.id;
          } else {
            const [newId] = await trx('customers').insert({
              email: customerEmail,
              name: customerName || customerEmail.split('@')[0],
            });
            customerId = newId;
          }
          customerCache.set(customerEmail, customerId);
        }

        const [ticketId] = await trx('tickets').insert({
          subject,
          description,
          category,
          status,
          priority,
          external_source: externalSource || null,
          external_id: externalId || null,
          customer_id: customerId,
          assignee_id: null,
          resolved_at: resolvedAt,
          created_at: createdAt || trx.fn.now(),
        });
        imported.push(ticketId);
      } catch (err) {
        // Distinguish row-level validation/constraint errors (skip the row)
        // from systemic failures (abort the whole import).
        if (err && (err.code === 'ER_DUP_ENTRY')) {
          skipped.push({ row: rowNo, reason: `duplicate external id (${err.message.split('for key')[0].trim()})` });
        } else if (err && (err.code === 'ER_NO_SUCH_TABLE' || err.code === 'ER_LOCK_WAIT_TIMEOUT' || err.code === 'ER_LOCK_DEADLOCK' || err.code === 'ECONNREFUSED' || err.code === 'PROTOCOL_CONNECTION_LOST' || err.code === 'ETIMEDOUT' || /connection/i.test(err.message))) {
          throw err; // systemic — rethrow, transaction rolls back
        } else {
          skipped.push({ row: rowNo, reason: err.message });
        }
      }
    }
  });

  return { imported: imported.length, imported_ids: imported, skipped };
}

module.exports = { importTicketsFromCsv, parseCsv };
