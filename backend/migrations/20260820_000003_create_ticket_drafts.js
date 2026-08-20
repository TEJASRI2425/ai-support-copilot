// Migration: ticket_drafts — AI draft lifecycle per Phase 3 spec.
// status: pending → approved | approved_with_edit | rejected; approved* → sent.

exports.up = async function up(knex) {
  await knex.schema.createTable('ticket_drafts', (t) => {
    t.increments('id').unsigned().primary();
    t.integer('ticket_id').unsigned().notNullable()
      .references('id').inTable('tickets').onDelete('CASCADE');
    t.integer('requested_by').unsigned().notNullable()
      .references('id').inTable('users').onDelete('RESTRICT');
    t.enum('status', ['pending', 'approved', 'approved_with_edit', 'rejected', 'sent'])
      .notNullable().defaultTo('pending');
    // Structured AI output (validated before insert)
    t.string('category_confirmation', 32).notNullable();
    t.string('priority_suggestion', 16).notNullable();
    t.text('summary').notNullable();
    t.text('draft_reply').notNullable();
    // Edit/approval trail
    t.text('edited_reply').nullable();
    t.text('rejection_reason').nullable();
    t.string('ai_model', 64).notNullable();
    t.timestamp('generated_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('decided_at').nullable();
    t.timestamp('sent_at').nullable();
    t.integer('decided_by').unsigned().nullable()
      .references('id').inTable('users').onDelete('SET NULL');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
    t.index(['ticket_id'], 'idx_drafts_ticket');
    t.index(['status'], 'idx_drafts_status');
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('ticket_drafts');
};
