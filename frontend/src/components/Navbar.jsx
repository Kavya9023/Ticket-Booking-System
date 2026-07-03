import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <nav>
      <Link to="/">Ticket Booking</Link>
      <Link to="/events">Events</Link>
      {user?.role === 'customer' && <Link to="/my-bookings">My Bookings</Link>}
      {user?.role === 'customer' && <Link to="/my-waitlist">My Waitlist</Link>}
      {(user?.role === 'organiser' || user?.role === 'admin') && <Link to="/organiser">Organiser</Link>}
      {user?.role === 'admin' && <Link to="/admin/venues">Admin</Link>}
      <div className="spacer" />
      {user ? (
        <>
          <span>{user.name} ({user.role})</span>
          <button className="secondary" onClick={() => { logout(); navigate('/login'); }}>Logout</button>
        </>
      ) : (
        <>
          <Link to="/login">Login</Link>
          <Link to="/register">Register</Link>
        </>
      )}
    </nav>
  );
}
