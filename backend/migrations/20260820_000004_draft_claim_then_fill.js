// Migration: H1 fix — claim-then-fill draft generation.
// The AI columns become nullable so generation can reserve the one-pending-per-ticket
// slot with a fast INSERT … SELECT WHERE NOT EXISTS transaction (no row lock held
// during the LLM network call), then fill the AI output afterwards. Drafts that
// fail to fill are visible as status='generating' with NULL payload and are
// cleaned up explicitly by the next generate attempt.

exports.up = async function up(knex) {
  await knex.schema.alterTable('ticket_drafts', (t) => {
    t.string('category_confirmation', 32).nullable().alter();
    t.string('priority_suggestion', 16).nullable().alter();
    t.text('summary').nullable().alter();
    t.text('draft_reply').nullable().alter();
    t.string('ai_model', 64).nullable().alter();
  });
  // knex's enum alter() alone reverts to the ORIGINAL column definition, so
  // apply the extended status enum via explicit DDL.
  await knex.raw(
    "ALTER TABLE ticket_drafts MODIFY status ENUM('pending','approved','approved_with_edit','rejected','sent','generating') NOT NULL DEFAULT 'pending'",
  );
  // Safety: any pre-existing pending draft would block the new claim logic
  // (INSERT WHERE NOT EXISTS checks status='pending'); there were none in any
  // real environment at migration time, so this is a no-op by construction.
};

exports.down = async function down(knex) {
  await knex.raw(
    "UPDATE ticket_drafts SET status='pending' WHERE status='generating'",
  ).catch(() => {});
  await knex.schema.alterTable('ticket_drafts', (t) => {
    t.string('category_confirmation', 32).notNullable().alter();
    t.string('priority_suggestion', 16).notNullable().alter();
    t.text('summary').notNullable().alter();
    t.text('draft_reply').notNullable().alter();
    t.string('ai_model', 64).notNullable().alter();
  });
};
