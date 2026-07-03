const pool = require('../db/pool');
const config = require('../config');

// Real-time seat map: uses the effective_seat_status VIEW so a hold whose
// TTL has already passed shows as "available" even if the cleanup cron
// hasn't swept it yet.
async function getSeatMap(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT id, seat_label, category, price, effective_status AS status
       FROM effective_seat_status
       WHERE event_id = $1
       ORDER BY seat_label`,
      [req.params.id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch seat map' });
  }
}

// Places a hold on one or more seats for the requesting customer.
//
// Concurrency guarantee: all target rows are locked with
// SELECT ... FOR UPDATE inside a single transaction, sorted by id first
// to prevent deadlocks between two requests holding overlapping seats
// in different orders. Because Postgres row locks are exclusive, if two
// customers race for the same seat, the second transaction blocks until
// the first commits/rolls back, then re-reads the now-updated row and
// correctly sees it as unavailable - so both can never succeed.
async function holdSeats(req, res) {
  const { seat_ids } = req.body;
  const eventId = req.params.id;
  if (!Array.isArray(seat_ids) || seat_ids.length === 0) {
    return res.status(400).json({ error: 'seat_ids[] is required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const sortedIds = [...seat_ids].sort((a, b) => a - b);
    const { rows: seats } = await client.query(
      `SELECT * FROM show_seats
       WHERE id = ANY($1::int[]) AND event_id = $2
       ORDER BY id
       FOR UPDATE`,
      [sortedIds, eventId]
    );

    if (seats.length !== sortedIds.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'One or more seats not found for this event' });
    }

    const unavailable = seats.filter((s) => {
      const expired = s.status === 'held' && s.held_until && new Date(s.held_until) < new Date();
      const isFree = s.status === 'available' || expired;
      return !isFree;
    });
    if (unavailable.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: 'Some seats are no longer available',
        seats: unavailable.map((s) => s.seat_label),
      });
    }

    const heldUntil = new Date(Date.now() + config.seatHoldTtlMinutes * 60 * 1000);
    await client.query(
      `UPDATE show_seats SET status = 'held', held_by = $1, held_until = $2
       WHERE id = ANY($3::int[])`,
      [req.user.id, heldUntil, sortedIds]
    );

    await client.query('COMMIT');
    res.json({ held_until: heldUntil, seat_ids: sortedIds });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Failed to hold seats' });
  } finally {
    client.release();
  }
}

// Explicit release, e.g. customer navigates away / abandons checkout
// from the frontend (also happens automatically via the cleanup cron
// for silent abandonment - see jobs/cleanup.js).
async function releaseSeats(req, res) {
  const { seat_ids } = req.body;
  const eventId = req.params.id;
  if (!Array.isArray(seat_ids) || seat_ids.length === 0) {
    return res.status(400).json({ error: 'seat_ids[] is required' });
  }
  try {
    const { rows } = await pool.query(
      `UPDATE show_seats SET status = 'available', held_by = NULL, held_until = NULL
       WHERE id = ANY($1::int[]) AND event_id = $2 AND held_by = $3 AND status = 'held'
       RETURNING id, seat_label`,
      [seat_ids, eventId, req.user.id]
    );
    res.json({ released: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to release seats' });
  }
}

module.exports = { getSeatMap, holdSeats, releaseSeats };
