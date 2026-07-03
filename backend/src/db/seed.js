const bcrypt = require('bcryptjs');
const pool = require('./pool');

// Builds a simple 5x8 seat grid: rows A-E, seats 1-8.
// Row A = Premium, rows B-E = Standard.
function buildSeatLayout() {
  const rows = ['A', 'B', 'C', 'D', 'E'];
  const layout = [];
  for (const row of rows) {
    const category = row === 'A' ? 'Premium' : 'Standard';
    for (let n = 1; n <= 8; n++) {
      layout.push({ seat_label: `${row}${n}`, category });
    }
  }
  return layout;
}

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const passwordHash = await bcrypt.hash('Password123!', 10);

    const { rows: adminRows } = await client.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ('Admin User', 'admin@example.com', $1, 'admin')
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [passwordHash]
    );
    const { rows: orgRows } = await client.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ('Demo Organiser', 'organiser@example.com', $1, 'organiser')
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [passwordHash]
    );
    await client.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ('Demo Customer', 'customer@example.com', $1, 'customer')
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name`,
      [passwordHash]
    );

    const adminId = adminRows[0].id;
    const organiserId = orgRows[0].id;
    const layout = buildSeatLayout();

    const { rows: venueRows } = await client.query(
      `INSERT INTO venues (name, address, created_by, seat_layout)
       VALUES ('Grand Cinema Hall 1', '123 MG Road, Gurugram', $1, $2)
       RETURNING id`,
      [adminId, JSON.stringify(layout)]
    );
    const venueId = venueRows[0].id;

    await client.query(
      `INSERT INTO seat_categories (venue_id, name) VALUES ($1, 'Premium'), ($1, 'Standard')
       ON CONFLICT DO NOTHING`,
      [venueId]
    );

    const pricing = { Premium: 500, Standard: 250 };
    const { rows: eventRows } = await client.query(
      `INSERT INTO events (organiser_id, venue_id, title, type, event_date, event_time, pricing)
       VALUES ($1, $2, 'Interstellar - Re-release', 'movie', CURRENT_DATE + INTERVAL '3 days', '19:30', $3)
       RETURNING id`,
      [organiserId, venueId, JSON.stringify(pricing)]
    );
    const eventId = eventRows[0].id;

    for (const seat of layout) {
      const price = pricing[seat.category];
      await client.query(
        `INSERT INTO show_seats (event_id, seat_label, category, price)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (event_id, seat_label) DO NOTHING`,
        [eventId, seat.seat_label, seat.category, price]
      );
    }

    await client.query('COMMIT');
    console.log('Seed complete.');
    console.log('Logins (password: Password123!):');
    console.log('  admin@example.com / organiser@example.com / customer@example.com');
    console.log(`Demo event id: ${eventId}`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Seed failed:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
