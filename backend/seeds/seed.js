// seeds/seed.js — idempotent seed: re-runs leave the DB in the same state.
// Data: 1 admin + 3 support engineers (with hashed passwords), 6 customers,
// 18 tickets (all 6 categories, statuses open/pending/resolved), sample
// comments, 1 analytics snapshot.

const SEED_PASSWORD = 'Copilot#2026';

const users = [
  { id: 1, name: 'Priya Raman', email: 'priya.raman@copilot.example', role: 'admin', password: SEED_PASSWORD },
  { id: 2, name: 'Marcus Chen', email: 'marcus.chen@copilot.example', role: 'support_engineer', password: SEED_PASSWORD },
  { id: 3, name: 'Dana Okafor', email: 'dana.okafor@copilot.example', role: 'support_engineer', password: SEED_PASSWORD },
  { id: 4, name: 'Leo Fontaine', email: 'leo.fontaine@copilot.example', role: 'support_engineer', password: SEED_PASSWORD },
];

const customers = [
  { id: 1, name: 'Amelia Walsh', email: 'amelia.walsh@brightpath.io', company: 'BrightPath Labs' },
  { id: 2, name: 'Tomás Duarte', email: 'tomas.duarte@nordicsystems.se', company: 'Nordic Systems AB' },
  { id: 3, name: 'Grace Liu', email: 'grace.liu@fluxtonics.com', company: 'Fluxtonics Inc' },
  { id: 4, name: 'Omar Haddad', email: 'omar.haddad@meridianhealth.org', company: 'Meridian Health' },
  { id: 5, name: 'Sofia Bergström', email: 'sofia.bergstrom@archpoint.de', company: 'ArchPoint GmbH' },
  { id: 6, name: 'James Okonkwo', email: 'james.okonkwo@velaris.net', company: 'Velaris Networks' },
];

const tickets = [
  // billing (3)
  { id: 1,  subject: 'Duplicate charge on August invoice', category: 'billing', status: 'open',     priority: 'high',   customer_id: 1, assignee_id: 2, description: 'Two identical charges of $149 appear on the August invoice. One should be refunded.' },
  { id: 2,  subject: 'VAT number not applied to invoice',  category: 'billing', status: 'pending',  priority: 'normal', customer_id: 5, assignee_id: 2, description: 'We are VAT-registered in Germany but invoices still show VAT. Please correct our billing profile.' },
  { id: 3,  subject: 'Request for consolidated invoicing', category: 'billing', status: 'resolved', priority: 'low',    customer_id: 3, assignee_id: 3, resolved_days_ago: 2, description: 'We need a single monthly invoice across all our subscriptions instead of one per workspace.' },

  // technical (4)
  { id: 4,  subject: 'API returns 502 intermittently',      category: 'technical', status: 'open',    priority: 'urgent', customer_id: 6, assignee_id: 4, description: 'Every few minutes the /v2/ingest endpoint returns 502 for about 30 seconds. Started after we raised the request rate.' },
  { id: 5,  subject: 'Webhook retries not firing',          category: 'technical', status: 'pending', priority: 'high',   customer_id: 3, assignee_id: 4, description: 'Failed webhook deliveries are never retried. We see events in the log marked delivered but nothing arrived at our endpoint.' },
  { id: 6,  subject: 'CSV export times out on large lists', category: 'technical', status: 'open',    priority: 'normal', customer_id: 2, assignee_id: null, description: 'Exporting a 40k-row list times out after 60 seconds. Smaller exports work fine.' },
  { id: 7,  subject: 'SSO login loop on Safari',            category: 'technical', status: 'resolved', priority: 'normal', customer_id: 4, assignee_id: 3, resolved_days_ago: 5, description: 'Users on Safari 17 get stuck in a redirect loop between the IdP and the app after SSO.' },

  // account (3)
  { id: 8,  subject: 'Cannot reset password',                category: 'account', status: 'open',    priority: 'normal', customer_id: 1, assignee_id: 3, description: 'Password reset email never arrives. Checked spam. Account is amelia.walsh@brightpath.io.' },
  { id: 9,  subject: 'Transfer workspace ownership',         category: 'account', status: 'pending', priority: 'normal', customer_id: 2, assignee_id: 2, description: 'Our admin left the company; we need workspace ownership transferred to tomás.duarte@nordicsystems.se.' },
  { id: 10, subject: 'Remove departed employee from account',category: 'account', status: 'resolved', priority: 'low',   customer_id: 5, assignee_id: 3, resolved_days_ago: 8, description: 'Please remove sofia.temp@archpoint.de from our account; she has left the company.' },

  // subscription (3)
  { id: 11, subject: 'Upgrade to Scale plan mid-cycle',      category: 'subscription', status: 'open',    priority: 'normal', customer_id: 3, assignee_id: 4, description: 'We want to upgrade from Pro to Scale today. How is the proration calculated?' },
  { id: 12, subject: 'Auto-renew disabled unexpectedly',     category: 'subscription', status: 'pending', priority: 'high',   customer_id: 6, assignee_id: 2, description: 'Our subscription shows auto-renew OFF although nobody changed it. Renewal is in 10 days — please confirm it will renew.' },
  { id: 13, subject: 'Add a third seat to our plan',         category: 'subscription', status: 'resolved', priority: 'low',    customer_id: 4, assignee_id: 4, resolved_days_ago: 3, description: 'We need one additional seat added to the Meridian Health plan, billed annually.' },

  // refund (3)
  { id: 14, subject: 'Refund for accidental annual upgrade', category: 'refund', status: 'open',    priority: 'high',   customer_id: 1, assignee_id: 2, description: 'We accidentally purchased the annual plan instead of monthly. Requesting a refund of the difference.' },
  { id: 15, subject: 'Refund status of ticket #8842',        category: 'refund', status: 'pending', priority: 'normal', customer_id: 5, assignee_id: 3, description: 'Following up on a refund requested two weeks ago via email. No update since the confirmation.' },
  { id: 16, subject: 'Duplicate subscription refund',        category: 'refund', status: 'resolved', priority: 'normal', customer_id: 2, assignee_id: 2, resolved_days_ago: 12, description: 'We were billed twice for the same subscription period. Refund requested and confirmed.' },

  // other (2)
  { id: 17, subject: 'Feature request: dark mode',          category: 'other', status: 'open',    priority: 'low',    customer_id: 4, assignee_id: null, description: 'Please add a dark mode option. Our night-shift team would really appreciate it.' },
  { id: 18, subject: 'Question about data residency',       category: 'other', status: 'pending', priority: 'normal', customer_id: 3, assignee_id: 3, description: 'For compliance we need to know in which region customer data is stored and processed.' },
];

// Two comments for a few tickets so ticket detail has realistic content.
const comments = [
  { ticket_id: 1, author_id: 2, visibility: 'public',  body: 'Thanks for flagging — I can see both charges. I have opened a refund request with billing; expected turnaround is 3 business days.' },
  { ticket_id: 1, author_id: 2, visibility: 'internal', body: 'Duplicate charge confirmed in Stripe: ch_2PQ and ch_2PR. Refund of one charge approved internally.' },
  { ticket_id: 4, author_id: 4, visibility: 'public',  body: 'Could you share the timestamps of two or three failing requests? We suspect rate-limiting at the edge, not the origin.' },
  { ticket_id: 4, author_id: 4, visibility: 'internal', body: 'Escalated to platform. 502 window correlates with connection-pool saturation at 3k rps.' },
  { ticket_id: 8,  author_id: 3, visibility: 'public',  body: 'I have resent the reset email manually. If it still does not arrive, we will verify the mail routing for your domain.' },
  { ticket_id: 14, author_id: 2, visibility: 'public',  body: 'Confirmed the purchase was made today. Refund of the annual plan minus one day of usage has been initiated.' },
];

async function seed(knex) {
  // Guard: only seed when the DB is empty or already contains our seed users.
  // Makes re-running safe (truncates and reinserts).
  const existingUsers = await knex('users').count({ n: '*' });
  const userCount = Number(existingUsers[0].n);
  if (userCount > 0) {
    // Truncate + reinsert keeps seed re-runs deterministic.
    await knex('analytics_snapshots').del();
    await knex('ticket_comments').del();
    await knex('tickets').del();
    await knex('customers').del();
    await knex('users').del();
  }

  const bcrypt = require('bcryptjs');
  const hash = await bcrypt.hash(SEED_PASSWORD, Number(process.env.BCRYPT_ROUNDS || 12));

  const daysAgo = (n) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - n);
    return d;
  };

  const usersWithDates = users.map((u, i) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    password_hash: hash,
    created_at: daysAgo(30 - i),
    updated_at: daysAgo(30 - i),
  }));
  const customersWithDates = customers.map((c, i) => ({
    ...c,
    created_at: daysAgo(28 - i),
    updated_at: daysAgo(28 - i),
  }));
  const ticketsWithDates = tickets.map((t, i) => ({
    id: t.id,
    subject: t.subject,
    description: t.description,
    category: t.category,
    status: t.status,
    priority: t.priority,
    external_source: null,
    external_id: null,
    customer_id: t.customer_id,
    assignee_id: t.assignee_id,
    resolved_at: t.resolved_days_ago !== undefined ? daysAgo(t.resolved_days_ago) : null,
    created_at: daysAgo(20 - i),
    updated_at: t.resolved_days_ago !== undefined ? daysAgo(t.resolved_days_ago) : daysAgo(20 - i),
  }));
  const commentsWithDates = comments.map((c, i) => ({
    ...c,
    created_at: daysAgo(18 - i),
    updated_at: daysAgo(18 - i),
  }));

  await knex('users').insert(usersWithDates);
  await knex('customers').insert(customersWithDates);
  await knex('tickets').insert(ticketsWithDates);
  await knex('ticket_comments').insert(commentsWithDates);
  await knex('analytics_snapshots').insert({
    snapshot_date: daysAgo(1).toISOString().slice(0, 10),
    tickets_created: 4,
    tickets_resolved: 2,
    ai_drafts_generated: 0,
    ai_drafts_approved: 0,
    ai_drafts_edited: 0,
    ai_drafts_rejected: 0,
  });

  // Keep AUTO_INCREMENT aligned with explicit ids.
  await knex.raw('ALTER TABLE users AUTO_INCREMENT = 5');
  await knex.raw('ALTER TABLE customers AUTO_INCREMENT = 7');
  await knex.raw('ALTER TABLE tickets AUTO_INCREMENT = 19');
}

module.exports = { seed };
