const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

function getToken() {
  return localStorage.getItem('token');
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  register: (payload) => request('/auth/register', { method: 'POST', body: payload, auth: false }),
  login: (payload) => request('/auth/login', { method: 'POST', body: payload, auth: false }),

  listVenues: () => request('/venues', { auth: false }),
  createVenue: (payload) => request('/venues', { method: 'POST', body: payload }),

  listEvents: (params = '') => request(`/events${params}`, { auth: false }),
  getEvent: (id) => request(`/events/${id}`, { auth: false }),
  createEvent: (payload) => request('/events', { method: 'POST', body: payload }),
  eventSummary: (id) => request(`/events/${id}/summary`),

  getSeatMap: (eventId) => request(`/events/${eventId}/seats`, { auth: false }),
  holdSeats: (eventId, seatIds) =>
    request(`/events/${eventId}/seats/hold`, { method: 'POST', body: { seat_ids: seatIds } }),
  releaseSeats: (eventId, seatIds) =>
    request(`/events/${eventId}/seats/release`, { method: 'POST', body: { seat_ids: seatIds } }),
  joinWaitlist: (eventId, category) =>
    request(`/events/${eventId}/waitlist`, { method: 'POST', body: { category } }),

  createBooking: (payload) => request('/bookings', { method: 'POST', body: payload }),
  myBookings: () => request('/bookings/mine'),
  cancelBooking: (id) => request(`/bookings/${id}/cancel`, { method: 'POST' }),

  myWaitlistEntries: () => request('/waitlist/mine'),
  completeWaitlistOffer: (id) => request(`/waitlist/${id}/complete`, { method: 'POST' }),
};
