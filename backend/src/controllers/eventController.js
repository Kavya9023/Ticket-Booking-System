const pool = require('../db/pool');

async function createEvent(req, res) {
  const { venue_id, title, type, event_date, event_time, pricing } = req.body;
  if (!venue_id || !title || !type || !event_date || !event_time || !pricing) {
    return res.status(400).json({
      error: 'venue_id, title, type, event_date, event_time and pricing ({category: price}) are required',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: venueRows } = await client.query('SELECT * FROM venues WHERE id = $1', [venue_id]);
    const venue = venueRows[0];
    if (!venue) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Venue not found' });
    }

    const { rows: eventRows } = await client.query(
      `INSERT INTO events (organiser_id, venue_id, title, type, event_date, event_time, pricing)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [req.user.id, venue_id, title, type, event_date, event_time, JSON.stringify(pricing)]
    );
    const event = eventRows[0];

    // Materialize one show_seats row per seat in the venue's layout.
    for (const seat of venue.seat_layout) {
      const price = pricing[seat.category];
      if (price === undefined) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `Missing price for category "${seat.category}"` });
      }
      await client.query(
        `INSERT INTO show_seats (event_id, seat_label, category, price)
         VALUES ($1, $2, $3, $4)`,
        [event.id, seat.seat_label, seat.category, price]
      );
    }

    await client.query('COMMIT');
    res.status(201).json(event);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Failed to create event' });
  } finally {
    client.release();
  }
}

async function listEvents(req, res) {
  const { type, date, q } = req.query;
  const conditions = [];
  const params = [];

  if (type) { params.push(type); conditions.push(`type = $${params.length}`); }
  if (date) { params.push(date); conditions.push(`event_date = $${params.length}`); }
  if (q) { params.push(`%${q}%`); conditions.push(`title ILIKE $${params.length}`); }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  try {
    const { rows } = await pool.query(
      `SELECT e.*, v.name AS venue_name, v.address AS venue_address
       FROM events e JOIN venues v ON v.id = e.venue_id
       ${where}
       ORDER BY event_date, event_time`,
      params
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch events' });
  }
}

async function getEvent(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT e.*, v.name AS venue_name, v.address AS venue_address, v.seat_layout
       FROM events e JOIN venues v ON v.id = e.venue_id WHERE e.id = $1`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Event not found' });
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch event' });
  }
}

// Organiser: booking summary + revenue for one of their events.
async function eventSummary(req, res) {
  try {
    const { rows: eventRows } = await pool.query('SELECT * FROM events WHERE id = $1', [req.params.id]);
    const event = eventRows[0];
    if (!event) return res.status(404).json({ error: 'Event not found' });
    if (event.organiser_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not your event' });
    }

    const { rows: summary } = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'confirmed') AS confirmed_bookings,
         COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled_bookings,
         COALESCE(SUM(total_amount) FILTER (WHERE status = 'confirmed'), 0) AS revenue
       FROM bookings WHERE event_id = $1`,
      [req.params.id]
    );

    const { rows: seatStats } = await pool.query(
      `SELECT category, effective_status, COUNT(*) AS count
       FROM effective_seat_status WHERE event_id = $1
       GROUP BY category, effective_status ORDER BY category`,
      [req.params.id]
    );

    res.json({ event, ...summary[0], seat_breakdown: seatStats });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch summary' });
  }
}

module.exports = { createEvent, listEvents, getEvent, eventSummary };
