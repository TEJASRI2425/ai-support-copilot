// Core schema for AI Support Copilot.
// Tables: users, customers, tickets, ticket_comments, analytics_snapshots.
// All schema changes MUST go through migrations — never raw DDL elsewhere.

const TABLES = ['ticket_comments', 'tickets', 'customers', 'analytics_snapshots', 'users'];

exports.up = async function up(knex) {
  await knex.schema.createTable('users', (t) => {
    t.increments('id').unsigned().primary();
    t.string('name', 120).notNullable();
    t.string('email', 190).notNullable().unique();
    t.enum('role', ['support_engineer', 'admin']).notNullable().defaultTo('support_engineer');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('customers', (t) => {
    t.increments('id').unsigned().primary();
    t.string('name', 120).notNullable();
    t.string('email', 190).notNullable().unique();
    t.string('company', 120).nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('tickets', (t) => {
    t.increments('id').unsigned().primary();
    t.string('subject', 200).notNullable();
    t.text('description').notNullable();
    t.enum('category', ['billing', 'technical', 'account', 'subscription', 'refund', 'other'])
      .notNullable().defaultTo('other');
    t.enum('status', ['open', 'pending', 'resolved']).notNullable().defaultTo('open');
    t.enum('priority', ['low', 'normal', 'high', 'urgent']).notNullable().defaultTo('normal');
    // Integration readiness: nullable, uniquely identified external record (e.g. Zendesk).
    t.string('external_source', 32).nullable();
    t.string('external_id', 64).nullable();
    t.integer('customer_id').unsigned().notNullable()
      .references('id').inTable('customers').onDelete('RESTRICT');
    t.integer('assignee_id').unsigned().nullable()
      .references('id').inTable('users').onDelete('SET NULL');
    t.timestamp('resolved_at').nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());

    t.unique(['external_source', 'external_id']);
    t.index(['status'], 'idx_tickets_status');
    t.index(['category'], 'idx_tickets_category');
    t.index(['customer_id'], 'idx_tickets_customer');
    t.index(['assignee_id'], 'idx_tickets_assignee');
  });

  await knex.schema.createTable('ticket_comments', (t) => {
    t.increments('id').unsigned().primary();
    t.integer('ticket_id').unsigned().notNullable()
      .references('id').inTable('tickets').onDelete('CASCADE');
    t.integer('author_id').unsigned().notNullable()
      .references('id').inTable('users').onDelete('RESTRICT');
    t.text('body').notNullable();
    t.enum('visibility', ['public', 'internal']).notNullable().defaultTo('public');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
    t.index(['ticket_id'], 'idx_comments_ticket');
  });

  await knex.schema.createTable('analytics_snapshots', (t) => {
    t.increments('id').unsigned().primary();
    t.date('snapshot_date').notNullable().unique();
    t.integer('tickets_created').notNullable().defaultTo(0);
    t.integer('tickets_resolved').notNullable().defaultTo(0);
    // AI-draft counters stay 0 until the copilot feature lands (Phase 3).
    t.integer('ai_drafts_generated').notNullable().defaultTo(0);
    t.integer('ai_drafts_approved').notNullable().defaultTo(0);
    t.integer('ai_drafts_edited').notNullable().defaultTo(0);
    t.integer('ai_drafts_rejected').notNullable().defaultTo(0);
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
  });
};

exports.down = async function down(knex) {
  for (const table of TABLES) {
    await knex.schema.dropTableIfExists(table);
  }
};
