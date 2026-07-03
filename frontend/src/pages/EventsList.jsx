import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';

export default function EventsList() {
  const [events, setEvents] = useState([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      const params = q ? `?q=${encodeURIComponent(q)}` : '';
      setEvents(await api.listEvents(params));
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => { load(); }, []); // eslint-disable-line

  return (
    <div className="container">
      <h2>Browse Events</h2>
      <div className="card" style={{ display: 'flex', gap: 10 }}>
        <input placeholder="Search by title..." value={q} onChange={(e) => setQ(e.target.value)} />
        <button onClick={load} style={{ height: 40 }}>Search</button>
      </div>
      {error && <div className="error">{error}</div>}
      {events.map((ev) => (
        <div className="card" key={ev.id}>
          <h3>{ev.title} <small style={{ color: '#888' }}>({ev.type})</small></h3>
          <p>{ev.venue_name} · {ev.event_date} at {ev.event_time}</p>
          <Link to={`/events/${ev.id}`}><button>View Seats</button></Link>
        </div>
      ))}
      {events.length === 0 && <p>No events found.</p>}
    </div>
  );
}
