import { useEffect, useState } from 'react';
import { api } from '../api/client';

export default function MyBookings() {
  const [bookings, setBookings] = useState([]);
  const [error, setError] = useState('');

  async function load() {
    try {
      setBookings(await api.myBookings());
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => { load(); }, []);

  async function handleCancel(id) {
    setError('');
    try {
      await api.cancelBooking(id);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="container">
      <h2>My Bookings</h2>
      {error && <div className="error">{error}</div>}
      {bookings.map((b) => (
        <div className="card" key={b.id}>
          <h3>{b.title}</h3>
          <p>{b.event_date} at {b.event_time} · Ref: {b.booking_ref} · Status: {b.status}</p>
          <p>Total: ₹{b.total_amount}</p>
          {b.status === 'confirmed' && (
            <button className="danger" onClick={() => handleCancel(b.id)}>Cancel Booking</button>
          )}
        </div>
      ))}
      {bookings.length === 0 && <p>No bookings yet.</p>}
    </div>
  );
}
