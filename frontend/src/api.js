// api.js — thin fetch wrapper. Relative /api URLs only (same-origin via the proxy).
async function get(path) {
  const res = await fetch(`/api${path}`);
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body && body.error) message = body.error;
    } catch (_) { /* non-JSON error body */ }
    throw new Error(message);
  }
  return res.json();
}

export const fetchHealth = () => get('/health');
export const fetchTickets = (params = {}) => {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== ''),
  ).toString();
  return get(`/tickets${qs ? `?${qs}` : ''}`);
};
export const fetchTicket = (id) => get(`/tickets/${id}`);
export const fetchUsers = () => get('/users');
export const fetchMeta = () => get('/meta');
