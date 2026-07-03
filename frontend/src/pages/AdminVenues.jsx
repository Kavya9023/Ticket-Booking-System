import { useEffect, useState } from 'react';
import { api } from '../api/client';

// Builds seat_layout from simple inputs: rows "A,B,C", seats per row,
// and which rows are Premium (rest default to Standard).
function buildLayout(rows, seatsPerRow, premiumRows) {
  const rowList = rows.split(',').map((r) => r.trim()).filter(Boolean);
  const premiumSet = new Set(premiumRows.split(',').map((r) => r.trim()).filter(Boolean));
  const layout = [];
  for (const row of rowList) {
    const category = premiumSet.has(row) ? 'Premium' : 'Standard';
    for (let n = 1; n <= Number(seatsPerRow); n++) {
      layout.push({ seat_label: `${row}${n}`, category });
    }
  }
  return layout;
}

export default function AdminVenues() {
  const [venues, setVenues] = useState([]);
  const [form, setForm] = useState({ name: '', address: '', rows: 'A,B,C,D,E', seatsPerRow: '8', premiumRows: 'A' });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function load() { setVenues(await api.listVenues()); }
  useEffect(() => { load(); }, []);

  function update(field, value) { setForm((f) => ({ ...f, [field]: value })); }

  async function handleCreate(e) {
    e.preventDefault();
    setError(''); setMessage('');
    try {
      const seat_layout = buildLayout(form.rows, form.seatsPerRow, form.premiumRows);
      await api.createVenue({ name: form.name, address: form.address, seat_layout });
      setMessage(`Venue created with ${seat_layout.length} seats.`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="container">
      <h2>Admin: Venue Management</h2>
      <div className="card">
        <h3>Create Venue</h3>
        <form onSubmit={handleCreate}>
          <label>Name</label>
          <input value={form.name} onChange={(e) => update('name', e.target.value)} required />
          <label>Address</label>
          <input value={form.address} onChange={(e) => update('address', e.target.value)} />
          <label>Row Letters (comma-separated)</label>
          <input value={form.rows} onChange={(e) => update('rows', e.target.value)} required />
          <label>Seats per Row</label>
          <input type="number" min="1" value={form.seatsPerRow} onChange={(e) => update('seatsPerRow', e.target.value)} required />
          <label>Premium Rows (comma-separated, subset of above)</label>
          <input value={form.premiumRows} onChange={(e) => update('premiumRows', e.target.value)} />
          {error && <div className="error">{error}</div>}
          {message && <div className="success">{message}</div>}
          <button type="submit">Create Venue</button>
        </form>
      </div>

      <div className="card">
        <h3>Venues</h3>
        {venues.map((v) => (
          <div key={v.id} style={{ marginBottom: 8 }}>
            <strong>{v.name}</strong> — {v.seat_layout.length} seats
          </div>
        ))}
      </div>
    </div>
  );
}
