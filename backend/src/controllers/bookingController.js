const crypto = require('crypto');
const pool = require('../db/pool');
const { generateBookingQr } = require('../utils/qrcode');
const { sendBookingConfirmation } = require('../utils/email');
const { offerNextWaitlistSeat } = require('../jobs/waitlistOffer');

function generateBookingRef() {
  return 'BK' + crypto.randomBytes(4).toString('hex').toUpperCase();
}

// Converts seats currently held by this customer into a confirmed
// booking. Re-locks the rows (FOR UPDATE) and re-checks held_by/TTL
// inside the transaction so a hold that expired between the hold call
// and this call is rejected rather than silently booked.
async function createBooking(req, res) {
  const { event_id, seat_ids } = req.body;
  if (!event_id || !Array.isArray(seat_ids) || seat_ids.length === 0) {
    return res.status(400).json({ error: 'event_id and seat_ids[] are required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const sortedIds = [...seat_ids].sort((a, b) => a - b);
    const { rows: seats } = await client.query(
      `SELECT * FROM show_seats WHERE id = ANY($1::int[]) AND event_id = $2 ORDER BY id FOR UPDATE`,
      [sortedIds, event_id]
    );

    if (seats.length !== sortedIds.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'One or more seats not found' });
    }

    const invalid = seats.filter(
      (s) => s.status !== 'held' || s.held_by !== req.user.id || new Date(s.held_until) < new Date()
    );
    if (invalid.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: 'Your hold on some seats has expired or is invalid. Please reselect.',
        seats: invalid.map((s) => s.seat_label),
      });
    }

    const totalAmount = seats.reduce((sum, s) => sum + Number(s.price), 0);
    const bookingRef = generateBookingRef();

    const { rows: bookingRows } = await client.query(
      `INSERT INTO bookings (booking_ref, customer_id, event_id, seat_ids, total_amount, status)
       VALUES ($1, $2, $3, $4, $5, 'confirmed') RETURNING *`,
      [bookingRef, req.user.id, event_id, sortedIds, totalAmount]
    );
    const booking = bookingRows[0];

    await client.query(
      `UPDATE show_seats SET status = 'booked', held_by = NULL, held_until = NULL, booking_id = $1
       WHERE id = ANY($2::int[])`,
      [booking.id, sortedIds]
    );

    const qrDataUrl = await generateBookingQr(bookingRef);
    await client.query('UPDATE bookings SET qr_code_data = $1 WHERE id = $2', [qrDataUrl, booking.id]);

    const { rows: eventRows } = await client.query('SELECT * FROM events WHERE id = $1', [event_id]);
    const event = eventRows[0];

    await client.query('COMMIT');

    // Email is sent post-commit so a slow/failing SMTP call can never
    // cause the booking transaction itself to roll back.
    sendBookingConfirmation({
      to: req.user.email,
      name: req.user.email,
      event,
      seats: seats.map((s) => s.seat_label),
      bookingRef,
      qrDataUrl,
    }).catch((err) => console.error('Failed to send confirmation email:', err.message));

    res.status(201).json({ ...booking, qr_code_data: qrDataUrl, seats: seats.map((s) => s.seat_label) });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Failed to create booking' });
  } finally {
    client.release();
  }
}

async function myBookings(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT b.*, e.title, e.event_date, e.event_time
       FROM bookings b JOIN events e ON e.id = b.event_id
       WHERE b.customer_id = $1 ORDER BY b.created_at DESC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch bookings' });
  }
}

// Cancelling frees the seats and, per seat category, offers the seat to
// the next waiting customer (see jobs/waitlistOffer.js for the
// time-limited offer flow).
async function cancelBooking(req, res) {
  const bookingId = req.params.id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [bookingId]);
    const booking = rows[0];
    if (!booking) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Booking not found' });
    }
    if (booking.customer_id !== req.user.id && req.user.role !== 'admin') {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Not your booking' });
    }
    if (booking.status === 'cancelled') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Booking already cancelled' });
    }

    await client.query(
      `UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE id = $1`,
      [bookingId]
    );

    const { rows: seatRows } = await client.query(
      `UPDATE show_seats SET status = 'available', booking_id = NULL
       WHERE booking_id = $1 RETURNING id, category, event_id`,
      [bookingId]
    );

    await client.query('COMMIT');

    // Waitlist offer runs as a separate step after the cancellation is
    // committed, so a failure in the offer flow never undoes the cancel.
    for (const seat of seatRows) {
      offerNextWaitlistSeat(seat.event_id, seat.category, seat.id).catch((err) =>
        console.error('Waitlist offer failed:', err.message)
      );
    }

    res.json({ message: 'Booking cancelled', freed_seats: seatRows.map((s) => s.id) });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Failed to cancel booking' });
  } finally {
    client.release();
  }
}

module.exports = { createBooking, myBookings, cancelBooking };
