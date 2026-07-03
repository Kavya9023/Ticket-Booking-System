import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api/client';

export default function WaitlistComplete() {
  const { id } = useParams();
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [booking, setBooking] = useState(null);

  async function handleComplete() {
    setStatus('loading'); setError('');
    try {
      const res = await api.completeWaitlistOffer(id);
      setBooking(res);
      setStatus('done');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }

  return (
    <div className="container" style={{ maxWidth: 480 }}>
      <div className="card">
        <h2>Complete Your Waitlist Booking</h2>
        <p>A seat opened up for you. Confirm below before the offer expires.</p>
        {status !== 'done' && (
          <button onClick={handleComplete} disabled={status === 'loading'}>
            {status === 'loading' ? 'Confirming...' : 'Confirm Booking'}
          </button>
        )}
        {error && <div className="error">{error}</div>}
        {booking && (
          <div className="success">
            Booked! Reference: {booking.booking_ref}. Check your email for the QR ticket.
          </div>
        )}
      </div>
    </div>
  );
}
