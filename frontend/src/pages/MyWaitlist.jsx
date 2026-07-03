import { useEffect, useState } from 'react';
import { api } from '../api/client';

const STATUS_LABEL = {
  waiting: 'Waiting',
  offered: 'Seat offered - check your email!',
  expired: 'Offer expired',
  completed: 'Booked',
};

export default function MyWaitlist() {
  const [entries, setEntries] = useState([]);
  const [error, setError] = useState('');

  async function load() {
    try {
      setEntries(await api.myWaitlistEntries());
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => { load(); }, []);

  return (
    <div className="container">
      <h2>My Waitlist</h2>
      {error && <div className="error">{error}</div>}
      {entries.map((w) => (
        <div className="card" key={w.id}>
          <h3>{w.title}</h3>
          <p>{w.event_date} at {w.event_time} · Category: {w.category}</p>
          <p>Status: <strong>{STATUS_LABEL[w.status] || w.status}</strong></p>
        </div>
      ))}
      {entries.length === 0 && <p>You're not on any waitlists.</p>}
    </div>
  );
}
