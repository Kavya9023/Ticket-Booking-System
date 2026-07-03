const crypto = require('crypto');
const pool = require('../db/pool');
const { generateBookingQr } = require('../utils/qrcode');
const { sendBookingConfirmation } = require('../utils/email');

function generateBookingRef() {
  return 'BK' + crypto.randomBytes(4).toString('hex').toUpperCase();
}

async function joinWaitlist(req, res) {
  const eventId = req.params.id;
  const { category } = req.body;
  if (!category) return res.status(400).json({ error: 'category is required' });

  try {
    // Only allow joining if the category is genuinely sold out right now.
    const { rows: available } = await pool.query(
      `SELECT COUNT(*) FROM effective_seat_status
       WHERE event_id = $1 AND category = $2 AND effective_status = 'available'`,
      [eventId, category]
    );
    if (Number(available[0].count) > 0) {
      return res.status(409).json({ error: 'Seats are still available in this category - no need to wait' });
    }

    const { rows } = await pool.query(
      `INSERT INTO waitlist_entries (event_id, category, customer_id)
       VALUES ($1, $2, $3) RETURNING *`,
      [eventId, category, req.user.id]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to join waitlist' });
  }
}

async function myWaitlistEntries(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT w.*, e.title, e.event_date, e.event_time
       FROM waitlist_entries w JOIN events e ON e.id = w.event_id
       WHERE w.customer_id = $1 ORDER BY w.created_at DESC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch waitlist entries' });
  }
}

// Customer clicks the time-limited link from the offer email. This
// converts the offered (held) seat into a confirmed booking, same as a
// normal booking, but sourced from the waitlist offer instead of a
// browse-and-hold flow.
async function completeWaitlistOffer(req, res) {
  const entryId = req.params.id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: entryRows } = await client.query(
      'SELECT * FROM waitlist_entries WHERE id = $1 FOR UPDATE',
      [entryId]
    );
    const entry = entryRows[0];
    if (!entry) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Waitlist entry not found' });
    }
    if (entry.customer_id !== req.user.id) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Not your waitlist offer' });
    }
    if (entry.status !== 'offered' || new Date(entry.offer_expires_at) < new Date()) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'This offer has expired or is no longer valid' });
    }

    const { rows: seatRows } = await client.query(
      'SELECT * FROM show_seats WHERE id = $1 FOR UPDATE',
      [entry.offered_seat_id]
    );
    const seat = seatRows[0];
    if (!seat || seat.status !== 'held' || seat.held_by !== req.user.id) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Offered seat is no longer valid' });
    }

    const bookingRef = generateBookingRef();
    const { rows: bookingRows } = await client.query(
      `INSERT INTO bookings (booking_ref, customer_id, event_id, seat_ids, total_amount, status)
       VALUES ($1, $2, $3, $4, $5, 'confirmed') RETURNING *`,
      [bookingRef, req.user.id, entry.event_id, [seat.id], seat.price]
    );
    const booking = bookingRows[0];

    await client.query(
      `UPDATE show_seats SET status = 'booked', held_by = NULL, held_until = NULL, booking_id = $1 WHERE id = $2`,
      [booking.id, seat.id]
    );
    await client.query(`UPDATE waitlist_entries SET status = 'completed' WHERE id = $1`, [entry.id]);

    const qrDataUrl = await generateBookingQr(bookingRef);
    await client.query('UPDATE bookings SET qr_code_data = $1 WHERE id = $2', [qrDataUrl, booking.id]);

    const { rows: eventRows } = await client.query('SELECT * FROM events WHERE id = $1', [entry.event_id]);

    await client.query('COMMIT');

    sendBookingConfirmation({
      to: req.user.email,
      name: req.user.email,
      event: eventRows[0],
      seats: [seat.seat_label],
      bookingRef,
      qrDataUrl,
    }).catch((err) => console.error('Failed to send confirmation email:', err.message));

    res.status(201).json({ ...booking, qr_code_data: qrDataUrl, seats: [seat.seat_label] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Failed to complete waitlist booking' });
  } finally {
    client.release();
  }
}

module.exports = { joinWaitlist, myWaitlistEntries, completeWaitlistOffer };
