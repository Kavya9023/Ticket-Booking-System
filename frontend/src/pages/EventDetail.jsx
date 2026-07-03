import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

const POLL_MS = 5000;

function groupByRow(seats) {
  const rows = {};
  for (const s of seats) {
    const row = s.seat_label.match(/^[A-Za-z]+/)?.[0] || s.seat_label;
    if (!rows[row]) rows[row] = [];
    rows[row].push(s);
  }
  return Object.entries(rows).sort(([a], [b]) => a.localeCompare(b));
}

export default function EventDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [event, setEvent] = useState(null);
  const [seats, setSeats] = useState([]);
  const [selected, setSelected] = useState([]);
  const [heldUntil, setHeldUntil] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  async function loadEvent() {
    setEvent(await api.getEvent(id));
  }
  async function loadSeats() {
    setSeats(await api.getSeatMap(id));
  }

  useEffect(() => {
    loadEvent().catch((e) => setError(e.message));
    loadSeats().catch((e) => setError(e.message));
    const interval = setInterval(() => loadSeats().catch(() => {}), POLL_MS);
    return () => clearInterval(interval);
  }, [id]); // eslint-disable-line

  // Auto-release held seats if the customer navigates away (abandoned checkout).
  useEffect(() => {
    return () => {
      if (selectedRef.current.length > 0 && user?.role === 'customer') {
        api.releaseSeats(id, selectedRef.current).catch(() => {});
      }
    };
  }, [id]); // eslint-disable-line

  function toggleSeat(seat) {
    if (seat.status !== 'available' && !selected.includes(seat.id)) return;
    setSelected((prev) =>
      prev.includes(seat.id) ? prev.filter((s) => s !== seat.id) : [...prev, seat.id]
    );
  }

  async function handleHold() {
    setError(''); setMessage('');
    if (!user) return navigate('/login');
    try {
      const res = await api.holdSeats(id, selected);
      setHeldUntil(new Date(res.held_until));
      setMessage(`Seats held for ${Math.round((new Date(res.held_until) - Date.now()) / 60000)} min. Confirm your booking.`);
      loadSeats();
    } catch (err) {
      setError(err.message);
      loadSeats();
    }
  }

  async function handleBook() {
    setError(''); setMessage('');
    try {
      const booking = await api.createBooking({ event_id: Number(id), seat_ids: selected });
      setMessage(`Booking confirmed! Reference: ${booking.booking_ref}. Check your email for the QR ticket.`);
      setSelected([]);
      setHeldUntil(null);
      loadSeats();
    } catch (err) {
      setError(err.message);
      loadSeats();
    }
  }

  async function handleWaitlist(category) {
    setError(''); setMessage('');
    if (!user) return navigate('/login');
    try {
      await api.joinWaitlist(id, category);
      setMessage(`Added to waitlist for ${category}. We'll email you if a seat opens up.`);
    } catch (err) {
      setError(err.message);
    }
  }

  if (!event) return <div className="container">Loading...</div>;

  const categories = [...new Set(seats.map((s) => s.category))];
  const soldOutCategories = categories.filter(
    (c) => !seats.some((s) => s.category === c && s.status === 'available')
  );

  return (
    <div className="container">
      <h2>{event.title}</h2>
      <p>{event.venue_name} · {event.event_date} at {event.event_time}</p>

      <div className="card">
        <div className="legend">
          <span><span className="dot" style={{ background: 'white', border: '1px solid #ccc' }} /> Available</span>
          <span><span className="dot" style={{ background: '#ffd166' }} /> Held</span>
          <span><span className="dot" style={{ background: '#d3d5dd' }} /> Booked</span>
          <span><span className="dot" style={{ background: '#4a5cff' }} /> Selected</span>
        </div>

        <div className="seat-grid">
          {groupByRow(seats).map(([row, rowSeats]) => (
            <div className="seat-row" key={row}>
              {rowSeats.map((seat) => (
                <div
                  key={seat.id}
                  className={`seat ${selected.includes(seat.id) ? 'selected' : seat.status}`}
                  title={`${seat.seat_label} (${seat.category}) - ₹${seat.price}`}
                  onClick={() => toggleSeat(seat)}
                >
                  {seat.seat_label}
                </div>
              ))}
            </div>
          ))}
        </div>

        {error && <div className="error">{error}</div>}
        {message && <div className="success">{message}</div>}

        <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
          {!heldUntil ? (
            <button disabled={selected.length === 0} onClick={handleHold}>
              Hold {selected.length || ''} Seat(s)
            </button>
          ) : (
            <button onClick={handleBook}>Confirm Booking</button>
          )}
        </div>
      </div>

      {soldOutCategories.length > 0 && (
        <div className="card">
          <h3>Sold Out Categories</h3>
          {soldOutCategories.map((c) => (
            <div key={c} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <span>{c}</span>
              <button className="secondary" onClick={() => handleWaitlist(c)}>Join Waitlist</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
