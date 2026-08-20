// api.js — thin fetch wrapper. Relative /api URLs only (same-origin via the proxy).
// Mutating calls carry X-Requested-With (CSRF guard pairs with the cookie session).
async function request(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (
    options.body !== undefined
    && typeof options.body !== 'string'
    && !(typeof FormData !== 'undefined' && options.body instanceof FormData)
  ) {
    // FormData bodies must keep their browser-generated multipart boundary —
    // never set Content-Type or JSON-stringify them.
    headers['Content-Type'] = 'application/json';
    options = { ...options, body: JSON.stringify(options.body) };
  }
  if (options.method && options.method !== 'GET') {
    headers['X-Requested-With'] = 'XMLHttpRequest';
  }
  const res = await fetch(`/api${path}`, { ...options, headers, credentials: 'same-origin' });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body && body.error) message = body.error;
    } catch (_) { /* non-JSON error body */ }
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

const get = (path) => request(path);
const post = (path, body) => request(path, { method: 'POST', body });
const patch = (path, body) => request(path, { method: 'PATCH', body });

export const login = (email, password) => post('/auth/login', { email, password });
export const logout = () => post('/auth/logout', {});
export const fetchMe = () => get('/auth/me');
export const fetchHealth = () => get('/health');
export const fetchTickets = (params = {}) => {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== ''),
  ).toString();
  return get(`/tickets${qs ? `?${qs}` : ''}`);
};
export const fetchTicket = (id) => get(`/tickets/${id}`);
export const fetchUsers = () => get('/users');
export const fetchCustomers = () => get('/customers');
export const fetchMeta = () => get('/meta');
export const fetchLatestSnapshot = () => get('/analytics/snapshots/latest');

// ---- AI drafts (Phase 3) ----
export const generateDraft = (ticketId) => post(`/tickets/${ticketId}/drafts`);
export const fetchDrafts = (ticketId) => get(`/tickets/${ticketId}/drafts`);
export const approveDraft = (draftId, body) => post(`/drafts/${draftId}/approve`, body);
export const rejectDraft = (draftId, reason) => post(`/drafts/${draftId}/reject`, { reason });
export const sendDraft = (draftId) => post(`/drafts/${draftId}/send`, {});

// ---- Phase 4 ----
export const fetchDashboard = () => get('/analytics/dashboard');
export const importTickets = (file) => {
  const fd = new FormData();
  fd.append('file', file);
  return request('/tickets/import', { method: 'POST', body: fd });
};
