const pool = require('../db/pool');

async function createVenue(req, res) {
  const { name, address, seat_layout, categories } = req.body;
  if (!name || !Array.isArray(seat_layout) || seat_layout.length === 0) {
    return res.status(400).json({ error: 'name and non-empty seat_layout[] are required' });
  }
  // seat_layout: [{ seat_label: "A1", category: "Premium" }, ...]
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO venues (name, address, created_by, seat_layout)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [name, address || null, req.user.id, JSON.stringify(seat_layout)]
    );
    const venue = rows[0];

    const categoryNames = categories && categories.length
      ? categories
      : [...new Set(seat_layout.map((s) => s.category))];

    for (const cat of categoryNames) {
      await client.query(
        `INSERT INTO seat_categories (venue_id, name) VALUES ($1, $2)
         ON CONFLICT (venue_id, name) DO NOTHING`,
        [venue.id, cat]
      );
    }
    await client.query('COMMIT');
    res.status(201).json(venue);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Failed to create venue' });
  } finally {
    client.release();
  }
}

async function listVenues(req, res) {
  try {
    const { rows } = await pool.query('SELECT * FROM venues ORDER BY created_at DESC');
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch venues' });
  }
}

async function getVenue(req, res) {
  try {
    const { rows } = await pool.query('SELECT * FROM venues WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Venue not found' });
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch venue' });
  }
}

module.exports = { createVenue, listVenues, getVenue };
