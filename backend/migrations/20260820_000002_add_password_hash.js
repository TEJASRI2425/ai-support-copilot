// Phase 2: add password_hash to users (nullable — legacy rows backfilled by the seed).
exports.up = async function up(knex) {
  await knex.schema.alterTable('users', (t) => {
    t.string('password_hash', 100).nullable().after('role');
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('users', (t) => {
    t.dropColumn('password_hash');
  });
};
