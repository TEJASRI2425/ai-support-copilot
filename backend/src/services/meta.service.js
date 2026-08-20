// meta.service.js — ALL meta data access (counts come from services).
const db = require('../config/db');

async function getMeta() {
  const [[users], [customers], [tickets], [comments]] = await Promise.all([
    db('users').count({ n: '*' }),
    db('customers').count({ n: '*' }),
    db('tickets').count({ n: '*' }),
    db('ticket_comments').count({ n: '*' }),
  ]);
  return {
    users: Number(users.n),
    customers: Number(customers.n),
    tickets: Number(tickets.n),
    ticket_comments: Number(comments.n),
  };
}

module.exports = { getMeta };
