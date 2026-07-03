import { useEffect, useState } from 'react';
import { api } from '../api/client';

export default function OrganiserDashboard() {
  const [venues, setVenues] = useState([]);
  const [events, setEvents] = useState([]);
  const [form, setForm] = useState({
    venue_id: '', title: '', type: 'movie', event_date: '', event_time: '', pricing: '{"Premium":500,"Standard":250}',
  });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [summary, setSummary] = useState(null);

  async function load() {
    setVenues(await api.listVenues());
    setEvents(await api.listEvents());
  }
  useEffect(() => { load(); }, []);

  function update(field, value) { setForm((f) => ({ ...f, [field]: value })); }

  async function handleCreate(e) {
    e.preventDefault();
    setError(''); setMessage('');
    try {
      const pricing = JSON.parse(form.pricing);
      await api.createEvent({ ...form, venue_id: Number(form.venue_id), pricing });
      setMessage('Event created.');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function viewSummary(id) {
    setError('');
    try {
      setSummary(await api.eventSummary(id));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="container">
      <h2>Organiser Dashboard</h2>

      <div className="card">
        <h3>Create Event</h3>
        <form onSubmit={handleCreate}>
          <label>Venue</label>
          <select value={form.venue_id} onChange={(e) => update('venue_id', e.target.value)} required>
            <option value="">Select venue</option>
            {venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <label>Title</label>
          <input value={form.title} onChange={(e) => update('title', e.target.value)} required />
          <label>Type</label>
          <select value={form.type} onChange={(e) => update('type', e.target.value)}>
            <option value="movie">Movie</option>
            <option value="concert">Concert</option>
          </select>
          <label>Date</label>
          <input type="date" value={form.event_date} onChange={(e) => update('event_date', e.target.value)} required />
          <label>Time</label>
          <input type="time" value={form.event_time} onChange={(e) => update('event_time', e.target.value)} required />
          <label>Pricing (JSON: category → price)</label>
          <input value={form.pricing} onChange={(e) => update('pricing', e.target.value)} required />
          {error && <div className="error">{error}</div>}
          {message && <div className="success">{message}</div>}
          <button type="submit">Create Event</button>
        </form>
      </div>

      <div className="card">
        <h3>Events</h3>
        <table>
          <thead><tr><th>Title</th><th>Date</th><th></th></tr></thead>
          <tbody>
            {events.map((ev) => (
              <tr key={ev.id}>
                <td>{ev.title}</td>
                <td>{ev.event_date}</td>
                <td><button className="secondary" onClick={() => viewSummary(ev.id)}>Summary</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {summary && (
        <div className="card">
          <h3>Summary: {summary.event.title}</h3>
          <p>Confirmed bookings: {summary.confirmed_bookings}</p>
          <p>Cancelled bookings: {summary.cancelled_bookings}</p>
          <p>Revenue: ₹{summary.revenue}</p>
          <h4>Seat breakdown</h4>
          <table>
            <thead><tr><th>Category</th><th>Status</th><th>Count</th></tr></thead>
            <tbody>
              {summary.seat_breakdown.map((row, i) => (
                <tr key={i}><td>{row.category}</td><td>{row.effective_status}</td><td>{row.count}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
