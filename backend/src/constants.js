// Shared enums — single source of truth for validation, seeds, tests, and the /meta endpoint.
const ROLES = ['support_engineer', 'admin'];
const TICKET_CATEGORIES = ['billing', 'technical', 'account', 'subscription', 'refund', 'other'];
const TICKET_STATUSES = ['open', 'pending', 'resolved'];
const TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const COMMENT_VISIBILITIES = ['public', 'internal'];

module.exports = {
  ROLES,
  TICKET_CATEGORIES,
  TICKET_STATUSES,
  TICKET_PRIORITIES,
  COMMENT_VISIBILITIES,
};
