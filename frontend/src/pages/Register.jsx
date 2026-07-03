import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'customer' });
  const [error, setError] = useState('');

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    try {
      await register(form);
      navigate('/events');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="container" style={{ maxWidth: 400 }}>
      <div className="card">
        <h2>Register</h2>
        <form onSubmit={handleSubmit}>
          <label>Name</label>
          <input value={form.name} onChange={(e) => update('name', e.target.value)} required />
          <label>Email</label>
          <input value={form.email} onChange={(e) => update('email', e.target.value)} type="email" required />
          <label>Password</label>
          <input value={form.password} onChange={(e) => update('password', e.target.value)} type="password" required />
          <label>Role</label>
          <select value={form.role} onChange={(e) => update('role', e.target.value)}>
            <option value="customer">Customer</option>
            <option value="organiser">Organiser</option>
            <option value="admin">Admin</option>
          </select>
          {error && <div className="error">{error}</div>}
          <button type="submit">Create Account</button>
        </form>
        <p style={{ fontSize: 13, marginTop: 12 }}>
          Already have an account? <Link to="/login">Login</Link>
        </p>
      </div>
    </div>
  );
}
