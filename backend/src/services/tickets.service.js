// tickets.service.js — ALL ticket data access. Routes must never touch knex directly.
const db = require('../config/db');
const { notFound, badRequest } = require('../middleware/error');
const {
  TICKET_CATEGORIES, TICKET_STATUSES, TICKET_PRIORITIES,
} = require('../constants');

// The canonical ticket projection with joined human-readable names.
const TICKET_COLUMNS = [
  'tickets.id',
  'tickets.subject',
  'tickets.description',
  'tickets.category',
  'tickets.status',
  'tickets.priority',
  'tickets.external_source',
  'tickets.external_id',
  'tickets.customer_id',
  'tickets.assignee_id',
  'tickets.resolved_at',
  'tickets.created_at',
  'tickets.updated_at',
  db.raw('customer.name as customer_name'),
  db.raw('assignee.name as assignee_name'),
];

function baseQuery() {
  return db('tickets')
    .leftJoin('customers as customer', 'customer.id', 'tickets.customer_id')
    .leftJoin('users as assignee', 'assignee.id', 'tickets.assignee_id')
    .select(TICKET_COLUMNS);
}

// ---- Read ----

async function listTickets(filters = {}, pagination = {}) {
  const { status, category, assignee_id: assigneeId, customer_id: customerId, q } = filters;
  const page = Math.max(1, Number(pagination.page) || 1);
  const perPage = Math.min(100, Math.max(1, Number(pagination.per_page) || 20));

  // Validate enum filters up front so bad values 400 instead of silently matching nothing.
  if (status !== undefined && !TICKET_STATUSES.includes(status)) {
    throw badRequest(`status must be one of: ${TICKET_STATUSES.join(', ')}`);
  }
  if (category !== undefined && !TICKET_CATEGORIES.includes(category)) {
    throw badRequest(`category must be one of: ${TICKET_CATEGORIES.join(', ')}`);
  }
  if (assigneeId !== undefined && !Number.isInteger(Number(assigneeId))) {
    throw badRequest('assignee_id must be an integer');
  }
  if (customerId !== undefined && !Number.isInteger(Number(customerId))) {
    throw badRequest('customer_id must be an integer');
  }

  const where = {};
  if (status) where['tickets.status'] = status;
  if (category) where['tickets.category'] = category;
  if (assigneeId) where['tickets.assignee_id'] = assigneeId;
  if (customerId) where['tickets.customer_id'] = customerId;

  const base = db('tickets').where(where);
  if (q) {
    base.andWhere((builder) => {
      builder.where('tickets.subject', 'like', `%${q}%`)
        .orWhere('tickets.description', 'like', `%${q}%`);
    });
  }

  const [{ total: totalCount }] = await base.clone().count({ total: '*' });
  const total = Number(totalCount);
  const rows = await base.clone()
    .leftJoin('customers as customer', 'customer.id', 'tickets.customer_id')
    .leftJoin('users as assignee', 'assignee.id', 'tickets.assignee_id')
    .select(TICKET_COLUMNS)
    .orderBy('tickets.id')
    .limit(perPage)
    .offset((page - 1) * perPage);

  return {
    data: rows,
    pagination: {
      page,
      per_page: perPage,
      total,
      total_pages: Math.ceil(total / perPage) || 0,
    },
  };
}

async function getTicketById(id) {
  const [ticket] = await baseQuery().where('tickets.id', id);
  if (!ticket) throw notFound('Ticket');
  return ticket;
}

async function getTicketDetail(id) {
  const ticket = await getTicketById(id);
  const comments = await db('ticket_comments as c')
    .join('users as author', 'author.id', 'c.author_id')
    .select(
      'c.id', 'c.body', 'c.visibility', 'c.created_at',
      'c.author_id', db.raw('author.name as author_name'), db.raw('author.role as author_role'),
    )
    .where('c.ticket_id', id)
    .orderBy('c.id');
  return { ...ticket, comments };
}

// ---- Write ----

async function createTicket(input) {
  const {
    subject, description, category = 'other', priority = 'normal',
    external_source: externalSource, external_id: externalId,
    customer_id: customerId, assignee_id: assigneeId,
  } = input;

  if (!TICKET_CATEGORIES.includes(category)) {
    throw badRequest(`category must be one of: ${TICKET_CATEGORIES.join(', ')}`);
  }
  if (!TICKET_PRIORITIES.includes(priority)) {
    throw badRequest(`priority must be one of: ${TICKET_PRIORITIES.join(', ')}`);
  }

  const { customerExists } = require('./customers.service');
  if (!(await customerExists(customerId))) {
    throw badRequest(`customer_id ${customerId} does not exist`);
  }
  if (assigneeId !== undefined && assigneeId !== null) {
    const { getUserById } = require('./users.service');
    await getUserById(assigneeId); // throws 404 if missing
  }

  try {
    const [id] = await db('tickets').insert({
      subject,
      description,
      category,
      priority,
      external_source: externalSource || null,
      external_id: externalId || null,
      customer_id: customerId,
      assignee_id: assigneeId ?? null,
      status: 'open',
    });
    return getTicketDetail(id);
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      const { conflict } = require('../middleware/error');
      throw conflict('A ticket with that external source/id already exists');
    }
    throw err;
  }
}

async function updateTicket(id, patch) {
  const current = await getTicketById(id);

  const next = { ...patch };
  if (next.category !== undefined && !TICKET_CATEGORIES.includes(next.category)) {
    throw badRequest(`category must be one of: ${TICKET_CATEGORIES.join(', ')}`);
  }
  if (next.priority !== undefined && !TICKET_PRIORITIES.includes(next.priority)) {
    throw badRequest(`priority must be one of: ${TICKET_PRIORITIES.join(', ')}`);
  }
  if (next.status !== undefined && !TICKET_STATUSES.includes(next.status)) {
    throw badRequest(`status must be one of: ${TICKET_STATUSES.join(', ')}`);
  }
  if (next.assignee_id !== undefined && next.assignee_id !== null) {
    const { getUserById } = require('./users.service');
    await getUserById(next.assignee_id);
  }

  // Business rule: resolved_at tracks status transitions.
  if (next.status === 'resolved' && current.status !== 'resolved') {
    next.resolved_at = db.fn.now();
  }
  if (next.status && next.status !== 'resolved' && current.status === 'resolved') {
    next.resolved_at = null;
  }

  next.updated_at = db.fn.now();

  await db('tickets').where('id', id).update(next);
  return getTicketDetail(id);
}

async function addComment(ticketId, { author_id: authorId, body, visibility = 'public' }) {
  await getTicketById(ticketId); // 404 if missing
  const { getUserById } = require('./users.service');
  await getUserById(authorId); // 404 if missing

  const [id] = await db('ticket_comments').insert({
    ticket_id: ticketId,
    author_id: authorId,
    body,
    visibility,
  });
  const [comment] = await db('ticket_comments')
    .select('id', 'ticket_id', 'author_id', 'body', 'visibility', 'created_at', 'updated_at')
    .where('id', id);
  return comment;
}

module.exports = {
  listTickets, getTicketById, getTicketDetail, createTicket, updateTicket, addComment,
};
