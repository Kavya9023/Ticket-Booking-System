const pool = require('../db/pool');
const config = require('../config');
const { sendWaitlistOffer } = require('../utils/email');

// Called whenever a seat of a given category becomes free (booking
// cancellation, or an expired offer cascading to the next person).
// Picks the oldest 'waiting' entry (FIFO) for that event+category,
// locks it, holds the seat in their name with an offer TTL, and emails
// them a time-limited link. If nobody is waiting, the seat is simply
// left available for normal browsing/booking.
async function offerNextWaitlistSeat(eventId, category, seatId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Lock the seat row first so it can't be grabbed by a normal
    // hold request while we're deciding whether to offer it.
    const { rows: seatRows } = await client.query(
      `SELECT * FROM show_seats WHERE id = $1 FOR UPDATE`,
      [seatId]
    );
    const seat = seatRows[0];
    if (!seat || seat.status !== 'available') {
      await client.query('ROLLBACK'); // seat already taken elsewhere - nothing to offer
      return;
    }

    const { rows: waitingRows } = await client.query(
      `SELECT * FROM waitlist_entries
       WHERE event_id = $1 AND category = $2 AND status = 'waiting'
       ORDER BY created_at ASC LIMIT 1 FOR UPDATE`,
      [eventId, category]
    );
    const entry = waitingRows[0];
    if (!entry) {
      await client.query('COMMIT'); // no one waiting; seat stays available
      return;
    }

    const expiresAt = new Date(Date.now() + config.waitlistOfferTtlMinutes * 60 * 1000);

    await client.query(
      `UPDATE show_seats SET status = 'held', held_by = $1, held_until = $2 WHERE id = $3`,
      [entry.customer_id, expiresAt, seatId]
    );
    await client.query(
      `UPDATE waitlist_entries
       SET status = 'offered', offered_seat_id = $1, offer_expires_at = $2
       WHERE id = $3`,
      [seatId, expiresAt, entry.id]
    );

    const { rows: userRows } = await client.query('SELECT * FROM users WHERE id = $1', [entry.customer_id]);
    const { rows: eventRows } = await client.query('SELECT * FROM events WHERE id = $1', [eventId]);
    const user = userRows[0];
    const event = eventRows[0];

    await client.query('COMMIT');

    const offerLink = `${config.frontendUrl}/waitlist/${entry.id}/complete`;
    sendWaitlistOffer({
      to: user.email,
      name: user.name,
      event,
      seatLabel: seat.seat_label,
      offerLink,
      expiresInMinutes: config.waitlistOfferTtlMinutes,
    }).catch((err) => console.error('Failed to send waitlist offer email:', err.message));
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { offerNextWaitlistSeat };
